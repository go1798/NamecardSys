import { env } from '../config/env.js';
import { HttpError } from '../middleware/errorHandler.js';

export interface GeminiRetryOptions {
  primaryModel?: string;
  fallbackModels?: string[];
  /** 是否自動附加內建免費多模型備援逃生梯（預設 true） */
  includeDefaultFallbacks?: boolean;
  maxAttemptsPerModel?: number;
  retryDelaysMs?: number[];
  /** 單次模型呼叫超時毫秒數（預設 20000ms，超時立即切換備援模型不卡頓；0 代表不設限） */
  attemptTimeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  contextLabel?: string;
}

/**
 * 內建多模型自動逃生梯（依延遲與穩定度由快至慢排序）：
 * 當主模型遇 Google 持續 503 塞車、429 額度滿、404 或回應逾時時，
 * 免手動改環境變數即可自動依序切換至最快可用 Vision 模型。
 */
export const DEFAULT_GEMINI_FALLBACK_MODELS = [
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash-lite',
  'gemini-2.0-flash',
  'gemini-2.5-flash',
  'gemini-3-flash-preview',
];

const DEFAULT_RETRY_DELAYS_MS = [800];
const DEFAULT_ATTEMPT_TIMEOUT_MS = 20_000;
export const COOLDOWN_TIMEOUT_MS = 60 * 1000; // 408 單次逾時僅短冷卻 60 秒，避免誤鎖正常模型
export const COOLDOWN_429_MS = 3 * 60 * 1000; // 429 額度滿冷卻 3 分鐘
export const COOLDOWN_503_MS = 5 * 60 * 1000; // 503 尖峰過載冷卻 5 分鐘
export const COOLDOWN_404_MS = 30 * 60 * 1000; // 404 模型不可用冷卻 30 分鐘

const modelCooldownUntil = new Map<string, number>();

export function resetGeminiModelCooldowns(): void {
  modelCooldownUntil.clear();
}

export function markGeminiModelCooldown(model: string, durationMs = COOLDOWN_503_MS): void {
  modelCooldownUntil.set(model, Date.now() + durationMs);
}

export function clearGeminiModelCooldown(model: string): void {
  modelCooldownUntil.delete(model);
}

export function getGeminiModelCooldownRemainingMs(model: string, now = Date.now()): number {
  const until = modelCooldownUntil.get(model);
  if (!until || until <= now) return 0;
  return until - now;
}

function isModelInCooldown(model: string, now = Date.now()): boolean {
  const until = modelCooldownUntil.get(model);
  if (!until) return false;
  if (until <= now) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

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

export function extractGeminiHttpStatus(err: unknown): number | null {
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
  const status = extractGeminiHttpStatus(err);
  if (
    status === 408 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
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
    text.includes('timeout') ||
    text.includes('fetch failed')
  );
}

async function runWithAttemptTimeout<T>(
  task: Promise<T>,
  timeoutMs: number,
  model: string
): Promise<T> {
  if (!timeoutMs || timeoutMs <= 0) return task;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`408 Request timeout after ${timeoutMs}ms on ${model}`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([task, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function formatCompactModelName(model: string): string {
  return model.replace(/^gemini-/i, '');
}

export function formatGeminiAttemptSummary(
  entries: Array<{ model: string; status: string }>
): string {
  return entries.map((e) => `${formatCompactModelName(e.model)}:${e.status}`).join(', ');
}

/**
 * 將生硬的 Google Gemini 原始錯誤轉換為乾淨易懂的繁體中文 HttpError（附精簡診斷碼）
 */
export function toFriendlyGeminiError(
  err: unknown,
  contextLabel = 'AI 辨識服務',
  modelTag?: string,
  diagnosticSummary?: string
): HttpError {
  if (err instanceof HttpError) return err;

  const status = extractGeminiHttpStatus(err);
  const text = extractErrorText(err).toLowerCase();
  const suffix = diagnosticSummary
    ? ` [${diagnosticSummary}]`
    : modelTag
      ? ` [${status ?? 'ERR'} · ${modelTag}]`
      : status
        ? ` [${status}]`
        : '';

  if (
    status === 503 ||
    text.includes('unavailable') ||
    text.includes('high demand') ||
    text.includes('overloaded')
  ) {
    return new HttpError(
      503,
      `Google AI 伺服器目前尖峰忙碌中，請稍候幾秒後點擊「重新 AI 辨識」或先改用「本機免額度辨識」${suffix}`
    );
  }

  if (status === 429 || text.includes('resource_exhausted') || text.includes('rate limit')) {
    return new HttpError(
      429,
      `Google AI 免費請求頻率或額度暫時達上限，請稍候片刻再試或先改用「本機免額度辨識」${suffix}`
    );
  }

  if (status === 408 || text.includes('timeout') || text.includes('etimedout')) {
    return new HttpError(
      504,
      `${contextLabel}回應逾時，可能因名片資訊較多或 Google 連線忙碌，請再點一次「重新 AI 辨識」或先改用「本機免額度辨識」${suffix}`
    );
  }

  if (
    status === 401 ||
    status === 403 ||
    text.includes('api_key_invalid') ||
    text.includes('permission_denied')
  ) {
    return new HttpError(502, `Google AI 金鑰驗證異常，請聯絡系統管理員檢查後端設定${suffix}`);
  }

  if (status === 404 || text.includes('not_found') || text.includes('no longer available')) {
    return new HttpError(502, `目前設定的 AI 模型暫時無法存取，請聯絡系統管理員確認模型設定${suffix}`);
  }

  return new HttpError(502, `${contextLabel}暫時無法回應，請稍候幾秒再試一次${suffix}`);
}

export function resolveGeminiModelChain(
  primary?: string,
  fallbacks?: string[],
  includeDefaultFallbacks = true
): string[] {
  const configuredFallbacks = (env.GEMINI_FALLBACK_MODEL || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);

  const explicitFallbacks = fallbacks ?? configuredFallbacks;
  const rawList = [
    primary || env.GEMINI_MODEL,
    ...explicitFallbacks,
    ...(includeDefaultFallbacks ? DEFAULT_GEMINI_FALLBACK_MODELS : []),
  ];

  const unique: string[] = [];
  for (const m of rawList) {
    const trimmed = m.trim();
    if (trimmed && !unique.includes(trimmed)) {
      unique.push(trimmed);
    }
  }

  // 將未在冷卻期內的健康模型排在前面，處於 503/404 冷卻期的模型往後移，避免每次掃描都白等故障模型
  const now = Date.now();
  const healthy = unique.filter((m) => !isModelInCooldown(m, now));
  const cooling = unique.filter((m) => isModelInCooldown(m, now));
  return [...healthy, ...cooling];
}

/**
 * 統一包裝 Google Gemini API 呼叫：
 * 1. 遭遇 503 暫時過載時進行快速重試（預設最多 2 次，間隔 800ms），不再傻等 20+ 秒
 * 2. 主模型持續 503 / 429 / 404 時自動標記冷卻並切換至內建多模型逃生梯
 * 3. 成功回應的模型立刻清除冷卻，後續請求直連健康模型秒出結果
 * 4. 全數失敗時轉換為乾淨繁體中文 HttpError（附精簡診斷碼）
 */
export async function callGeminiWithRetry<T>(
  runner: (model: string) => Promise<T>,
  options: GeminiRetryOptions = {}
): Promise<T> {
  const includeDefaults =
    options.includeDefaultFallbacks ?? (options.fallbackModels === undefined);
  const models = resolveGeminiModelChain(
    options.primaryModel,
    options.fallbackModels,
    includeDefaults
  );
  const maxAttempts = Math.max(1, options.maxAttemptsPerModel ?? 2);
  const delays = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  const attemptTimeoutMs = options.attemptTimeoutMs ?? DEFAULT_ATTEMPT_TIMEOUT_MS;
  const sleep = options.sleep ?? defaultSleep;
  const contextLabel = options.contextLabel ?? 'AI 辨識服務';

  let lastError: unknown;
  let lastModel: string | undefined;
  const attemptFailures: Array<{ model: string; status: string }> = [];

  for (let mIdx = 0; mIdx < models.length; mIdx += 1) {
    const model = models[mIdx];
    const hasNextModel = mIdx < models.length - 1;
    // 若模型仍在冷卻中且已經輪到它（代表全部都冷卻），只試 1 次避免拖長等待
    const attemptsForThisModel = isModelInCooldown(model) && hasNextModel ? 1 : maxAttempts;

    for (let attempt = 1; attempt <= attemptsForThisModel; attempt += 1) {
      try {
        const result = await runWithAttemptTimeout(runner(model), attemptTimeoutMs, model);
        clearGeminiModelCooldown(model);
        return result;
      } catch (err) {
        lastError = err;
        lastModel = model;
        const transient = isTransientGeminiError(err);
        const status = extractGeminiHttpStatus(err);
        const statusLabel = status ? String(status) : 'ERR';

        // 401/403 金鑰權限錯：所有模型都會失敗，立即中止
        if (status === 401 || status === 403) {
          throw toFriendlyGeminiError(err, contextLabel, model);
        }

        // 404 模型不可用：標記 30 分鐘冷卻並立刻跳下一個備援模型
        if (status === 404) {
          markGeminiModelCooldown(model, COOLDOWN_404_MS);
          attemptFailures.push({ model, status: statusLabel });
          if (hasNextModel) {
            console.warn(
              `[GeminiRetry] 模型 ${model} 回傳 404，切換至備援模型 ${models[mIdx + 1]}`
            );
            break;
          }
          const summary =
            attemptFailures.length > 1 ? formatGeminiAttemptSummary(attemptFailures) : undefined;
          throw toFriendlyGeminiError(err, contextLabel, model, summary);
        }

        // 408 單次逾時（短冷卻 60s）或 429 額度滿（冷卻 3m）：立即切換備援模型，避免卡死重複等待
        if (status === 408 || status === 429) {
          const cooldownMs = status === 408 ? COOLDOWN_TIMEOUT_MS : COOLDOWN_429_MS;
          markGeminiModelCooldown(model, cooldownMs);
          attemptFailures.push({ model, status: statusLabel });
          if (hasNextModel) {
            console.warn(
              `[GeminiRetry] 模型 ${model} 回傳 ${status}，立即切換至備援模型 ${models[mIdx + 1]}`
            );
            break;
          }
          break;
        }

        if (!transient) {
          throw toFriendlyGeminiError(err, contextLabel, model);
        }

        if (attempt < attemptsForThisModel) {
          const waitMs = delays[Math.min(attempt - 1, delays.length - 1)] ?? 800;
          console.warn(
            `[GeminiRetry] ${contextLabel} 模型 ${model} 第 ${attempt}/${attemptsForThisModel} 次遇暫時性過載，${waitMs}ms 後自動重試...`
          );
          await sleep(waitMs);
        } else {
          markGeminiModelCooldown(model, COOLDOWN_503_MS);
          attemptFailures.push({ model, status: statusLabel });
          if (hasNextModel) {
            console.warn(
              `[GeminiRetry] 模型 ${model} 連續 ${attemptsForThisModel} 次失敗，標記冷卻並切換至備援模型 ${models[mIdx + 1]}`
            );
          }
        }
      }
    }
  }

  const diagnosticSummary =
    attemptFailures.length > 1 ? formatGeminiAttemptSummary(attemptFailures) : undefined;
  throw toFriendlyGeminiError(lastError, contextLabel, lastModel, diagnosticSummary);
}
