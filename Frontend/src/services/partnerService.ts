import * as api from './api';

export interface Partner {
  code: string;
  name: string;
  type: 'supplier' | 'customer' | 'agent';
  taxNumber?: string;
  phone?: string;
  address?: string;
  notes?: string;
  aiPromptNotes?: string;
  isCustom?: boolean;
}

export const normalizeArabic = (text: string): string => {
  if (!text) return '';
  return text
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F]/g, '') // Tashkeel / diacritics
    .toLowerCase()
    .trim();
};

export const DEFAULT_CUSTOMERS: Partner[] = [
  { code: '1', name: 'مكتب الإدارة', type: 'customer' },
  { code: '2', name: 'فرع مدينتي', type: 'customer' },
  { code: '3', name: 'فرع سيتي مول', type: 'customer' },
  { code: '4', name: 'فرع فيصل', type: 'customer' },
  { code: '5', name: 'فرع المعادي', type: 'customer' },
  { code: '6', name: 'فرع جنينة مول', type: 'customer' },
  { code: '8', name: 'النزهة-سيلكشن', type: 'customer' },
  { code: '9', name: 'احمد موسي', type: 'customer' },
  { code: '10', name: 'فرع حدائق الاهرام', type: 'customer' },
  { code: '11', name: 'فرع سيتي ستارز', type: 'customer' },
  { code: '12', name: 'مخزن جوميا 2', type: 'customer' },
  { code: '13', name: 'عميل - اجل- اونلاين', type: 'customer' },
  { code: '14', name: 'النزهة-سيلكشن (2)', type: 'customer' },
  { code: '15', name: 'فرع المعادي بلس', type: 'customer' },
  { code: '16', name: 'فرع التجمع الخامس', type: 'customer' },
  { code: '17', name: 'بدون بيانات', type: 'customer' },
  { code: '19', name: 'فرع مدينتي (2)', type: 'customer' },
  { code: '22', name: 'نون', type: 'customer' },
  { code: '26', name: 'فرع الرحاب', type: 'customer' },
  { code: '27', name: 'جاري الشريك / احمد موسي', type: 'customer' },
  { code: '28', name: 'البنك التجاري الدولي', type: 'customer' },
  { code: '29', name: 'بنك وفا التجاري', type: 'customer' },
  { code: '30', name: 'تأمينات اجتماعية', type: 'customer' },
  { code: '31', name: 'ضرائب منبع', type: 'customer' },
];

export const DEFAULT_SUPPLIERS: Partner[] = [
  { code: '1', name: 'المكتب-الرئيسي', type: 'supplier' },
  { code: '2', name: 'سداد نق', type: 'supplier' },
  { code: '8', name: 'سيلكشن -النزهة', type: 'supplier' },
  { code: '9', name: 'الإستيراد', type: 'supplier' },
  { code: '11', name: 'ا/ أحمد موسي', type: 'supplier' },
  { code: '12', name: 'النيل-برفانات', type: 'supplier' },
  { code: '13', name: 'k1', type: 'supplier' },
  { code: '14', name: 'برفانات دبي', type: 'supplier' },
  { code: '17', name: 'kkk', type: 'supplier' },
  { code: '19', name: 'مزايا-فلورمار', type: 'supplier' },
  { code: '20', name: 'قنديل للتجارة', type: 'supplier' },
  { code: '21', name: 'k2', type: 'supplier' },
  { code: '23', name: 'الدولية-عادل رأفت-اكسسوار', type: 'supplier' },
  { code: '24', name: 'احمد علي-مكياج', type: 'supplier' },
  { code: '25', name: 'شوق-نظارات', type: 'supplier' },
  { code: '26', name: 'ابو يوسف-اكسسوار', type: 'supplier' },
  { code: '27', name: 'جو-مكياج', type: 'supplier' },
  { code: '28', name: 'جورجيو-اكسسوار', type: 'supplier' },
  { code: '29', name: 'فور ايفر-احمد عز', type: 'supplier' },
  { code: '30', name: 'وان واي-برفانات', type: 'supplier' },
  { code: '31', name: 'محمد موسي-مكياج', type: 'supplier' },
  { code: '32', name: 'k3', type: 'supplier' },
  { code: '33', name: 'يالا كير-خردوات', type: 'supplier' },
  { code: '34', name: 'العوامي -اكسسوار', type: 'supplier' },
  { code: '35', name: 'سمايلي', type: 'supplier' },
  { code: '38', name: 'يو اند مي -هدايا', type: 'supplier' },
  { code: '39', name: 'نيو جولد برفانات', type: 'supplier' },
  { code: '40', name: 'برنسيس-حسام عز', type: 'supplier' },
  { code: '41', name: 'شيكامارو-اكسسوار', type: 'supplier' },
  { code: '42', name: 'لوليتا', type: 'supplier' },
  { code: '43', name: 'لولي-نظارات', type: 'supplier' },
  { code: '44', name: 'هاي كواليتي', type: 'supplier' },
  { code: '45', name: 'تبارك-اكسسوار', type: 'supplier' },
  { code: '46', name: 'بسملة جروب -اكسسوار', type: 'supplier' },
  { code: '47', name: 'مزايا-ايسانس', type: 'supplier' },
  { code: '48', name: 'فور يو -ساعات', type: 'supplier' },
  { code: '49', name: 'الايمان-اكسسوار', type: 'supplier' },
  { code: '50', name: 'يوسف عز-مكياج', type: 'supplier' },
  { code: '51', name: 'مصر للتجميل -اماندا', type: 'supplier' },
  { code: '52', name: 'لونا', type: 'supplier' },
  { code: '53', name: 'اخناتون-كريم وشامبو', type: 'supplier' },
  { code: '55', name: 'فور ام للتجارة- برجوا', type: 'supplier' },
  { code: '56', name: 'يونيفيست سيبال', type: 'supplier' },
  { code: '58', name: 'مزايا-كاتريس', type: 'supplier' },
  { code: '59', name: 'كوكو', type: 'supplier' },
  { code: '60', name: 'جيم', type: 'supplier' },
  { code: '61', name: 'لطافة مصر', type: 'supplier' },
  { code: '62', name: 'ارت اوف بيوتي', type: 'supplier' },
  { code: '63', name: 'يو ار -بيوتي', type: 'supplier' },
  { code: '64', name: 'هيفن-منير', type: 'supplier' },
  { code: '65', name: 'العليان-مصر', type: 'supplier' },
  { code: '66', name: 'سفن ستارز', type: 'supplier' },
  { code: '67', name: 'لور -LOR-اكسسوار', type: 'supplier' },
  { code: '68', name: 'فور ام للتجارة- ميبلين', type: 'supplier' },
  { code: '69', name: 'امازينج برفان اورجنال', type: 'supplier' },
  { code: '70', name: 'ام اس-اسبراي', type: 'supplier' },
  { code: '71', name: 'وائل بورسعيد-اوريجنال', type: 'supplier' },
  { code: '72', name: 'عابر المحيط-اكسسوار', type: 'supplier' },
  { code: '73', name: 'باروت سليبر', type: 'supplier' },
  { code: '74', name: 'ميتال -اكسسوار', type: 'supplier' },
  { code: '75', name: 'جون ستور', type: 'supplier' },
  { code: '76', name: 'كوانزو-هدايا', type: 'supplier' },
  { code: '77', name: 'k4', type: 'supplier' },
  { code: '85', name: 'ويلي-مستحضرات تجميل', type: 'supplier' },
  { code: '91', name: 'توب كواليتي', type: 'supplier' },
  { code: '111', name: 'مزايا-برفانات', type: 'supplier' },
  { code: '112', name: 'يولو-مكياج', type: 'supplier' },
  { code: '116', name: 'فور ام للتجارة- لوريال', type: 'supplier' },
  { code: '142', name: 'بنشمارك', type: 'supplier' },
  { code: '146', name: 'الحافظ-شامبو وكريم', type: 'supplier' },
  { code: '149', name: 'بابلز', type: 'supplier' },
  { code: '152', name: 'شيكو-شنط حريمي', type: 'supplier' },
  { code: '160', name: 'ترو ايز', type: 'supplier' },
  { code: '163', name: 'فور ام للتجارة- بيتر', type: 'supplier' },
  { code: '164', name: 'اس اتش-ميموا', type: 'supplier' },
  { code: '167', name: 'احمد عشماوي-مكياج', type: 'supplier' },
  { code: '169', name: 'اي تي اي-موود', type: 'supplier' },
  { code: '182', name: 'توب فيس', type: 'supplier' },
  { code: '184', name: 'بيراميدز-شامبو وكريم', type: 'supplier' },
  { code: '186', name: 'المدمر-زجاجيات', type: 'supplier' },
  { code: '189', name: 'العشيبي-مرسي مطروح', type: 'supplier' },
  { code: '193', name: 'فور ام للتجارة- هيراديكت', type: 'supplier' },
  { code: '195', name: 'العربية -لونا -طبي', type: 'supplier' },
  { code: '205', name: 'ام مازن شجلام', type: 'supplier' },
  { code: '213', name: 'خيري-شنط', type: 'supplier' },
  { code: '215', name: 'زبادي-اكسسوار', type: 'supplier' },
  { code: '218', name: 'شقاوة-اكسسوار', type: 'supplier' },
  { code: '242', name: 'ماجنيتا', type: 'supplier' },
  { code: '268', name: 'فيرست-شامبو', type: 'supplier' },
  { code: '269', name: 'بي -سباير -شامبو', type: 'supplier' },
  { code: '270', name: 'مونايا تجميل عام', type: 'supplier' },
  { code: '271', name: 'ستراس -اكسسوار', type: 'supplier' },
  { code: '272', name: 'فور ام-سرانتيس', type: 'supplier' },
  { code: '273', name: 'فنتستيك-عود برفان', type: 'supplier' },
  { code: '274', name: 'ايفلاين-جلوب هيلث كير', type: 'supplier' },
  { code: '275', name: 'بيو سوفت شامبو كريم', type: 'supplier' },
  { code: '276', name: 'اسلام شجلام', type: 'supplier' },
  { code: '277', name: 'ريفيتال اسبلاش', type: 'supplier' },
  { code: '278', name: 'الكويتي برفانات', type: 'supplier' },
  { code: '279', name: 'كلاس برفان اسبراي', type: 'supplier' },
  { code: '280', name: 'لانيل رموش', type: 'supplier' },
  { code: '281', name: 'ريتشي', type: 'supplier' },
  { code: '282', name: 'الامير', type: 'supplier' },
  { code: '283', name: 'الجندي مناديل', type: 'supplier' },
  { code: '284', name: 'رفيف للعطور', type: 'supplier' },
  { code: '285', name: 'مايكل شانيل', type: 'supplier' },
  { code: '286', name: 'هاشم اسبريهات', type: 'supplier' },
  { code: '287', name: 'فلامنجو', type: 'supplier' },
  { code: '288', name: 'جاست فور يو شامبو', type: 'supplier' },
  { code: '289', name: 'كوزماتك مول كوري', type: 'supplier' },
  { code: '290', name: 'ادم شجلام', type: 'supplier' },
  { code: '291', name: 'جيم جولدن روز', type: 'supplier' },
  { code: '292', name: 'اوكيالي نظارات', type: 'supplier' },
  { code: '293', name: 'فيفلين شامبو كريم', type: 'supplier' },
  { code: '294', name: 'احمد فريد شجلام', type: 'supplier' },
  { code: '295', name: 'اس ام هدايا sm', type: 'supplier' },
  { code: '296', name: 'مرمر اكسسوار', type: 'supplier' },
  { code: '297', name: 'ابتسام شجلام', type: 'supplier' },
  { code: '298', name: 'زهرة اكسسوار', type: 'supplier' },
  { code: '299', name: 'ابراهيم عزت اظافر', type: 'supplier' },
  { code: '300', name: 'المتحدة موس حواجب', type: 'supplier' },
  { code: '301', name: 'دريم اسبراي', type: 'supplier' },
  { code: '302', name: 'مريم شجلام', type: 'supplier' },
  { code: '303', name: 'جواهر اكسسوار', type: 'supplier' },
  { code: '304', name: 'يوني ليفر شامبو كريم', type: 'supplier' },
  { code: '305', name: 'جاد اكسسوار', type: 'supplier' },
  { code: '306', name: 'زارع اكسسوار', type: 'supplier' },
  { code: '307', name: 'محمد حمص', type: 'supplier' },
  { code: '308', name: 'احمد حسن (مثبت محمود سعيد)', type: 'supplier' },
  { code: '309', name: 'انفنتي اكسسوار', type: 'supplier' },
  { code: '310', name: 'سوريال نظارات', type: 'supplier' },
  { code: '311', name: 'كارمينا مانيكير', type: 'supplier' },
  { code: '312', name: 'فايبز شامبو كريم', type: 'supplier' },
  { code: '313', name: 'فورام شيجلام', type: 'supplier' },
];

export const DEFAULT_AGENTS: Partner[] = [
  { code: '302', name: 'العميل / الوكيل الافتراضي (302)', type: 'agent' },
  { code: '1', name: 'المكتب الرئيسي (1)', type: 'agent' },
  { code: '2', name: 'وكيل فرع مدينتي (2)', type: 'agent' },
  { code: '4', name: 'وكيل فرع فيصل (4)', type: 'agent' },
  { code: '5', name: 'وكيل فرع المعادي (5)', type: 'agent' },
  { code: '11', name: 'وكيل فرع سيتي ستارز (11)', type: 'agent' },
];

export const ALL_DEFAULT_PARTNERS: Partner[] = [
  ...DEFAULT_SUPPLIERS,
  ...DEFAULT_CUSTOMERS,
  ...DEFAULT_AGENTS,
];

const STORAGE_KEY = 'invoice_extractor_erp_partners_v4';
const LEGACY_STORAGE_KEY = 'invoice_extractor_erp_partners_v3';
const MIGRATED_TO_SQLITE_KEY = 'invoice_extractor_partners_sqlite_migrated_v1';

export const PARTNERS_UPDATED_EVENT = 'invoice_extractor_partners_updated';

const notifyPartnersUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PARTNERS_UPDATED_EVENT));
  }
};

let cachedPartners: Partner[] | null = null;
let serverInitPromise: Promise<Partner[]> | null = null;

const readLocalFallback = (): Partner[] => {
  let list: Partner[] = ALL_DEFAULT_PARTNERS;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        list = parsed;
      }
    } else {
      const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacy) {
        const legacyParsed = JSON.parse(legacy);
        if (Array.isArray(legacyParsed) && legacyParsed.length > 0) {
          const existingKeys = new Set(legacyParsed.map((p: Partner) => `${p.type}-${p.code}`));
          const newlyAddedDefaults = ALL_DEFAULT_PARTNERS.filter(
            (p) => !existingKeys.has(`${p.type}-${p.code}`)
          );
          list = [...legacyParsed, ...newlyAddedDefaults];
        }
      }
    }
  } catch (e) {
    console.error('Failed to load partners from localStorage fallback:', e);
  }
  return list;
};

const persistCacheLocally = (list: Partner[]) => {
  cachedPartners = list;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Non-fatal fallback cache write
  }
};

/**
 * Hydrates partners from SQLite backend on app startup, performing a safe one-time
 * migration of any custom partners or saved AI rules from browser localStorage.
 */
export const initPartnersFromServer = async (): Promise<Partner[]> => {
  if (serverInitPromise) return serverInitPromise;

  serverInitPromise = (async () => {
    try {
      const alreadyMigrated = localStorage.getItem(MIGRATED_TO_SQLITE_KEY) === 'true';
      if (!alreadyMigrated) {
        const rawLocal = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
        if (rawLocal) {
          try {
            const parsed = JSON.parse(rawLocal);
            if (Array.isArray(parsed) && parsed.length > 0) {
              const res = await api.migrateLocalPartnersApi(parsed);
              if (res?.partners && Array.isArray(res.partners)) {
                localStorage.setItem(MIGRATED_TO_SQLITE_KEY, 'true');
                persistCacheLocally(res.partners);
                notifyPartnersUpdated();
                return res.partners;
              }
            }
          } catch (migErr) {
            console.warn('Local partner migration warning:', migErr);
          }
        }
        localStorage.setItem(MIGRATED_TO_SQLITE_KEY, 'true');
      }

      const serverPartners = await api.fetchPartners();
      if (Array.isArray(serverPartners) && serverPartners.length > 0) {
        persistCacheLocally(serverPartners);
        notifyPartnersUpdated();
        return serverPartners;
      }
    } catch (err) {
      console.warn('Failed to sync partners from SQLite backend (using cached list):', err);
    }
    return getPartners();
  })();

  return serverInitPromise;
};

export const getPartners = (type?: 'supplier' | 'customer' | 'agent'): Partner[] => {
  if (!cachedPartners) {
    cachedPartners = readLocalFallback();
  }
  if (type) {
    return cachedPartners.filter(p => p.type === type);
  }
  return cachedPartners;
};

export const savePartner = (partner: Partner): void => {
  try {
    const currentList = getPartners();
    const index = currentList.findIndex(p => p.code === partner.code && p.type === partner.type);
    let updated: Partner[];
    const mergedPartner: Partner =
      index >= 0
        ? { ...currentList[index], ...partner, isCustom: true }
        : { ...partner, isCustom: true };
    if (index >= 0) {
      updated = [...currentList];
      updated[index] = mergedPartner;
    } else {
      updated = [mergedPartner, ...currentList];
    }
    persistCacheLocally(updated);
    notifyPartnersUpdated();

    api.upsertPartnerApi(mergedPartner).catch((err) => {
      console.error('Failed to persist partner to SQLite:', err);
    });
  } catch (e) {
    console.error('Failed to save partner:', e);
  }
};

export const deletePartner = (code: string, type: 'supplier' | 'customer' | 'agent'): void => {
  try {
    const currentList = getPartners();
    const updated = currentList.filter(p => !(p.code === code && p.type === type));
    persistCacheLocally(updated);
    notifyPartnersUpdated();

    api.deletePartnerApi(type, code).catch((err) => {
      console.error('Failed to delete partner from SQLite:', err);
    });
  } catch (e) {
    console.error('Failed to delete partner:', e);
  }
};

export const deletePartners = (items: {code: string, type: 'supplier' | 'customer' | 'agent'}[]): void => {
  try {
    const currentList = getPartners();
    const toDelete = new Set(items.map(i => `${i.code}-${i.type}`));
    const updated = currentList.filter(p => !toDelete.has(`${p.code}-${p.type}`));
    persistCacheLocally(updated);
    notifyPartnersUpdated();

    api.bulkDeletePartnersApi(items).catch((err) => {
      console.error('Failed to bulk delete partners from SQLite:', err);
    });
  } catch (e) {
    console.error('Failed to bulk delete partners:', e);
  }
};

export const resetPartnersToDefault = (): void => {
  try {
    persistCacheLocally(ALL_DEFAULT_PARTNERS);
    notifyPartnersUpdated();

    api
      .resetPartnersApi()
      .then((res) => {
        if (res?.partners && Array.isArray(res.partners)) {
          persistCacheLocally(res.partners);
          notifyPartnersUpdated();
        }
      })
      .catch((err) => {
        console.error('Failed to reset partners in SQLite:', err);
      });
  } catch (e) {
    console.error('Failed to reset partners to default:', e);
  }
};

export const getPartnerByCode = (
  code: string,
  type: 'supplier' | 'customer' | 'agent'
): Partner | undefined => {
  if (!code) return undefined;
  return getPartners(type).find(p => p.code === String(code));
};

export const updatePartnerPromptNotes = (
  code: string,
  type: 'supplier' | 'customer' | 'agent',
  aiPromptNotes: string
): void => {
  try {
    const currentList = getPartners();
    const index = currentList.findIndex(p => p.code === String(code) && p.type === type);
    if (index < 0) return;

    const updated = [...currentList];
    const trimmed = aiPromptNotes.trim();
    updated[index] = {
      ...updated[index],
      aiPromptNotes: trimmed || undefined,
      isCustom: true,
    };
    persistCacheLocally(updated);
    notifyPartnersUpdated();

    api.updatePartnerRuleApi(type, String(code), trimmed).catch((err) => {
      console.error('Failed to persist partner AI rule to SQLite:', err);
    });
  } catch (e) {
    console.error('Failed to update partner AI prompt notes:', e);
  }
};

export const getNextSuggestedCode = (type: 'supplier' | 'customer' | 'agent'): string => {
  const partners = getPartners(type);
  let maxId = 0;
  for (const p of partners) {
    const num = parseInt(p.code, 10);
    if (!isNaN(num) && num > maxId) {
      maxId = num;
    }
  }
  return (maxId + 1).toString();
};
