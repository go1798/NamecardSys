export interface NcsClientConfig {
  apiBaseUrl: string;
  apiKey: string;
  cacheTtlMs?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

export class NcsAssistantClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly cacheTtlMs: number;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(config: NcsClientConfig) {
    this.baseUrl = config.apiBaseUrl.trim().replace(/\/+$/, '');
    this.apiKey = config.apiKey.trim();
    this.cacheTtlMs = config.cacheTtlMs ?? 30_000;
    this.timeoutMs = config.timeoutMs ?? 20_000;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  public clearCache(): void {
    this.cache.clear();
  }

  public async getJson<T>(path: string, params?: Record<string, string | number | boolean | undefined>): Promise<T> {
    if (!this.apiKey) {
      throw new Error('尚未設定 NCS_API_KEY 環境變數（請至 NCS鑫雲人脈系統「設定 → 應用加鎖與隱私」建立唯讀金鑰）');
    }

    const qs = new URLSearchParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== '') {
          qs.set(k, String(v));
        }
      }
    }
    const queryStr = qs.toString();
    const url = `${this.baseUrl}${path}${queryStr ? `?${queryStr}` : ''}`;

    const now = Date.now();
    if (this.cacheTtlMs > 0) {
      const hit = this.cache.get(url);
      if (hit && hit.expiresAt > now) {
        return hit.data as T;
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const resp = await this.fetchImpl(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          Accept: 'application/json',
          'User-Agent': 'ncs-namecard-mcp/1.0.0',
        },
        signal: controller.signal,
      });

      const bodyText = await resp.text();
      let parsed: unknown = null;
      if (bodyText) {
        try {
          parsed = JSON.parse(bodyText);
        } catch {
          parsed = bodyText;
        }
      }

      if (!resp.ok) {
        const errMsg =
          parsed && typeof parsed === 'object' && 'error' in parsed
            ? String((parsed as { error: unknown }).error)
            : `HTTP ${resp.status}`;
        throw new Error(`NCS API 錯誤 (${resp.status}): ${errMsg}`);
      }

      if (this.cacheTtlMs > 0) {
        if (this.cache.size > 100) this.cache.clear();
        this.cache.set(url, { data: parsed, expiresAt: now + this.cacheTtlMs });
      }
      return parsed as T;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`連線 NCS API 逾時（${Math.round(this.timeoutMs / 1000)} 秒），請稍候再試`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}
