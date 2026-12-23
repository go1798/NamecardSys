import { NcsAssistantClient } from './client.js';
import {
  formatContactDetailText,
  formatGiftsText,
  formatRemindersText,
  formatSearchContactsText,
  type ContactDetailResponse,
  type GiftsResponse,
  type RemindersResponse,
  type SearchContactsResponse,
} from './formatters.js';

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

/**
 * 4 支極簡省 Token 工具定義（總 Schema 約 380 Tokens）
 */
export const MCP_TOOLS = [
  {
    name: 'search_contacts',
    description: '搜尋名片摘要清單（姓名/暱稱/公司/統編/場合/分組）。需完整聯絡資料再呼 get_contact。',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: '搜尋關鍵字（姓名、公司、統編、代表人、場合或備註）' },
        tag: { type: 'string', description: '分組標籤名稱' },
        starred: { type: 'boolean', description: '僅查重點星標人脈' },
        limit: { type: 'integer', minimum: 1, maximum: 15, description: '筆數上限（預設 5）' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_contact',
    description: '取得單一聯絡人完整檔案（電話/信箱/社群/多身份名片/商工重點/近5筆互動與送禮）。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '聯絡人 UUID（由 search_contacts 取得）' },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_reminders',
    description: '一次查詢近期壽星與待跟進排程。',
    inputSchema: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: ['all', 'birthdays', 'followups'],
          description: '查詢類型（預設 all）',
        },
        days: { type: 'integer', minimum: 1, maximum: 60, description: '未來天數視窗（預設 14）' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'search_gifts',
    description: '查詢收送禮往來紀錄（依對象、年份、場合或方向篩選）。',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: '對象姓名、公司、禮品名或備註關鍵字' },
        year: { type: 'string', description: '4 碼西元年（例：2026）' },
        direction: { type: 'string', enum: ['sent', 'received'], description: '送出 sent 或收到 received' },
        occasion: { type: 'string', description: '場合（例：中秋、春節、生日）' },
        limit: { type: 'integer', minimum: 1, maximum: 25, description: '筆數上限（預設 10）' },
      },
      additionalProperties: false,
    },
  },
] as const;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class NcsMcpServer {
  constructor(private readonly client: NcsAssistantClient) {}

  public async handleMessage(msg: JsonRpcRequest): Promise<JsonRpcResponse | null> {
    // JSON-RPC Notification（無 id）不需回覆
    const isNotification = msg.id === undefined;

    if (msg.method === 'notifications/initialized' || msg.method === 'notifications/cancelled') {
      return null;
    }

    const id = msg.id ?? null;

    if (msg.method === 'initialize') {
      const requestedVersion =
        typeof msg.params?.protocolVersion === 'string' ? msg.params.protocolVersion : '2024-11-05';
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: requestedVersion,
          capabilities: { tools: {} },
          serverInfo: {
            name: 'ncs-namecard-mcp',
            version: '1.0.0',
          },
        },
      };
    }

    if (msg.method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (msg.method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
    }

    if (msg.method === 'resources/list') {
      return { jsonrpc: '2.0', id, result: { resources: [] } };
    }

    if (msg.method === 'prompts/list') {
      return { jsonrpc: '2.0', id, result: { prompts: [] } };
    }

    if (msg.method === 'tools/call') {
      const toolName = typeof msg.params?.name === 'string' ? msg.params.name : '';
      const args =
        msg.params?.arguments && typeof msg.params.arguments === 'object'
          ? (msg.params.arguments as Record<string, unknown>)
          : {};

      try {
        const text = await this.executeTool(toolName, args);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text }],
          },
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: `查詢失敗：${message}` }],
            isError: true,
          },
        };
      }
    }

    if (isNotification) return null;

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${msg.method}` },
    };
  }

  private async executeTool(name: string, args: Record<string, unknown>): Promise<string> {
    if (name === 'search_contacts') {
      const data = await this.client.getJson<SearchContactsResponse>('/assistant/search', {
        q: typeof args.q === 'string' ? args.q : undefined,
        tag: typeof args.tag === 'string' ? args.tag : undefined,
        starred: typeof args.starred === 'boolean' ? args.starred : undefined,
        limit: typeof args.limit === 'number' ? args.limit : undefined,
      });
      return formatSearchContactsText(data);
    }

    if (name === 'get_contact') {
      const cardId = typeof args.id === 'string' ? args.id.trim() : '';
      if (!UUID_REGEX.test(cardId)) {
        throw new Error('請提供有效的聯絡人 UUID（請先呼叫 search_contacts 取得 id）');
      }
      const data = await this.client.getJson<ContactDetailResponse>(`/assistant/cards/${cardId}`);
      return formatContactDetailText(data);
    }

    if (name === 'list_reminders') {
      const data = await this.client.getJson<RemindersResponse>('/assistant/reminders', {
        type: typeof args.type === 'string' ? args.type : undefined,
        days: typeof args.days === 'number' ? args.days : undefined,
      });
      return formatRemindersText(data);
    }

    if (name === 'search_gifts') {
      const data = await this.client.getJson<GiftsResponse>('/assistant/gifts', {
        q: typeof args.q === 'string' ? args.q : undefined,
        year: typeof args.year === 'string' ? args.year : undefined,
        direction: typeof args.direction === 'string' ? args.direction : undefined,
        occasion: typeof args.occasion === 'string' ? args.occasion : undefined,
        limit: typeof args.limit === 'number' ? args.limit : undefined,
      });
      return formatGiftsText(data);
    }

    throw new Error(`未知的工具名稱：${name}`);
  }
}
