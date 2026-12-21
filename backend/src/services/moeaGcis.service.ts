import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import type {
  CandidateCompany,
  CompanyEntityType,
  MoeaEnrichmentResult,
} from '../types/index.js';
import { sanitizeTaxId } from './geminiVision.service.js';

const MOEA_MEM_CACHE_TTL_MS = 10 * 60 * 1000;
const MOEA_MEM_CACHE_MAX = 300;
const MOEA_DB_CACHE_DAYS = 30;

const moeaMemCache = new Map<string, { value: MoeaEnrichmentResult; expiresAt: number }>();
const moeaInFlight = new Map<string, Promise<MoeaEnrichmentResult>>();

export function clearMoeaCache(): void {
  moeaMemCache.clear();
  moeaInFlight.clear();
}

function getMemCachedMoea(key: string): MoeaEnrichmentResult | null {
  const hit = moeaMemCache.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    moeaMemCache.delete(key);
    return null;
  }
  // LRU refresh
  moeaMemCache.delete(key);
  moeaMemCache.set(key, hit);
  return hit.value;
}

function setMemCachedMoea(key: string, value: MoeaEnrichmentResult): void {
  if (moeaMemCache.size >= MOEA_MEM_CACHE_MAX) {
    const oldestKey = moeaMemCache.keys().next().value;
    if (oldestKey !== undefined) moeaMemCache.delete(oldestKey);
  }
  moeaMemCache.set(key, { value, expiresAt: Date.now() + MOEA_MEM_CACHE_TTL_MS });
}

async function runSingleFlight(
  key: string,
  bypassCache: boolean,
  fetcher: () => Promise<MoeaEnrichmentResult>
): Promise<MoeaEnrichmentResult> {
  if (!bypassCache) {
    const memHit = getMemCachedMoea(key);
    if (memHit) return memHit;
    const inflight = moeaInFlight.get(key);
    if (inflight) return inflight;
  }

  const promise = fetcher()
    .then((result) => {
      if (result.selected || result.match_status === 'not_applicable') {
        setMemCachedMoea(key, result);
      }
      return result;
    })
    .finally(() => {
      if (moeaInFlight.get(key) === promise) {
        moeaInFlight.delete(key);
      }
    });

  if (!bypassCache) {
    moeaInFlight.set(key, promise);
  }
  return promise;
}

/**
 * 台灣經濟部商工登記公示資料開放 API 端點
 * 文件來源：https://data.gcis.nat.gov.tw/
 */
const GCIS_ENDPOINTS = {
  // 公司登記基本資料（依統一編號）
  companyByTaxId: 'https://data.gcis.nat.gov.tw/od/data/api/5F64D864-61CB-4D0D-8AD9-492047CC1EA6',
  // 公司所營事業項目（依統一編號）
  companyBusinessItems: 'https://data.gcis.nat.gov.tw/od/data/api/236EE382-4942-41A9-BD03-CA0709025E7C',
  // 公司登記基本資料（依公司名稱關鍵字）
  companyByName: 'https://data.gcis.nat.gov.tw/od/data/api/6BBA2268-1367-4B42-9CCA-BC17499EBE8C',
  // 商業（行號）登記基本資料（依統一編號）
  businessByTaxId: 'https://data.gcis.nat.gov.tw/od/data/api/426D5542-5F05-43EB-83F9-F1300F14E1F1',
  // 商業（行號）登記基本資料（依商業名稱關鍵字）
  businessByName: 'https://data.gcis.nat.gov.tw/od/data/api/7E6AFA72-AD6A-46D3-8681-ED77951D912D',
} as const;

const NON_MOEA_KEYWORDS = [
  '協會',
  '基金會',
  '公會',
  '學會',
  '工會',
  '農會',
  '漁會',
  '同業公會',
  '促進會',
  '發展協會',
  '基金會',
  '政府',
  '市政府',
  '縣政府',
  '區公所',
  '醫院',
  '大學',
  '學院',
  '高級中學',
  '國民中學',
  '國民小學',
  '辦事處',
  '代表人辦事處',
];

const FOREIGN_SUFFIX_REGEX =
  /\b(Inc\.?|Corp\.?|Corporation|Ltd\.?|LLC|LLP|GmbH|Pte\.?\s*Ltd\.?|Co\.,?\s*Ltd\.?|KK|S\.A\.|B\.V\.|PLC)\b/i;

const COMPANY_SUFFIXES = [
  '股份有限公司',
  '有限公司',
  '兩合公司',
  '無限公司',
  '企業有限公司',
  '實業有限公司',
  '企業社',
  '企業行',
  '工程行',
  '商號',
  '商行',
  '實業社',
  '工作室',
  '設計社',
  '事務所',
  '茶行',
  '藥局',
  '商店',
  '行號',
];

const TW_COUNTY_DISTRICT_REGEX =
  /([臺台](?:北|中|南|東)[市縣]|新北[市]|桃園[市]|新竹[市縣]|苗栗[縣]|彰化[縣]|南投[縣]|雲林[縣]|嘉義[市縣]|屏東[縣]|宜蘭[縣]|花蓮[縣]|澎湖[縣]|金門[縣]|連江[縣]|高雄[市]|基隆[市])([\u4e00-\u9fa5]{1,3}[區鄉鎮市])?/;

/**
 * 民國年日期轉西元年 ISO DATE (YYYY-MM-DD)
 * 支援格式：1050812（7碼）、0980315、980315（6碼）、105/08/12、105-08-12、2016-05-18
 */
export function rocDateToIso(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;

  // 已是西元 YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    return cleaned;
  }

  // 斜線或連字號分隔（民國年或西元年）
  const sepMatch = cleaned.match(/^(\d{2,4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
  if (sepMatch) {
    const rawYear = Number(sepMatch[1]);
    const year = rawYear < 1911 ? rawYear + 1911 : rawYear;
    const month = Number(sepMatch[2]);
    const day = Number(sepMatch[3]);
    return formatValidIsoDate(year, month, day);
  }

  // 純數字 6~7 碼民國年（如 0980315 或 1050812）或 8 碼西元年（20160518）
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length === 8) {
    const year = Number(digits.slice(0, 4));
    const month = Number(digits.slice(4, 6));
    const day = Number(digits.slice(6, 8));
    return formatValidIsoDate(year, month, day);
  }
  if (digits.length === 7 || digits.length === 6) {
    const rocYear = Number(digits.slice(0, digits.length - 4));
    const month = Number(digits.slice(digits.length - 4, digits.length - 2));
    const day = Number(digits.slice(digits.length - 2));
    return formatValidIsoDate(rocYear + 1911, month, day);
  }

  return null;
}

function formatValidIsoDate(year: number, month: number, day: number): string | null {
  if (year < 1912 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${mm}-${dd}`;
}

/**
 * 判斷是否屬於「協會／基金會／政府學校／純外商」等非經濟部商工登記適用對象
 */
export function classifyNonApplicableEntity(companyName: string): CompanyEntityType | null {
  const trimmed = companyName.trim();
  if (!trimmed) return null;

  if (NON_MOEA_KEYWORDS.some((kw) => trimmed.includes(kw))) {
    return 'organization';
  }

  // 若完全無中文字元且具外商公司尾綴，視為外商
  const hasCjk = /[\u4e00-\u9fff]/.test(trimmed);
  if (!hasCjk && FOREIGN_SUFFIX_REGEX.test(trimmed)) {
    return 'foreign';
  }

  // 外商在台未設台灣分公司的標記
  if (trimmed.includes('外商') && !trimmed.includes('台灣分公司') && !trimmed.includes('臺灣分公司')) {
    return 'foreign';
  }

  return null;
}

/**
 * 清洗公司後綴與全形/空白字元，供軌道二模糊搜尋使用
 */
export function cleanCompanyNameForSearch(companyName: string): string {
  let cleaned = companyName
    .trim()
    .replace(/\s+/g, '')
    .replace(/[（(].*?[)）]/g, '')
    .replace(/^台/, '臺');

  for (const suffix of COMPANY_SUFFIXES) {
    if (cleaned.endsWith(suffix) && cleaned.length > suffix.length + 1) {
      cleaned = cleaned.slice(0, -suffix.length);
      break;
    }
  }
  return cleaned.trim();
}

/**
 * 正規化地址中的「台/臺」並擷取縣市與行政區
 */
export function extractCountyDistrict(address: string | null | undefined): {
  county: string | null;
  district: string | null;
} {
  if (!address) return { county: null, district: null };
  const normalized = address.replace(/台/g, '臺');
  const match = normalized.match(TW_COUNTY_DISTRICT_REGEX);
  if (!match) return { county: null, district: null };
  return {
    county: match[1] ?? null,
    district: match[2] ?? null,
  };
}

/**
 * 解析金額字串或數字為整數新台幣（BIGINT 相容）
 */
function parseCapital(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.round(raw);
  }
  if (typeof raw === 'string') {
    const digits = raw.replace(/[^\d]/g, '');
    if (!digits) return null;
    const parsed = Number(digits);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

/**
 * 將經濟部「公司」API 回傳物件正規化為 CandidateCompany
 */
export function normalizeCompanyRow(
  row: Record<string, unknown>,
  businessItems: string[] = []
): CandidateCompany {
  const taxId = sanitizeTaxId(String(row.Business_Accounting_NO ?? ''));
  const officialName = String(row.Company_Name ?? '').trim();
  const status = row.Company_Status_Desc ? String(row.Company_Status_Desc).trim() : null;
  const representative = row.Responsible_Name ? String(row.Responsible_Name).trim() : null;
  const authorizedCapital = parseCapital(row.Capital_Stock_Amount);
  const paidInCapital = parseCapital(row.Paid_In_Capital_Amount) ?? authorizedCapital;
  const establishedDate = rocDateToIso(
    row.Company_Setup_Date ? String(row.Company_Setup_Date) : null
  );
  const registeredAddress = row.Company_Location ? String(row.Company_Location).trim() : null;

  return {
    tax_id: taxId,
    official_name: officialName,
    entity_type: 'company',
    registration_status: status,
    representative,
    authorized_capital: authorizedCapital,
    paid_in_capital: paidInCapital,
    established_date: establishedDate,
    registered_address: registeredAddress,
    business_items: businessItems,
    match_score: 0,
    match_reasons: [],
    raw_gov_data: row,
  };
}

/**
 * 將經濟部「商業（行號／工作室／商行）」API 回傳物件正規化為 CandidateCompany
 */
export function normalizeBusinessRow(row: Record<string, unknown>): CandidateCompany {
  const taxId = sanitizeTaxId(String(row.President_No ?? ''));
  const officialName = String(row.Business_Name ?? '').trim();
  const status = row.Business_Current_Status_Desc
    ? String(row.Business_Current_Status_Desc).trim()
    : null;
  const representative = row.Responsible_Name ? String(row.Responsible_Name).trim() : null;
  const capital = parseCapital(row.Business_Register_Funds);
  const establishedDate = rocDateToIso(
    row.Business_Setup_Approve_Date ? String(row.Business_Setup_Approve_Date) : null
  );
  const registeredAddress = row.Business_Address ? String(row.Business_Address).trim() : null;

  const businessItems: string[] = [];
  if (Array.isArray(row.Business_Item_Old)) {
    for (const item of row.Business_Item_Old) {
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const code = obj.Business_Item ? String(obj.Business_Item).trim() : '';
        const desc = obj.Business_Item_Desc ? String(obj.Business_Item_Desc).trim() : '';
        if (code || desc) businessItems.push(`${code} ${desc}`.trim());
      }
    }
  } else if (typeof row.Business_Item_Desc === 'string' && row.Business_Item_Desc.trim()) {
    businessItems.push(row.Business_Item_Desc.trim());
  }

  return {
    tax_id: taxId,
    official_name: officialName,
    entity_type: 'business',
    registration_status: status,
    representative,
    authorized_capital: capital,
    paid_in_capital: capital,
    established_date: establishedDate,
    registered_address: registeredAddress,
    business_items: businessItems,
    match_score: 0,
    match_reasons: [],
    raw_gov_data: row,
  };
}

/**
 * 軌道二加權評分演算法：
 * - 全銜相符（忽略台/臺與空白）：+60
 * - 縣市行政區相符（縣市與行政區皆符 +30；僅縣市相符 +15）：最高 +30
 * - 名片姓名等於代表人：+20
 */
export function scoreFuzzyCandidate(
  candidate: CandidateCompany,
  query: {
    companyName: string;
    address?: string | null;
    fullName?: string | null;
  }
): CandidateCompany {
  let score = 0;
  const reasons: string[] = [];

  const normQueryName = query.companyName.replace(/\s+/g, '').replace(/台/g, '臺');
  const normCandidateName = candidate.official_name.replace(/\s+/g, '').replace(/台/g, '臺');

  if (normQueryName && normCandidateName === normQueryName) {
    score += 60;
    reasons.push('全銜相符 (+60)');
  } else if (
    normQueryName &&
    (normCandidateName.includes(normQueryName) || normQueryName.includes(normCandidateName))
  ) {
    score += 25;
    reasons.push('名稱高度包含 (+25)');
  }

  const queryLoc = extractCountyDistrict(query.address);
  const candLoc = extractCountyDistrict(candidate.registered_address);
  if (queryLoc.county && candLoc.county && queryLoc.county === candLoc.county) {
    if (queryLoc.district && candLoc.district && queryLoc.district === candLoc.district) {
      score += 30;
      reasons.push(`縣市行政區相符：${candLoc.county}${candLoc.district} (+30)`);
    } else if (!queryLoc.district || !candLoc.district) {
      score += 30;
      reasons.push(`縣市相符：${candLoc.county} (+30)`);
    } else {
      score += 15;
      reasons.push(`縣市相符：${candLoc.county} (+15)`);
    }
  }

  const cleanFullName = query.fullName?.replace(/\s+/g, '') ?? '';
  const cleanRep = candidate.representative?.replace(/\s+/g, '') ?? '';
  if (cleanFullName && cleanRep && cleanFullName === cleanRep) {
    score += 20;
    reasons.push('名片姓名等於代表人 (+20)');
  }

  return {
    ...candidate,
    match_score: score,
    match_reasons: reasons,
  };
}

function isActiveStatus(status: string | null): boolean {
  if (!status) return true;
  const inactiveKeywords = ['解散', '廢止', '撤銷', '歇業', '停業', '清算'];
  return !inactiveKeywords.some((kw) => status.includes(kw));
}

export class MoeaGcisService {
  private async fetchGcisJson(url: string): Promise<Array<Record<string, unknown>>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.MOEA_API_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'NamecardSys/1.0',
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        return [];
      }

      const text = await response.text();
      if (!text.trim()) return [];
      const data: unknown = JSON.parse(text);
      return Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
    } catch (err) {
      console.warn(
        `[MOEA GCIS] Request failed (${url}):`,
        err instanceof Error ? err.message : String(err)
      );
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  private async fetchCompanyBusinessItems(taxId: string): Promise<string[]> {
    const url = `${GCIS_ENDPOINTS.companyBusinessItems}?$format=json&$filter=Business_Accounting_NO eq ${encodeURIComponent(taxId)}`;
    const rows = await this.fetchGcisJson(url);
    const items: string[] = [];
    for (const row of rows) {
      const cmp = Array.isArray(row.Cmp_Business) ? row.Cmp_Business : [row];
      for (const entry of cmp) {
        if (!entry || typeof entry !== 'object') continue;
        const obj = entry as Record<string, unknown>;
        const code = obj.Business_Item ? String(obj.Business_Item).trim() : '';
        const desc = obj.Business_Item_Desc ? String(obj.Business_Item_Desc).trim() : '';
        if (code || desc) {
          items.push(`${code} ${desc}`.trim());
        }
      }
    }
    return [...new Set(items)];
  }

  /**
   * L2 資料庫快取：若全站 companies 主檔已有 30 天內同步過之同統編資料，直接命中（省 1.5~3.5s 外部政府 API）
   */
  private async lookupFreshCompanyFromDb(taxId: string): Promise<MoeaEnrichmentResult | null> {
    try {
      const res = await query<{
        tax_id: string;
        official_name: string;
        entity_type: CompanyEntityType;
        registration_status: string | null;
        representative: string | null;
        authorized_capital: string | number | null;
        paid_in_capital: string | number | null;
        established_date: Date | string | null;
        registered_address: string | null;
        business_items: string[] | null;
      }>(
        `
        SELECT
          tax_id, official_name, entity_type, registration_status,
          representative, authorized_capital, paid_in_capital,
          established_date, registered_address, business_items
        FROM companies
        WHERE tax_id = $1
          AND last_synced_at > NOW() - ($2::text || ' days')::interval
        LIMIT 1
        `,
        [taxId, String(MOEA_DB_CACHE_DAYS)]
      );
      const row = res.rows[0];
      if (!row) return null;

      const toNum = (v: string | number | null) =>
        v === null || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : null;
      const candidate: CandidateCompany = {
        tax_id: row.tax_id,
        official_name: row.official_name,
        entity_type: row.entity_type,
        registration_status: row.registration_status,
        representative: row.representative,
        authorized_capital: toNum(row.authorized_capital),
        paid_in_capital: toNum(row.paid_in_capital),
        established_date: row.established_date
          ? row.established_date instanceof Date
            ? row.established_date.toISOString().slice(0, 10)
            : String(row.established_date).slice(0, 10)
          : null,
        registered_address: row.registered_address,
        business_items: Array.isArray(row.business_items) ? row.business_items : [],
        match_score: 100,
        match_reasons: ['統一編號精準相符 (商工主檔快取)'],
      };
      return {
        match_status: 'exact',
        selected: candidate,
        candidates: [candidate],
      };
    } catch {
      // 無 DB 連線（如純單元測試或暫時異常）時靜默降級回外部 API
      return null;
    }
  }

  /**
   * 軌道一：依 8 碼統一編號精準查詢公司／行號（雙層快取＋平行查詢公司與商號）
   */
  public async lookupByTaxId(
    rawTaxId: string,
    options?: { bypassCache?: boolean }
  ): Promise<MoeaEnrichmentResult> {
    const taxId = sanitizeTaxId(rawTaxId);
    if (!taxId) {
      return { match_status: 'not_found', selected: null, candidates: [] };
    }

    const bypassCache = Boolean(options?.bypassCache);
    return runSingleFlight(`tax:${taxId}`, bypassCache, async () => {
      if (!bypassCache) {
        const dbHit = await this.lookupFreshCompanyFromDb(taxId);
        if (dbHit) return dbHit;
      }

      // 平行查詢公司登記與商業（行號）登記，避免商號統編白等兩段串行逾時
      const companyUrl = `${GCIS_ENDPOINTS.companyByTaxId}?$format=json&$filter=Business_Accounting_NO eq ${encodeURIComponent(taxId)}`;
      const bizUrl = `${GCIS_ENDPOINTS.businessByTaxId}?$format=json&$filter=President_No eq ${encodeURIComponent(taxId)}`;

      const [companyRows, bizRows] = await Promise.all([
        this.fetchGcisJson(companyUrl),
        this.fetchGcisJson(bizUrl),
      ]);

      if (companyRows.length > 0) {
        const businessItems = await this.fetchCompanyBusinessItems(taxId);
        const normalized = normalizeCompanyRow(companyRows[0], businessItems);
        normalized.match_score = 100;
        normalized.match_reasons = ['統一編號精準相符 (軌道一)'];
        return {
          match_status: 'exact',
          selected: normalized,
          candidates: [normalized],
        };
      }

      if (bizRows.length > 0) {
        const normalized = normalizeBusinessRow(bizRows[0]);
        normalized.match_score = 100;
        normalized.match_reasons = ['統一編號精準相符 - 商業登記 (軌道一)'];
        return {
          match_status: 'exact',
          selected: normalized,
          candidates: [normalized],
        };
      }

      return { match_status: 'not_found', selected: null, candidates: [] };
    });
  }

  /**
   * 軌道二：無統編時以清洗後名稱模糊搜尋（存續中條件）並加權評分
   */
  public async lookupByFuzzyName(params: {
    companyName: string;
    address?: string | null;
    fullName?: string | null;
    bypassCache?: boolean;
  }): Promise<MoeaEnrichmentResult> {
    const rawName = params.companyName.trim();
    if (!rawName) {
      return { match_status: 'unmatched', selected: null, candidates: [] };
    }

    const loc = extractCountyDistrict(params.address);
    const cacheKey = `name:${rawName.replace(/\s+/g, '').replace(/台/g, '臺')}|${loc.county ?? ''}${loc.district ?? ''}|${(params.fullName ?? '').replace(/\s+/g, '')}`;

    return runSingleFlight(cacheKey, Boolean(params.bypassCache), async () => {
      // 異常處理：協會 / 基金會 / 外商直接標記 not_applicable
      const nonApplicableType = classifyNonApplicableEntity(rawName);
      if (nonApplicableType) {
        return {
          match_status: 'not_applicable',
          selected: {
            tax_id: null,
            official_name: rawName,
            entity_type: nonApplicableType,
            registration_status:
              nonApplicableType === 'foreign' ? '外商機構' : '非營利／公部門組織',
            representative: null,
            authorized_capital: null,
            paid_in_capital: null,
            established_date: null,
            registered_address: params.address ?? null,
            business_items: [],
            match_score: 0,
            match_reasons: ['非經濟部商工登記適用對象'],
          },
          candidates: [],
        };
      }

      const keyword = cleanCompanyNameForSearch(rawName);
      if (keyword.length < 2) {
        return { match_status: 'not_found', selected: null, candidates: [] };
      }

      // 平行查詢存續中的公司與商業行號（商號查詢若帶狀態碼無果，自動放寬重查再於程式端過濾存續狀態）
      const companyUrl = `${GCIS_ENDPOINTS.companyByName}?$format=json&$filter=Company_Name like ${encodeURIComponent(keyword)} and Company_Status eq 01&$top=10`;
      const bizUrlStrict = `${GCIS_ENDPOINTS.businessByName}?$format=json&$filter=Business_Name like ${encodeURIComponent(keyword)} and Business_Current_Status eq 01&$top=10`;
      const bizUrlRelaxed = `${GCIS_ENDPOINTS.businessByName}?$format=json&$filter=Business_Name like ${encodeURIComponent(keyword)}&$top=12`;

      let [companyRows, bizRows] = await Promise.all([
        this.fetchGcisJson(companyUrl),
        this.fetchGcisJson(bizUrlStrict),
      ]);

      if (bizRows.length === 0) {
        bizRows = await this.fetchGcisJson(bizUrlRelaxed);
      }

      const rawCandidates: CandidateCompany[] = [
        ...companyRows.map((r) => normalizeCompanyRow(r)),
        ...bizRows.map((r) => normalizeBusinessRow(r)),
      ].filter((c) => c.official_name && isActiveStatus(c.registration_status));

      if (rawCandidates.length === 0) {
        return { match_status: 'not_found', selected: null, candidates: [] };
      }

      // 依加權規則評分並排序
      const scored = rawCandidates
        .map((candidate) =>
          scoreFuzzyCandidate(candidate, {
            companyName: rawName,
            address: params.address,
            fullName: params.fullName,
          })
        )
        .sort((a, b) => b.match_score - a.match_score);

      const top = scored[0];
      const second = scored[1];

      // 若最佳候選為公司且有統編，補抓所營事業項目；若為商號且缺詳情（負責人/資本額/營業項目），自動二次補查商業登記詳情
      if (top.entity_type === 'company' && top.tax_id && top.business_items.length === 0) {
        top.business_items = await this.fetchCompanyBusinessItems(top.tax_id);
      } else if (
        top.entity_type === 'business' &&
        top.tax_id &&
        (!top.representative || top.paid_in_capital === null || top.business_items.length === 0)
      ) {
        const bizDetailUrl = `${GCIS_ENDPOINTS.businessByTaxId}?$format=json&$filter=President_No eq ${encodeURIComponent(top.tax_id)}`;
        const bizDetailRows = await this.fetchGcisJson(bizDetailUrl);
        if (bizDetailRows.length > 0) {
          const detailed = normalizeBusinessRow(bizDetailRows[0]);
          top.representative = detailed.representative ?? top.representative;
          top.authorized_capital = detailed.authorized_capital ?? top.authorized_capital;
          top.paid_in_capital = detailed.paid_in_capital ?? top.paid_in_capital;
          top.established_date = detailed.established_date ?? top.established_date;
          top.registered_address = detailed.registered_address ?? top.registered_address;
          if (detailed.business_items.length > 0) {
            top.business_items = detailed.business_items;
          }
          if (detailed.registration_status) {
            top.registration_status = detailed.registration_status;
          }
        }
      }

      // 判斷是否為同名／同分多筆行號需人工切換
      const isAmbiguous =
        (scored.length > 1 && second !== undefined && top.match_score - second.match_score <= 15) ||
        top.match_score < 60;

      return {
        match_status: isAmbiguous ? 'ambiguous' : 'fuzzy_matched',
        selected: top,
        candidates: scored.slice(0, 8),
      };
    });
  }

  /**
   * 雙軌主入口：優先軌道一（統編），無統編或查無時自動切換軌道二（名稱模糊＋評分）
   */
  public async enrich(params: {
    taxId?: string | null;
    companyName?: string | null;
    address?: string | null;
    fullName?: string | null;
    bypassCache?: boolean;
  }): Promise<MoeaEnrichmentResult> {
    const cleanTaxId = sanitizeTaxId(params.taxId);
    if (cleanTaxId) {
      const exactResult = await this.lookupByTaxId(cleanTaxId, {
        bypassCache: params.bypassCache,
      });
      if (exactResult.selected) {
        return exactResult;
      }
    }

    if (params.companyName?.trim()) {
      return this.lookupByFuzzyName({
        companyName: params.companyName,
        address: params.address,
        fullName: params.fullName,
        bypassCache: params.bypassCache,
      });
    }

    return { match_status: 'unmatched', selected: null, candidates: [] };
  }
}

export const moeaGcisService = new MoeaGcisService();
