import { env } from '../config/env.js';
import { HttpError } from '../middleware/errorHandler.js';

export interface GeminiRetryOptions {
  primaryModel?: string;
  fallbackModels?: string[];
  maxAttemptsPerModel?: number;
  retryDelaysMs?: number[];
  sleep?: (ms: number) => Promise<void>;
  contextLabel?: string;
}

const DEFAULT_RETRY_DELAYS_MS = [1200, 2500];

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractErrorText(err: unknown): string {
  if (err instanceof Error) {
    const anyErr = err as Error & { status?: unknown; code?: unknown };
    const statusPart = anyErr.status ? ` status:${String(anyErr.status)}` : '';
    const codePart = anyErr.code ? ` code:${String(anyErr.code)}` : '';
    return `${err.message}${statusPart}${codePart}`;
  }
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function extractHttpStatus(err: unknown): number | null {
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    for (const key of ['status', 'statusCode', 'code']) {
      const val = Number(obj[key]);
      if (Number.isInteger(val) && val >= 400 && val < 600) return val;
    }
  }
  const text = extractErrorText(err);
  const match = text.match(/\b(400|401|403|404|408|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : null;
}

/**
 * 判斷是否為 Google Gemini 暫時性過載／網路瞬斷錯誤（適合自動重試）
 */
export function isTransientGeminiError(err: unknown): boolean {
  const status = extractHttpStatus(err);
  if (status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const text = extractErrorText(err).toLowerCase();
  return (
    text.includes('unavailable') ||
    text.includes('high demand') ||
    text.includes('overloaded') ||
    text.includes('resource_exhausted') ||
    text.includes('rate limit') ||
    text.includes('temporarily') ||
    text.includes('econnreset') ||
    text.includes('etimedout') ||
    text.includes('fetch failed')
  );
}

/**
 * 將生硬的 Google Gemini 原始錯誤轉換為乾淨易懂的繁體中文 HttpError
 */
export function toFriendlyGeminiError(err: unknown, contextLabel = 'AI 辨識服務'): HttpError {
  if (err instanceof HttpError) return err;

  const status = extractHttpStatus(err);
  const text = extractErrorText(err).toLowerCase();

  if (
    status === 503 ||
    text.includes('unavailable') ||
    text.includes('high demand') ||
    text.includes('overloaded')
  ) {
    return new HttpError(
      503,
      'Google AI 伺服器目前尖峰忙碌中，請稍候幾秒後點擊「重新 AI 辨識」再試一次'
    );
  }

  if (status === 429 || text.includes('resource_exhausted') || text.includes('rate limit')) {
    return new HttpError(429, 'Google AI 請求過於頻繁或暫時達流量上限，請稍候片刻再試');
  }

  if (
    status === 401 ||
    status === 403 ||
    text.includes('api_key_invalid') ||
    text.includes('permission_denied')
  ) {
    return new HttpError(502, 'Google AI 金鑰驗證異常，請聯絡系統管理員檢查後端設定');
  }

  if (status === 404 || text.includes('not_found') || text.includes('no longer available')) {
    return new HttpError(502, '目前設定的 AI 模型暫時無法存取，請聯絡系統管理員確認模型設定');
  }

  return new HttpError(502, `${contextLabel}暫時無法回應，請稍候幾秒再試一次`);
}

export function resolveGeminiModelChain(primary?: string, fallbacks?: string[]): string[] {
  const configuredFallbacks = (env.GEMINI_FALLBACK_MODEL || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);

  const rawList = [primary || env.GEMINI_MODEL, ...(fallbacks ?? configuredFallbacks)];
  const unique: string[] = [];
  for (const m of rawList) {
    const trimmed = m.trim();
    if (trimmed && !unique.includes(trimmed)) {
      unique.push(trimmed);
    }
  }
  return unique;
}

/**
 * 統一包裝 Google Gemini API 呼叫：
 * 1. 遭遇 503 / 429 / 網路瞬斷時自動進行指數退避重試（預設最多 3 次：間隔 1.2s → 2.5s）
 * 2. 若有設定 GEMINI_FALLBACK_MODEL，主模型持續過載或不可用時自動切換備援模型
 * 3. 全數失敗時轉換為乾淨繁體中文 HttpError，避免將原始英文 JSON 錯誤暴露給使用者
 */
export async function callGeminiWithRetry<T>(
  runner: (model: string) => Promise<T>,
  options: GeminiRetryOptions = {}
): Promise<T> {
  const models = resolveGeminiModelChain(options.primaryModel, options.fallbackModels);
  const maxAttempts = Math.max(1, options.maxAttemptsPerModel ?? 3);
  const delays = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  const sleep = options.sleep ?? defaultSleep;
  const contextLabel = options.contextLabel ?? 'AI 辨識服務';

  let lastError: unknown;

  for (let mIdx = 0; mIdx < models.length; mIdx += 1) {
    const model = models[mIdx];
    const hasNextModel = mIdx < models.length - 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await runner(model);
      } catch (err) {
        lastError = err;
        const transient = isTransientGeminiError(err);
        const status = extractHttpStatus(err);

        // 若主模型 404 不可用且有備援模型，直接跳下一個備援模型
        if (status === 404 && hasNextModel) {
          console.warn(
            `[GeminiRetry] 模型 ${model} 回傳 404，切換至備援模型 ${models[mIdx + 1]}`
          );
          break;
        }

        if (!transient) {
          throw toFriendlyGeminiError(err, contextLabel);
        }

        if (attempt < maxAttempts) {
          const waitMs = delays[Math.min(attempt - 1, delays.length - 1)] ?? 1500;
          console.warn(
            `[GeminiRetry] ${contextLabel} 模型 ${model} 第 ${attempt}/${maxAttempts} 次遇暫時性過載，${waitMs}ms 後自動重試...`
          );
          await sleep(waitMs);
        } else if (hasNextModel) {
          console.warn(
            `[GeminiRetry] 模型 ${model} 連續 ${maxAttempts} 次失敗，切換至備援模型 ${models[mIdx + 1]}`
          );
        }
      }
    }
  }

  throw toFriendlyGeminiError(lastError, contextLabel);
}
