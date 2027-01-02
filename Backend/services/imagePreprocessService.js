import sharp from 'sharp';

const MAX_DIMENSION = 2200;

/**
 * Enhances camera/scanned invoice images before sending to Vision AI without sacrificing sharpness:
 * - Auto-rotates based on EXIF orientation (fixes sideways phone photos)
 * - Caps oversized dimensions to 2200px while keeping small digits razor-sharp
 * - Normalizes low-light / shadow contrast gently
 * - Applies mild sharpening to clarify ambiguous digits (6 vs 8, 3 vs 5)
 * - Encodes to clean high-quality JPEG (Q90 4:4:4 chroma subsampling preserves sharp text edges
 *   using fast libjpeg-turbo instead of slow multi-pass mozjpeg)
 *
 * Safely falls back to the original buffer on any unsupported format or error.
 */
export const preprocessInvoiceImage = async (buffer, mimetype = 'image/jpeg') => {
  if (!buffer || !Buffer.isBuffer(buffer)) {
    return { buffer, mimeType: mimetype, preprocessed: false };
  }
  const lower = String(mimetype || '').toLowerCase();
  if (!lower.startsWith('image/') || lower.includes('svg')) {
    return { buffer, mimeType: mimetype, preprocessed: false };
  }

  try {
    const startMs = Date.now();
    const { data: outBuf, info } = await sharp(buffer, { failOn: 'none' })
      .rotate()
      .resize({
        width: MAX_DIMENSION,
        height: MAX_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .normalise({ lower: 1, upper: 99 })
      .sharpen({ sigma: 1.0 })
      .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
      .toBuffer({ resolveWithObject: true });

    console.log(
      `[ImagePreprocess] -> ${info.width}x${info.height} (${Math.round(buffer.length / 1024)}KB -> ${Math.round(outBuf.length / 1024)}KB) in ${Date.now() - startMs}ms`
    );

    return {
      buffer: outBuf,
      mimeType: 'image/jpeg',
      preprocessed: true,
      width: info.width,
      height: info.height,
    };
  } catch (err) {
    console.warn('[ImagePreprocess] Failed, falling back to raw image:', err.message);
    return { buffer, mimeType: mimetype, preprocessed: false };
  }
};
