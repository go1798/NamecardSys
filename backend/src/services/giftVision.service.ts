import { GoogleGenAI, Type, type Schema } from '@google/genai';
import { env } from '../config/env.js';
import { callGeminiWithRetry } from './geminiRetry.js';

export interface GiftPriceSourceLink {
  title: string;
  url: string;
}

export interface GiftPhotoAnalysisResult {
  gift_name: string;
  brand: string | null;
  estimated_value: number | null;
  price_range: string | null;
  price_source: string;
  suggested_occasion: string | null;
  google_shopping_query: string;
  used_web_search: boolean;
  sources: GiftPriceSourceLink[];
}

const ALLOWED_OCCASIONS = new Set([
  '春節',
  '端午',
  '中秋',
  '生日',
  '開幕／升遷',
  '拜訪伴手禮',
  '婚喪喜慶',
  '其他',
]);

const GIFT_VISION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    gift_name: {
      type: Type.STRING,
      description: '繁體中文完整品名（包含品牌、商品名稱與規格／入數／容量，例：微熱山丘 鳳梨酥 10入裝）',
    },
    brand: {
      type: Type.STRING,
      nullable: true,
      description: '品牌名稱（例：微熱山丘、約翰走路、舊振南）',
    },
    estimated_value: {
      type: Type.INTEGER,
      nullable: true,
      description: '台灣市場參考售價（新台幣純整數，例：500；完全無法判斷時回傳 null）',
    },
    price_range: {
      type: Type.STRING,
      nullable: true,
      description: '台灣市場價格區間文字（例：NT$ 480 ~ 550）',
    },
    price_source: {
      type: Type.STRING,
      description: '估價依據簡述（30字內，例：台灣官網與電商行情參考）',
    },
    suggested_occasion: {
      type: Type.STRING,
      nullable: true,
      enum: ['春節', '端午', '中秋', '生日', '開幕／升遷', '拜訪伴手禮', '婚喪喜慶', '其他'],
      description: '最適合的送禮場合分類',
    },
    google_shopping_query: {
      type: Type.STRING,
      description: '適合到 Google 購物查價的精準關鍵字（例：微熱山丘 鳳梨酥 10入）',
    },
  },
  required: [
    'gift_name',
    'brand',
    'estimated_value',
    'price_range',
    'price_source',
    'suggested_occasion',
    'google_shopping_query',
  ],
};

const GIFT_GROUNDED_PROMPT = `你是台灣商務送禮與精品禮盒估價專家。
請仔細辨識這張禮品／禮盒／酒類／茶葉／伴手禮照片中的品牌、商品全名、規格（入數、容量、年份、禮盒款式），並使用 Google 搜尋查詢台灣官網、momo、PChome 或台灣專賣店的最新新台幣（NT$）市場售價。

請嚴格只回傳一個純 JSON 物件（不要任何多餘說明文字或註解），格式如下：
{
  "gift_name": "品牌＋完整商品名稱＋規格（繁體中文）",
  "brand": "品牌名稱或 null",
  "estimated_value": 1200,
  "price_range": "NT$ 1,100 ~ 1,350",
  "price_source": "台灣官網／電商查詢參考價（簡述30字內）",
  "suggested_occasion": "春節|端午|中秋|生日|開幕／升遷|拜訪伴手禮|婚喪喜慶|其他",
  "google_shopping_query": "最精準的台灣購物搜尋關鍵字"
}

注意事項：
- estimated_value 必須為新台幣純整數（例如 1200），取台灣常見合理市價中位數；若真的完全無法辨識品項則回傳 null。
- 請優先辨識包裝上的繁體中文、英文或日文品牌標誌與型號。`;

export function parseDataUrlImage(dataUrl: string): { mimeType: string; base64: string } | null {
  const match = dataUrl.trim().match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  return {
    mimeType: match[1],
    base64: match[2].replace(/\s+/g, ''),
  };
}

export function extractJsonObjectFromText(text: string): Record<string, unknown> | null {
  const cleaned = text
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  try {
    const direct = JSON.parse(cleaned) as unknown;
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct as Record<string, unknown>;
    }
  } catch {
    // try substring extraction
  }

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const sub = JSON.parse(cleaned.slice(start, end + 1)) as unknown;
    if (sub && typeof sub === 'object' && !Array.isArray(sub)) {
      return sub as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

export function normalizeGiftAnalysis(
  raw: Record<string, unknown>,
  usedWebSearch: boolean,
  sources: GiftPriceSourceLink[] = []
): GiftPhotoAnalysisResult {
  const cleanStr = (v: unknown): string | null => {
    if (typeof v !== 'string') return null;
    const t = v.trim();
    if (!t || /^null$/i.test(t) || /^n\/a$/i.test(t)) return null;
    return t;
  };

  const giftName = cleanStr(raw.gift_name) || '未辨識禮品';
  const brand = cleanStr(raw.brand);

  let estimatedValue: number | null = null;
  if (typeof raw.estimated_value === 'number' && Number.isFinite(raw.estimated_value)) {
    const rounded = Math.round(raw.estimated_value);
    if (rounded > 0 && rounded <= 10_000_000) estimatedValue = rounded;
  } else if (typeof raw.estimated_value === 'string') {
    const digits = raw.estimated_value.replace(/[^\d]/g, '');
    if (digits) {
      const n = Number(digits);
      if (Number.isFinite(n) && n > 0 && n <= 10_000_000) estimatedValue = n;
    }
  }

  const priceRange = cleanStr(raw.price_range);
  const priceSource =
    cleanStr(raw.price_source) ||
    (usedWebSearch ? 'Google 聯網搜尋台灣參考價' : 'AI 依品牌與規格估算行情');

  const rawOccasion = cleanStr(raw.suggested_occasion);
  const suggestedOccasion =
    rawOccasion && ALLOWED_OCCASIONS.has(rawOccasion) ? rawOccasion : null;

  const googleShoppingQuery = cleanStr(raw.google_shopping_query) || giftName;

  return {
    gift_name: giftName,
    brand,
    estimated_value: estimatedValue,
    price_range: priceRange,
    price_source: priceSource,
    suggested_occasion: suggestedOccasion,
    google_shopping_query: googleShoppingQuery,
    used_web_search: usedWebSearch,
    sources: sources.slice(0, 3),
  };
}

class GiftVisionService {
  private client: GoogleGenAI | null = null;

  private getClient(): GoogleGenAI {
    if (!env.GEMINI_API_KEY) {
      throw new Error('後端尚未設定 GEMINI_API_KEY，無法進行禮品 AI 辨識查價');
    }
    if (!this.client) {
      this.client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    }
    return this.client;
  }

  public async analyzeGiftPhoto(photoDataUrl: string): Promise<GiftPhotoAnalysisResult> {
    const parsedImg = parseDataUrlImage(photoDataUrl);
    if (!parsedImg) {
      throw new Error('無效的圖片格式，請重新拍攝或從相簿選擇照片');
    }

    const ai = this.getClient();
    const imagePart = {
      inlineData: {
        data: parsedImg.base64,
        mimeType: parsedImg.mimeType,
      },
    };

    // 軌道一：優先啟用 Google Search Grounding 聯網查台灣最新市價（遇暫時過載自動重試 2 次，失敗再落入純視覺）
    try {
      const groundedResp = await callGeminiWithRetry(
        (model) =>
          ai.models.generateContent({
            model,
            contents: [imagePart, { text: GIFT_GROUNDED_PROMPT }],
            config: {
              temperature: 0.1,
              tools: [{ googleSearch: {} }],
            },
          }),
        { maxAttemptsPerModel: 2, retryDelaysMs: [1000], contextLabel: '禮品聯網查價' }
      );

      const rawText = groundedResp.text ?? '';
      const jsonObj = extractJsonObjectFromText(rawText);
      if (jsonObj) {
        const groundingMeta = groundedResp.candidates?.[0]?.groundingMetadata as
          | {
              webSearchQueries?: string[];
              groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
            }
          | undefined;

        const sources: GiftPriceSourceLink[] = [];
        const seenUrls = new Set<string>();
        for (const chunk of groundingMeta?.groundingChunks ?? []) {
          const uri = chunk?.web?.uri;
          if (!uri || seenUrls.has(uri)) continue;
          seenUrls.add(uri);
          sources.push({
            title: chunk.web?.title || '參考來源',
            url: uri,
          });
        }

        const usedWebSearch =
          Boolean(groundingMeta?.webSearchQueries?.length) || sources.length > 0;

        return normalizeGiftAnalysis(jsonObj, usedWebSearch, sources);
      }
    } catch (err) {
      console.warn(
        '[GiftVision] Google Search grounding failed, falling back to pure vision:',
        err instanceof Error ? err.message : err
      );
    }

    // 軌道二：純 Gemini Vision Structured Outputs 備援估價（保證穩定可用）
    const fallbackResp = await callGeminiWithRetry(
      (model) =>
        ai.models.generateContent({
          model,
          contents: [
            imagePart,
            {
              text: '請辨識這張禮品／伴手禮／酒類／茶葉照片的品牌、完整品名與規格，並估算台灣市場常見新台幣售價（NT$）。',
            },
          ],
          config: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: GIFT_VISION_SCHEMA,
          },
        }),
      { contextLabel: '禮品 AI 查價' }
    );

    const fallbackText = fallbackResp.text ?? '{}';
    const parsedFallback = extractJsonObjectFromText(fallbackText) ?? {};
    return normalizeGiftAnalysis(parsedFallback, false, []);
  }
}

export const giftVisionService = new GiftVisionService();
