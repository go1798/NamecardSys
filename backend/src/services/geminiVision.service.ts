import { GoogleGenAI, Type, type Schema, type ThinkingConfig } from '@google/genai';

/**
 * 針對支援 thinkingBudget 的 Gemini 2.5 Flash 系列關閉隱藏思考（大幅縮短名片 OCR 生成延遲 50%~70%）
 */
export function buildFastVisionThinkingConfig(model: string): ThinkingConfig | undefined {
  if (/gemini-2\.5-flash/i.test(model)) {
    return { thinkingBudget: 0 };
  }
  return undefined;
}

/**
 * 思考模型（如 gemini-3 系列）的思考過程會共用 maxOutputTokens，改交由模型預設避免 JSON 截斷；
 * 無思考模型給予充裕的 2048 tokens，兼顧速度與雙面密集資訊完整度。
 */
export function resolveVisionMaxOutputTokens(model: string): number | undefined {
  if (/gemini-3/i.test(model)) {
    return undefined;
  }
  return 2048;
}

/**
 * 依單／雙面名片動態調整單次模型辨識逾時（單面 18 秒、正反雙面 24 秒）
 */
export function resolveNamecardTimeoutMs(hasBackImage: boolean): number {
  return hasBackImage ? 24_000 : 18_000;
}
import { env } from '../config/env.js';
import type {
  AdditionalCompanyEntry,
  ExtractedCardData,
  PhoneEntry,
} from '../types/index.js';
import {
  callGeminiWithRetry,
  clearGeminiModelCooldown,
  extractGeminiHttpStatus,
  markGeminiModelCooldown,
  resolveGeminiModelChain,
} from './geminiRetry.js';

export interface VisionImageInput {
  buffer: Buffer;
  mimeType: string;
}

/**
 * Gemini Vision Structured Outputs 扁平化 JSON Schema
 * 強制要求模型嚴格遵守欄位格式，杜絕非預期結構與幻覺補全
 */
const NAMECARD_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    full_name: {
      type: Type.STRING,
      nullable: true,
      description: '聯絡人中文或主要姓名；名片未印製或看不清楚請回傳 null',
    },
    english_name: {
      type: Type.STRING,
      nullable: true,
      description: '聯絡人英文姓名；未印製請回傳 null',
    },
    titles: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '職稱清單（例如 ["共同創辦人", "技術長"]），無則空陣列',
    },
    department: {
      type: Type.STRING,
      nullable: true,
      description: '部門名稱；未印製請回傳 null',
    },
    company_name: {
      type: Type.STRING,
      nullable: true,
      description: '公司、行號、組織全銜；未印製請回傳 null',
    },
    company_tax_id: {
      type: Type.STRING,
      nullable: true,
      description: '台灣 8 碼統一編號（純數字，例如 24536806）；未印製請回傳 null',
    },
    phones: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          type: {
            type: Type.STRING,
            enum: ['mobile', 'office', 'fax', 'other'],
            description: '號碼分類：mobile 手機、office 市話/公司、fax 傳真、other 其他',
          },
          number: {
            type: Type.STRING,
            description: '電話號碼本文（不含分機）',
          },
          ext: {
            type: Type.STRING,
            nullable: true,
            description: '分機號碼（僅數字，無分機請回傳 null）',
          },
        },
        required: ['type', 'number', 'ext'],
      },
      description: '所有電話號碼陣列',
    },
    emails: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '電子郵件清單',
    },
    website: {
      type: Type.STRING,
      nullable: true,
      description: '公司或個人網站網址；未印製請回傳 null',
    },
    address: {
      type: Type.STRING,
      nullable: true,
      description: '完整地址；未印製請回傳 null',
    },
    social_links: {
      type: Type.OBJECT,
      properties: {
        line: { type: Type.STRING, nullable: true, description: 'LINE ID 或連結' },
        linkedin: { type: Type.STRING, nullable: true, description: 'LinkedIn 帳號或連結' },
        wechat: { type: Type.STRING, nullable: true, description: 'WeChat ID' },
      },
      required: ['line', 'linkedin', 'wechat'],
    },
    industry_category: {
      type: Type.STRING,
      nullable: true,
      description: '依名片營業項目推斷之簡短產業分類（例如 軟體科技、精密製造）；無法判斷則 null',
    },
    raw_ocr_text: {
      type: Type.STRING,
      nullable: true,
      description: '僅記錄上述欄位未收錄之重要額外文字（如服務項目、副公司名或標語，最多 80 字）；若已完整收錄請回傳 null，勿重複抄寫姓名電話地址',
    },
    ai_confidence: {
      type: Type.NUMBER,
      description: '整體辨識信心分數（0.00 至 1.00 之間），圖片模糊或有遮擋請如實調低',
    },
    front_rotation_degrees: {
      type: Type.STRING,
      enum: ['0', '90', '180', '270'],
      description:
        '正面名片圖片需要「順時針旋轉幾度」文字才會正向水平閱讀："0"=已正向水平；"90"=文字頂端朝左(9點鐘方向)，需順時針轉90度；"180"=文字上下顛倒；"270"=文字頂端朝右(3點鐘方向)，需順時針轉270度(即逆時針90度)',
    },
    back_rotation_degrees: {
      type: Type.STRING,
      enum: ['0', '90', '180', '270'],
      description:
        '背面名片圖片需要「順時針旋轉幾度」文字才會正向水平閱讀（規則同上）；若未提供背面圖片請回傳 "0"',
    },
    additional_companies: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          company_name: { type: Type.STRING, description: '其他關聯公司／子公司／商號全銜' },
          company_tax_id: {
            type: Type.STRING,
            nullable: true,
            description: '該公司的 8 碼統一編號；未印製請回傳 null',
          },
          titles: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '在該公司的職稱清單，無則空陣列',
          },
          department: { type: Type.STRING, nullable: true, description: '部門名稱，無則 null' },
          address: { type: Type.STRING, nullable: true, description: '該公司地址，無則 null' },
          phone: { type: Type.STRING, nullable: true, description: '該公司代表電話，無則 null' },
          website: { type: Type.STRING, nullable: true, description: '該公司網站，無則 null' },
        },
        required: ['company_name', 'company_tax_id', 'titles', 'department', 'address', 'phone', 'website'],
      },
      description:
        '若名片正反面同時印有多間不同公司／關係企業／集團子公司（例如背面列出 2~5 間公司與各自統編），主公司放 company_name，其餘不同公司依序放入此陣列；若僅有一間公司請回傳空陣列 []',
    },
  },
  required: [
    'full_name',
    'english_name',
    'titles',
    'department',
    'company_name',
    'company_tax_id',
    'phones',
    'emails',
    'website',
    'address',
    'social_links',
    'industry_category',
    'raw_ocr_text',
    'ai_confidence',
    'front_rotation_degrees',
    'back_rotation_degrees',
    'additional_companies',
  ],
};

const SYSTEM_PROMPT = `你是一位極度嚴謹的名片結構化辨識專家，專精於繁體中文、台灣商務名片與中英雙語名片。
請仔細檢視提供的名片正面（以及可能提供的背面）影像，將資訊萃取為符合指定 JSON Schema 的結構化資料。

【防幻覺絕對規則】
1. 只能擷取名片圖片上「實際印製且可辨識」的資訊。
2. 任何看不清楚、被遮擋、或名片未印製的欄位，一律回傳 null（字串欄位）或空陣列 []（陣列欄位）。
3. 嚴禁自行猜測、腦補統一編號、電話號碼、Email、網址或地址。
4. company_tax_id 若有印製統編（常標示為「統編」「統一編號」「Tax ID」「GUI」），請清洗為 8 碼純數字；若位數不是 8 碼，回傳 null。
5. phones 請準確區分 mobile（台灣 09 開頭或標示 M/Cell/Mobile）、office（市話 02/03/04 等或 T/Tel）、fax（F/Fax）與 other，並將分機號碼（ext/#/分機）獨立拆到 ext 欄位。
6. 正反面圖片若分別為中英文版，請合併整合為同一位聯絡人資料（中文名放 full_name、英文名放 english_name）。
7. ai_confidence 請誠實評估（0.00 ~ 1.00）：清晰完整給 0.85~0.99；反光、模糊或有不確定字元請低於 0.75。
8. 【極重要：判斷文字朝向】請仔細看圖片裡的中文字或英文姓名是朝哪個方向：
   - 文字頂端朝上（正常水平閱讀）→ 填 "0"
   - 文字頂端朝右（3點鐘方向，由上往下讀）→ 需要逆時針轉90度，請填 "270"
   - 文字頂端朝左（9點鐘方向，由下往上讀）→ 需要順時針轉90度，請填 "90"
   - 文字上下顛倒（6點鐘方向）→ 請填 "180"
9. 【多公司／關係企業拆分】若正反面印有多家不同公司名稱或不同統一編號（例如集團子公司清單），請將最主要的公司填入 company_name / company_tax_id，其餘不同公司依序填入 additional_companies（切勿重複填入與主公司相同的公司）。`;

/**
 * 清洗統一編號為 8 碼純數字（不合法則回傳 null）
 */
export function sanitizeTaxId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  return digits.length === 8 ? digits : null;
}

/**
 * 清洗並正規化 AI 辨識結果，執行防幻覺二次檢查與低信心標記
 */
export function normalizeExtractedCard(raw: Record<string, unknown>): ExtractedCardData {
  const cleanStr = (val: unknown): string | null => {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    if (!trimmed || trimmed.toLowerCase() === 'null' || trimmed === 'N/A') return null;
    return trimmed;
  };

  const cleanStrArray = (val: unknown): string[] => {
    if (!Array.isArray(val)) return [];
    const unique = new Set<string>();
    for (const item of val) {
      const s = cleanStr(item);
      if (s) unique.add(s);
    }
    return [...unique];
  };

  const rawPhones = Array.isArray(raw.phones) ? raw.phones : [];
  const phones: PhoneEntry[] = [];
  for (const item of rawPhones) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const number = cleanStr(obj.number);
    if (!number) continue;
    const rawType = cleanStr(obj.type) ?? 'other';
    const type: PhoneEntry['type'] =
      rawType === 'mobile' || rawType === 'office' || rawType === 'fax' || rawType === 'other'
        ? rawType
        : 'other';
    phones.push({
      type,
      number,
      ext: cleanStr(obj.ext),
    });
  }

  const rawSocial =
    raw.social_links && typeof raw.social_links === 'object'
      ? (raw.social_links as Record<string, unknown>)
      : {};

  const confidenceRaw = Number(raw.ai_confidence);
  const ai_confidence = Number.isFinite(confidenceRaw)
    ? Math.min(1, Math.max(0, Math.round(confidenceRaw * 100) / 100))
    : 0.5;

  const emails = cleanStrArray(raw.emails).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));

  const cleanRotation = (val: unknown): 0 | 90 | 180 | 270 => {
    const num = Number(val);
    if (num === 90 || num === 180 || num === 270) return num;
    return 0;
  };

  const fullName = cleanStr(raw.full_name);
  const englishName = cleanStr(raw.english_name);
  const titles = cleanStrArray(raw.titles);
  const department = cleanStr(raw.department);
  const companyName = cleanStr(raw.company_name);
  const companyTaxId = sanitizeTaxId(cleanStr(raw.company_tax_id));
  const website = cleanStr(raw.website);
  const address = cleanStr(raw.address);
  const industryCategory = cleanStr(raw.industry_category);
  const extraOcrText = cleanStr(raw.raw_ocr_text);

  const rawExtraCompanies = Array.isArray(raw.additional_companies) ? raw.additional_companies : [];
  const additional_companies: AdditionalCompanyEntry[] = [];
  const seenExtra = new Set<string>();
  const primaryNormName = companyName?.replace(/\s+/g, '').toLowerCase() ?? '';
  for (const item of rawExtraCompanies) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = cleanStr(obj.company_name);
    if (!name) continue;
    const taxId = sanitizeTaxId(cleanStr(obj.company_tax_id));
    const norm = name.replace(/\s+/g, '').toLowerCase();
    if (
      (primaryNormName && norm === primaryNormName) ||
      (companyTaxId && taxId && taxId === companyTaxId) ||
      seenExtra.has(norm)
    ) {
      continue;
    }
    seenExtra.add(norm);
    const phoneStr = cleanStr(obj.phone);
    additional_companies.push({
      company_name: name,
      company_tax_id: taxId,
      titles: cleanStrArray(obj.titles),
      department: cleanStr(obj.department),
      phones: phoneStr ? [{ type: 'office', number: phoneStr, ext: null }] : [],
      emails: [],
      address: cleanStr(obj.address),
      website: cleanStr(obj.website),
    });
  }

  // 若模型精簡略過 raw_ocr_text，自動以結構化欄位拼接全文檢索字串，減少 AI 輸出 Token 同時保留完整搜尋力
  const synthesizedOcr = [
    fullName,
    englishName,
    titles.join(' '),
    department,
    companyName,
    companyTaxId,
    address,
    industryCategory,
    additional_companies.map((c) => `${c.company_name} ${c.company_tax_id ?? ''}`).join(' '),
    extraOcrText,
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  return {
    full_name: fullName,
    english_name: englishName,
    titles,
    department,
    company_name: companyName,
    company_tax_id: companyTaxId,
    phones,
    emails,
    website,
    address,
    social_links: {
      line: cleanStr(rawSocial.line),
      linkedin: cleanStr(rawSocial.linkedin),
      wechat: cleanStr(rawSocial.wechat),
    },
    industry_category: industryCategory,
    raw_ocr_text: extraOcrText ?? (synthesizedOcr || null),
    ai_confidence,
    needs_review: ai_confidence < 0.75,
    front_rotation_degrees: cleanRotation(raw.front_rotation_degrees),
    back_rotation_degrees: cleanRotation(raw.back_rotation_degrees),
    additional_companies,
  };
}

export class GeminiVisionService {
  private client: GoogleGenAI | null = null;

  private getClient(): GoogleGenAI {
    if (!env.GEMINI_API_KEY) {
      throw new Error('未設定 GEMINI_API_KEY 環境變數，無法呼叫 Gemini Vision API。');
    }
    if (!this.client) {
      this.client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    }
    return this.client;
  }

  public isConfigured(): boolean {
    return Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY !== 'your_gemini_api_key_here');
  }

  /**
   * 極微量即時探測 Gemini 引擎狀態（約 5~10 tokens）：
   * 先測試主模型；若主模型 503/429/404，會自動接續測試內建備援模型鏈，
   * 只要找到可用的備援模型即立刻標記主模型冷卻並回報可用！
   */
  public async probeConnectivity(): Promise<{
    ok: boolean;
    status: 'ok' | 'overloaded' | 'quota_exceeded' | 'unconfigured' | 'auth_error' | 'model_error' | 'error';
    model: string;
    latencyMs: number;
    message: string;
    resetHint?: string;
  }> {
    const primaryModel = env.GEMINI_MODEL;
    if (!this.isConfigured()) {
      return {
        ok: false,
        status: 'unconfigured',
        model: primaryModel,
        latencyMs: 0,
        message: '後端尚未設定 GEMINI_API_KEY 環境變數',
      };
    }

    const ai = this.getClient();
    const candidates = resolveGeminiModelChain(primaryModel, undefined, true);
    let primaryErrText = '';
    let primaryStatus: number | null = null;
    const probeFailures: Array<{ model: string; status: string }> = [];

    for (const candidateModel of candidates) {
      const startedAt = Date.now();
      try {
        const thinkingConfig = buildFastVisionThinkingConfig(candidateModel);
        await ai.models.generateContent({
          model: candidateModel,
          contents: 'OK',
          config: {
            ...(/gemini-3/i.test(candidateModel) ? {} : { maxOutputTokens: 16 }),
            temperature: 0,
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        });
        clearGeminiModelCooldown(candidateModel);
        const latencyMs = Date.now() - startedAt;
        if (candidateModel === primaryModel) {
          return {
            ok: true,
            status: 'ok',
            model: candidateModel,
            latencyMs,
            message: 'Google AI 引擎連線正常，可立即進行高精度辨識',
          };
        }
        return {
          ok: true,
          status: 'ok',
          model: candidateModel,
          latencyMs,
          message: `主模型 ${primaryModel} 目前忙碌（${primaryStatus ?? 'ERR'}），已自動啟用備援模型 ${candidateModel}，現在可正常進行 AI 辨識！`,
        };
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        const status = extractGeminiHttpStatus(err);
        probeFailures.push({ model: candidateModel, status: status ? String(status) : 'ERR' });
        if (candidateModel === primaryModel) {
          primaryErrText = raw;
          primaryStatus = status;
        }

        if (status === 401 || status === 403) {
          return {
            ok: false,
            status: 'auth_error',
            model: candidateModel,
            latencyMs: Date.now() - startedAt,
            message: 'Google AI 金鑰驗證失敗（401/403），請檢查 Render 上的 GEMINI_API_KEY',
          };
        }

        if (status === 404) {
          markGeminiModelCooldown(candidateModel, 30 * 60 * 1000);
        } else {
          markGeminiModelCooldown(candidateModel, 3 * 60 * 1000);
        }
      }
    }

    const failureDetail =
      probeFailures.length > 0
        ? ` [${probeFailures.map((f) => `${f.model.replace(/^gemini-/i, '')}:${f.status}`).join(', ')}]`
        : '';

    const lower = primaryErrText.toLowerCase();
    if (
      primaryStatus === 429 ||
      lower.includes('429') ||
      lower.includes('resource_exhausted') ||
      lower.includes('quota') ||
      lower.includes('rate limit')
    ) {
      return {
        ok: false,
        status: 'quota_exceeded',
        model: primaryModel,
        latencyMs: 0,
        message: `所有模型免費額度目前暫時達上限（429 · 已測試 ${candidates.length} 個模型）${failureDetail}`,
        resetHint:
          '每分鐘上限約 60 秒後恢復；若為每日上限則於台灣時間下午 15:00～16:00 重置。期間掃描名片可直接改用「本機免額度辨識」。',
      };
    }

    if (
      primaryStatus === 503 ||
      lower.includes('503') ||
      lower.includes('unavailable') ||
      lower.includes('high demand') ||
      lower.includes('overloaded')
    ) {
      return {
        ok: false,
        status: 'overloaded',
        model: primaryModel,
        latencyMs: 0,
        message: `Google 伺服器目前全線尖峰忙碌中（503 · 已測試 ${candidates.length} 個模型，非額度用滿）${failureDetail}`,
        resetHint: '建議先點擊「本機免額度辨識」立即建檔，待幾分鐘後再試 AI 辨識。',
      };
    }

    if (primaryStatus === 404 || lower.includes('not_found') || lower.includes('no longer available')) {
      return {
        ok: false,
        status: 'model_error',
        model: primaryModel,
        latencyMs: 0,
        message: `模型 ${primaryModel} 與備援清單目前皆無法存取（404），請更新 GEMINI_MODEL 設定${failureDetail}`,
      };
    }

    return {
      ok: false,
      status: 'error',
      model: primaryModel,
      latencyMs: 0,
      message: `Google AI 暫時無回應（${primaryStatus ?? 'ERR'}），請稍候幾秒後再測試${failureDetail}`,
    };
  }

  /**
   * 呼叫 Gemini Vision API 並強制套用 Structured Outputs JSON Schema
   */
  public async extractNamecard(
    frontImage: VisionImageInput,
    backImage?: VisionImageInput | null,
    languageHint?: string
  ): Promise<ExtractedCardData> {
    const ai = this.getClient();

    const langInstruction =
      languageHint === 'en'
        ? '（使用者偏好英文辨識：請確保英文姓名、英文職稱與英文公司名稱完整抽取）'
        : languageHint === 'ja'
          ? '（使用者偏好日文／繁中辨識：請精準保留日文漢字與假名姓名、職稱與地址）'
          : languageHint === 'zh-TW'
            ? '（使用者偏好繁體中文優先：中英雙語名片請將中文姓名作為 full_name）'
            : '';

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      {
        text:
          (backImage
            ? '以下為同一張名片的「正面」與「背面」透視校正圖檔，請合併抽取結構化欄位：'
            : '以下為名片「正面」透視校正圖檔，請抽取結構化欄位：') + langInstruction,
      },
      {
        inlineData: {
          mimeType: frontImage.mimeType,
          data: frontImage.buffer.toString('base64'),
        },
      },
    ];

    if (backImage) {
      parts.push({
        inlineData: {
          mimeType: backImage.mimeType,
          data: backImage.buffer.toString('base64'),
        },
      });
    }

    const attemptTimeoutMs = resolveNamecardTimeoutMs(Boolean(backImage));

    const response = await callGeminiWithRetry(
      (model) => {
        const thinkingConfig = buildFastVisionThinkingConfig(model);
        const maxOutputTokens = resolveVisionMaxOutputTokens(model);
        return ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts }],
          config: {
            systemInstruction: SYSTEM_PROMPT,
            temperature: 0.1,
            ...(maxOutputTokens ? { maxOutputTokens } : {}),
            responseMimeType: 'application/json',
            responseSchema: NAMECARD_RESPONSE_SCHEMA,
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        });
      },
      {
        contextLabel: '名片 AI 辨識',
        maxAttemptsPerModel: 1,
        attemptTimeoutMs,
      }
    );

    const rawText = response.text;
    if (!rawText) {
      throw new Error('Gemini Vision API 回傳空白內容');
    }

    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    return normalizeExtractedCard(parsed);
  }
}

export const geminiVisionService = new GeminiVisionService();
