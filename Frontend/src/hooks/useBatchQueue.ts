import { useState, useRef, useCallback, useMemo } from 'react';
import * as api from '@/services/api';
import { getSelectedAiModel } from '@/services/aiModelService';
import { getPartnerByCode } from '@/services/partnerService';
import { getDefaults } from '@/services/defaultsService';
import { INVOICE_HISTORY_UPDATED_EVENT } from '@/hooks/useWorkspace';

export interface BatchJob {
  id: string;
  file: File;
  fileName: string;
  fileSize: number;
  billType: 'OrderBills' | 'SalesBills';
  partnerId: string;
  promptNotes: string;
  status: 'queued' | 'extracting' | 'done' | 'error';
  historyId?: number;
  invoiceNumber?: string;
  itemCount?: number;
  totalAmount?: number;
  detectedPartnerName?: string;
  ruleApplied?: boolean;
  error?: string;
  durationMs?: number;
}

export interface BatchEnqueueOptions {
  billType: 'OrderBills' | 'SalesBills';
  partnerId?: string;
  promptNotes?: string;
}

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const useBatchQueue = () => {
  const [jobs, setJobs] = useState<BatchJob[]>([]);
  const jobsRef = useRef<BatchJob[]>([]);
  const isProcessingRef = useRef<boolean>(false);

  const commitJobs = useCallback((updater: (prev: BatchJob[]) => BatchJob[]) => {
    setJobs(prev => {
      const next = updater(prev);
      jobsRef.current = next;
      return next;
    });
  }, []);

  const processLoop = useCallback(async () => {
    if (isProcessingRef.current) return;
    isProcessingRef.current = true;

    try {
      while (true) {
        const nextJob = jobsRef.current.find(j => j.status === 'queued');
        if (!nextJob) break;

        const jobId = nextJob.id;
        commitJobs(prev =>
          prev.map(j =>
            j.id === jobId ? { ...j, status: 'extracting', error: undefined } : j
          )
        );

        const startedAt = performance.now();
        try {
          const model = getSelectedAiModel();
          const autoVerify = getDefaults().autoVerifyGrandTotal !== false;
          const data = await api.extractInvoice(
            [nextJob.file],
            model,
            nextJob.billType,
            nextJob.partnerId || undefined,
            null,
            nextJob.promptNotes || undefined,
            autoVerify
          );

          const items = Array.isArray(data?.items) ? data.items : [];
          const totalAmount = items.reduce(
            (sum: number, it: any) => sum + (Number(it.quantity) || 0) * (Number(it.price) || 0),
            0
          );

          let partnerName: string | undefined = data?.detectedPartner?.name;
          if (!partnerName && data?.partnerId) {
            const pType = nextJob.billType === 'SalesBills' ? 'customer' : 'supplier';
            partnerName = getPartnerByCode(String(data.partnerId), pType)?.name;
          }

          const durationMs = Math.round(performance.now() - startedAt);
          commitJobs(prev =>
            prev.map(j =>
              j.id === jobId
                ? {
                    ...j,
                    status: 'done',
                    historyId: data?.historyId || data?.id,
                    invoiceNumber: data?.invoiceNumber || undefined,
                    itemCount: items.length,
                    totalAmount,
                    detectedPartnerName: partnerName,
                    ruleApplied: Boolean(data?.detectedPartner?.ruleApplied),
                    durationMs,
                  }
                : j
            )
          );

          // Live refresh Dashboard history list after every finished invoice
          window.dispatchEvent(new CustomEvent(INVOICE_HISTORY_UPDATED_EVENT));
        } catch (err: any) {
          const durationMs = Math.round(performance.now() - startedAt);
          const msg = err?.response?.data?.error || err?.message || 'Extraction failed';
          commitJobs(prev =>
            prev.map(j =>
              j.id === jobId
                ? {
                    ...j,
                    status: 'error',
                    error: msg,
                    durationMs,
                  }
                : j
            )
          );
        }

        // Gentle breather between files to respect free-tier AI rate limits
        const hasMore = jobsRef.current.some(j => j.status === 'queued');
        if (hasMore) {
          await delay(800);
        }
      }
    } finally {
      isProcessingRef.current = false;
    }
  }, [commitJobs]);

  const enqueueFiles = useCallback(
    (files: File[], options: BatchEnqueueOptions) => {
      if (!files || files.length === 0) return;
      const now = Date.now();
      const newJobs: BatchJob[] = files.map((file, idx) => ({
        id: `batch-${now}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        fileName: file.name,
        fileSize: file.size,
        billType: options.billType,
        partnerId: options.partnerId || '',
        promptNotes: options.promptNotes || '',
        status: 'queued',
      }));

      commitJobs(prev => [...prev, ...newJobs]);
      processLoop();
    },
    [commitJobs, processLoop]
  );

  const retryJob = useCallback(
    (jobId: string) => {
      commitJobs(prev =>
        prev.map(j =>
          j.id === jobId && j.status === 'error'
            ? { ...j, status: 'queued', error: undefined }
            : j
        )
      );
      processLoop();
    },
    [commitJobs, processLoop]
  );

  const removeJob = useCallback(
    (jobId: string) => {
      commitJobs(prev =>
        prev.filter(j => !(j.id === jobId && j.status !== 'extracting'))
      );
    },
    [commitJobs]
  );

  const clearFinished = useCallback(() => {
    commitJobs(prev => prev.filter(j => j.status === 'queued' || j.status === 'extracting'));
  }, [commitJobs]);

  const stats = useMemo(() => {
    let queued = 0;
    let extracting = 0;
    let done = 0;
    let error = 0;
    for (const j of jobs) {
      if (j.status === 'queued') queued++;
      else if (j.status === 'extracting') extracting++;
      else if (j.status === 'done') done++;
      else if (j.status === 'error') error++;
    }
    return {
      total: jobs.length,
      queued,
      extracting,
      done,
      error,
      isRunning: queued > 0 || extracting > 0,
    };
  }, [jobs]);

  return {
    jobs,
    stats,
    enqueueFiles,
    retryJob,
    removeJob,
    clearFinished,
  };
};
