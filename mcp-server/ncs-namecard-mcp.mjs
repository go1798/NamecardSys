#!/usr/bin/env node

// src/index.ts
import readline from "node:readline";

// src/client.ts
var NcsAssistantClient = class {
  baseUrl;
  apiKey;
  cacheTtlMs;
  timeoutMs;
  fetchImpl;
  cache = /* @__PURE__ */ new Map();
  constructor(config) {
    this.baseUrl = config.apiBaseUrl.trim().replace(/\/+$/, "");
    this.apiKey = config.apiKey.trim();
    this.cacheTtlMs = config.cacheTtlMs ?? 3e4;
    this.timeoutMs = config.timeoutMs ?? 2e4;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }
  clearCache() {
    this.cache.clear();
  }
  async getJson(path, params) {
    if (!this.apiKey) {
      throw new Error("\u5C1A\u672A\u8A2D\u5B9A NCS_API_KEY \u74B0\u5883\u8B8A\u6578\uFF08\u8ACB\u81F3 NCS\u946B\u96F2\u4EBA\u8108\u7CFB\u7D71\u300C\u8A2D\u5B9A \u2192 \u61C9\u7528\u52A0\u9396\u8207\u96B1\u79C1\u300D\u5EFA\u7ACB\u552F\u8B80\u91D1\u9470\uFF09");
    }
    const qs = new URLSearchParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== void 0 && v !== "") {
          qs.set(k, String(v));
        }
      }
    }
    const queryStr = qs.toString();
    const url = `${this.baseUrl}${path}${queryStr ? `?${queryStr}` : ""}`;
    const now = Date.now();
    if (this.cacheTtlMs > 0) {
      const hit = this.cache.get(url);
      if (hit && hit.expiresAt > now) {
        return hit.data;
      }
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const resp = await this.fetchImpl(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          Accept: "application/json",
          "User-Agent": "ncs-namecard-mcp/1.0.0"
        },
        signal: controller.signal
      });
      const bodyText = await resp.text();
      let parsed = null;
      if (bodyText) {
        try {
          parsed = JSON.parse(bodyText);
        } catch {
          parsed = bodyText;
        }
      }
      if (!resp.ok) {
        const errMsg = parsed && typeof parsed === "object" && "error" in parsed ? String(parsed.error) : `HTTP ${resp.status}`;
        throw new Error(`NCS API \u932F\u8AA4 (${resp.status}): ${errMsg}`);
      }
      if (this.cacheTtlMs > 0) {
        if (this.cache.size > 100) this.cache.clear();
        this.cache.set(url, { data: parsed, expiresAt: now + this.cacheTtlMs });
      }
      return parsed;
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`\u9023\u7DDA NCS API \u903E\u6642\uFF08${Math.round(this.timeoutMs / 1e3)} \u79D2\uFF09\uFF0C\u8ACB\u7A0D\u5019\u518D\u8A66`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
};

// src/formatters.ts
var NOTE_TYPE_ZH = {
  meeting: "\u6703\u9762",
  call: "\u901A\u8A71",
  negotiation: "\u6D3D\u8AC7",
  followup: "\u8DDF\u9032",
  memo: "\u5099\u5FD8"
};
function formatSearchContactsText(data) {
  if (!data.items || data.items.length === 0) {
    return "\u67E5\u7121\u7B26\u5408\u7684\u540D\u7247\u3002";
  }
  const lines = [
    data.total > data.shown ? `\u5171 ${data.total} \u7B46\uFF08\u986F\u793A\u524D ${data.shown} \u7B46\uFF0C\u53EF\u7E2E\u5C0F\u95DC\u9375\u5B57\u6216\u8ABF\u9AD8 limit\uFF09\uFF1A` : `\u5171 ${data.total} \u7B46\uFF1A`
  ];
  data.items.forEach((c, idx) => {
    const parts = [];
    const nameLabel = [
      c.starred ? "\u2605" : "",
      c.name,
      c.en ? `(${c.en})` : "",
      c.nick ? `/${c.nick}` : ""
    ].filter(Boolean).join("");
    parts.push(nameLabel);
    const org = [c.company, c.title].filter(Boolean).join("\xB7");
    if (org) parts.push(org);
    if (c.phone) parts.push(c.phone);
    if (c.email) parts.push(c.email);
    if (c.tax_id) parts.push(`\u7D71\u7DE8:${c.tax_id}`);
    if (c.tags?.length) parts.push(`#${c.tags.join(" #")}`);
    if (c.extra_cards) parts.push(`+${c.extra_cards}\u8EAB\u4EFD`);
    parts.push(`id:${c.id}`);
    lines.push(`${idx + 1}. ${parts.join(" | ")}`);
  });
  return lines.join("\n");
}
function formatContactDetailText(c) {
  const lines = [];
  const head = [
    c.starred ? "\u2605" : "",
    c.name,
    c.en ? ` (${c.en})` : "",
    c.nick ? ` [${c.nick}]` : ""
  ].join("");
  lines.push(`\u806F\u7D61\u4EBA: ${head}`);
  const orgParts = [
    c.company,
    c.dept,
    c.titles?.length ? c.titles.join("/") : "",
    c.tax_id ? `\u7D71\u7DE8:${c.tax_id}` : ""
  ].filter(Boolean);
  if (orgParts.length) lines.push(`\u8077\u7A31\u516C\u53F8: ${orgParts.join(" \xB7 ")}`);
  if (c.phones?.length) lines.push(`\u96FB\u8A71: ${c.phones.join(", ")}`);
  if (c.emails?.length) lines.push(`\u4FE1\u7BB1: ${c.emails.join(", ")}`);
  if (c.social && Object.keys(c.social).length > 0) {
    const s = Object.entries(c.social).map(([k, v]) => `${k}:${v}`).join(", ");
    lines.push(`\u793E\u7FA4: ${s}`);
  }
  if (c.website) lines.push(`\u7DB2\u7AD9: ${c.website}`);
  if (c.address) lines.push(`\u5730\u5740: ${c.address}`);
  if (c.birthday) lines.push(`\u751F\u65E5: ${c.birthday}`);
  if (c.met_at) lines.push(`\u8A8D\u8B58\u5834\u5408: ${c.met_at}`);
  if (c.industry) lines.push(`\u7522\u696D: ${c.industry}`);
  if (c.referrer) lines.push(`\u5F15\u85A6\u4EBA: ${c.referrer}`);
  if (c.tags?.length) lines.push(`\u5206\u7D44: ${c.tags.join(", ")}`);
  if (c.prefs) lines.push(`\u559C\u597D: ${c.prefs}`);
  if (c.memo) lines.push(`\u5099\u8A3B: ${c.memo}`);
  if (c.identities?.length) {
    lines.push("\u5176\u4ED6\u540D\u7247\u8EAB\u4EFD:");
    for (const idn of c.identities) {
      const segs = [
        idn.historical ? "[\u6B77\u53F2]" : "",
        idn.company,
        idn.dept,
        idn.titles?.join("/"),
        idn.tax_id ? `\u7D71\u7DE8:${idn.tax_id}` : "",
        idn.phones?.join(","),
        idn.emails?.join(",")
      ].filter(Boolean);
      lines.push(`- ${segs.join(" | ")}`);
    }
  }
  if (c.company_gov) {
    const g = c.company_gov;
    const segs = [
      g.name,
      g.status,
      g.rep ? `\u4EE3\u8868\u4EBA:${g.rep}` : "",
      g.capital ? `\u8CC7\u672C\u984D:${g.capital}` : "",
      g.est ? `\u8A2D\u7ACB:${g.est}` : ""
    ].filter(Boolean);
    if (segs.length) lines.push(`\u5546\u5DE5\u60C5\u5831: ${segs.join(" | ")}`);
    if (g.items?.length) lines.push(`\u71DF\u696D\u9805\u76EE(\u524D3): ${g.items.join("\u3001")}`);
  }
  if (c.recent_notes?.length) {
    lines.push("\u8FD1\u671F\u4E92\u52D5:");
    for (const n of c.recent_notes) {
      const t = n.type && NOTE_TYPE_ZH[n.type] || n.type || "\u5099\u5FD8";
      const fu = n.followup ? ` (\u8DDF\u9032:${n.followup})` : "";
      lines.push(`- ${n.date || ""} [${t}] ${n.text || ""}${fu}`);
    }
  }
  if (c.recent_gifts?.length) {
    lines.push("\u8FD1\u671F\u6536\u9001\u79AE:");
    for (const g of c.recent_gifts) {
      const qty = g.qty ? `\xD7${g.qty}` : "";
      const val = g.value_ntd !== void 0 ? ` NT$${g.value_ntd.toLocaleString("en-US")}` : "";
      const note = g.notes ? ` (${g.notes})` : "";
      lines.push(`- ${g.date || ""} [${g.dir}/${g.occasion}] ${g.item}${qty}${val}${note}`);
    }
  }
  return lines.join("\n");
}
function formatRemindersText(data) {
  const sections = [];
  if (data.birthdays !== void 0) {
    if (data.birthdays.length === 0) {
      sections.push("\u58FD\u661F: \u671F\u9593\u5167\u7121\u58FD\u661F");
    } else {
      const bLines = [`\u58FD\u661F (${data.birthdays.length} \u4F4D):`];
      for (const b of data.birthdays) {
        const when = b.in_days === 0 ? "\u4ECA\u5929" : b.in_days > 0 ? `${b.in_days}\u5929\u5F8C` : `${Math.abs(b.in_days)}\u5929\u524D`;
        const segs = [
          `${b.name}${b.company ? ` (${b.company})` : ""}`,
          `${b.mmdd} ${when}`,
          b.prefs ? `\u559C\u597D:${b.prefs}` : "",
          b.last_gift ? `\u4E0A\u6B21\u9001:${b.last_gift}` : "",
          `id:${b.id}`
        ].filter(Boolean);
        bLines.push(`- ${segs.join(" | ")}`);
      }
      sections.push(bLines.join("\n"));
    }
  }
  if (data.followups !== void 0) {
    if (data.followups.length === 0) {
      sections.push("\u5F85\u8DDF\u9032: \u671F\u9593\u5167\u7121\u6392\u7A0B");
    } else {
      const fLines = [`\u5F85\u8DDF\u9032 (${data.followups.length} \u7B46):`];
      for (const f of data.followups) {
        const t = f.type && NOTE_TYPE_ZH[f.type] || f.type || "";
        const segs = [
          f.due || "",
          `${f.name}${f.company ? ` (${f.company})` : ""}`,
          t ? `[${t}]` : "",
          f.text || "",
          `id:${f.card_id}`
        ].filter(Boolean);
        fLines.push(`- ${segs.join(" | ")}`);
      }
      sections.push(fLines.join("\n"));
    }
  }
  return sections.join("\n\n") || "\u76EE\u524D\u7121\u63D0\u9192\u4E8B\u9805\u3002";
}
function formatGiftsText(data) {
  if (!data.items || data.items.length === 0) {
    return "\u67E5\u7121\u7B26\u5408\u7684\u6536\u9001\u79AE\u7D00\u9304\u3002";
  }
  const lines = [
    data.total > data.shown ? `\u6536\u9001\u79AE\u5171 ${data.total} \u7B46\uFF08\u986F\u793A\u524D ${data.shown} \u7B46\uFF09\uFF1A` : `\u6536\u9001\u79AE\u5171 ${data.total} \u7B46\uFF1A`
  ];
  for (const g of data.items) {
    const qty = g.qty ? `\xD7${g.qty}` : "";
    const val = g.value_ntd !== void 0 ? ` NT$${g.value_ntd.toLocaleString("en-US")}` : "";
    const note = g.notes ? ` | ${g.notes}` : "";
    const who = `${g.name}${g.company ? `(${g.company})` : ""}`;
    lines.push(
      `- ${g.date || ""} [${g.dir}/${g.occasion}] ${who} \xB7 ${g.item}${qty}${val}${note} | card:${g.card_id}`
    );
  }
  return lines.join("\n");
}

// src/server.ts
var MCP_TOOLS = [
  {
    name: "search_contacts",
    description: "\u641C\u5C0B\u540D\u7247\u6458\u8981\u6E05\u55AE\uFF08\u59D3\u540D/\u66B1\u7A31/\u516C\u53F8/\u7D71\u7DE8/\u5834\u5408/\u5206\u7D44\uFF09\u3002\u9700\u5B8C\u6574\u806F\u7D61\u8CC7\u6599\u518D\u547C get_contact\u3002",
    inputSchema: {
      type: "object",
      properties: {
        q: { type: "string", description: "\u641C\u5C0B\u95DC\u9375\u5B57\uFF08\u59D3\u540D\u3001\u516C\u53F8\u3001\u7D71\u7DE8\u3001\u4EE3\u8868\u4EBA\u3001\u5834\u5408\u6216\u5099\u8A3B\uFF09" },
        tag: { type: "string", description: "\u5206\u7D44\u6A19\u7C64\u540D\u7A31" },
        starred: { type: "boolean", description: "\u50C5\u67E5\u91CD\u9EDE\u661F\u6A19\u4EBA\u8108" },
        limit: { type: "integer", minimum: 1, maximum: 15, description: "\u7B46\u6578\u4E0A\u9650\uFF08\u9810\u8A2D 5\uFF09" }
      },
      additionalProperties: false
    }
  },
  {
    name: "get_contact",
    description: "\u53D6\u5F97\u55AE\u4E00\u806F\u7D61\u4EBA\u5B8C\u6574\u6A94\u6848\uFF08\u96FB\u8A71/\u4FE1\u7BB1/\u793E\u7FA4/\u591A\u8EAB\u4EFD\u540D\u7247/\u5546\u5DE5\u91CD\u9EDE/\u8FD15\u7B46\u4E92\u52D5\u8207\u9001\u79AE\uFF09\u3002",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "\u806F\u7D61\u4EBA UUID\uFF08\u7531 search_contacts \u53D6\u5F97\uFF09" }
      },
      required: ["id"],
      additionalProperties: false
    }
  },
  {
    name: "list_reminders",
    description: "\u4E00\u6B21\u67E5\u8A62\u8FD1\u671F\u58FD\u661F\u8207\u5F85\u8DDF\u9032\u6392\u7A0B\u3002",
    inputSchema: {
      type: "object",
      properties: {
        type: {
          type: "string",
          enum: ["all", "birthdays", "followups"],
          description: "\u67E5\u8A62\u985E\u578B\uFF08\u9810\u8A2D all\uFF09"
        },
        days: { type: "integer", minimum: 1, maximum: 60, description: "\u672A\u4F86\u5929\u6578\u8996\u7A97\uFF08\u9810\u8A2D 14\uFF09" }
      },
      additionalProperties: false
    }
  },
  {
    name: "search_gifts",
    description: "\u67E5\u8A62\u6536\u9001\u79AE\u5F80\u4F86\u7D00\u9304\uFF08\u4F9D\u5C0D\u8C61\u3001\u5E74\u4EFD\u3001\u5834\u5408\u6216\u65B9\u5411\u7BE9\u9078\uFF09\u3002",
    inputSchema: {
      type: "object",
      properties: {
        q: { type: "string", description: "\u5C0D\u8C61\u59D3\u540D\u3001\u516C\u53F8\u3001\u79AE\u54C1\u540D\u6216\u5099\u8A3B\u95DC\u9375\u5B57" },
        year: { type: "string", description: "4 \u78BC\u897F\u5143\u5E74\uFF08\u4F8B\uFF1A2026\uFF09" },
        direction: { type: "string", enum: ["sent", "received"], description: "\u9001\u51FA sent \u6216\u6536\u5230 received" },
        occasion: { type: "string", description: "\u5834\u5408\uFF08\u4F8B\uFF1A\u4E2D\u79CB\u3001\u6625\u7BC0\u3001\u751F\u65E5\uFF09" },
        limit: { type: "integer", minimum: 1, maximum: 25, description: "\u7B46\u6578\u4E0A\u9650\uFF08\u9810\u8A2D 10\uFF09" }
      },
      additionalProperties: false
    }
  }
];
var UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var NcsMcpServer = class {
  constructor(client2) {
    this.client = client2;
  }
  async handleMessage(msg) {
    const isNotification = msg.id === void 0;
    if (msg.method === "notifications/initialized" || msg.method === "notifications/cancelled") {
      return null;
    }
    const id = msg.id ?? null;
    if (msg.method === "initialize") {
      const requestedVersion = typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : "2024-11-05";
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: requestedVersion,
          capabilities: { tools: {} },
          serverInfo: {
            name: "ncs-namecard-mcp",
            version: "1.0.0"
          }
        }
      };
    }
    if (msg.method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }
    if (msg.method === "tools/list") {
      return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
    }
    if (msg.method === "resources/list") {
      return { jsonrpc: "2.0", id, result: { resources: [] } };
    }
    if (msg.method === "prompts/list") {
      return { jsonrpc: "2.0", id, result: { prompts: [] } };
    }
    if (msg.method === "tools/call") {
      const toolName = typeof msg.params?.name === "string" ? msg.params.name : "";
      const args = msg.params?.arguments && typeof msg.params.arguments === "object" ? msg.params.arguments : {};
      try {
        const text = await this.executeTool(toolName, args);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text }]
          }
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: `\u67E5\u8A62\u5931\u6557\uFF1A${message}` }],
            isError: true
          }
        };
      }
    }
    if (isNotification) return null;
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${msg.method}` }
    };
  }
  async executeTool(name, args) {
    if (name === "search_contacts") {
      const data = await this.client.getJson("/assistant/search", {
        q: typeof args.q === "string" ? args.q : void 0,
        tag: typeof args.tag === "string" ? args.tag : void 0,
        starred: typeof args.starred === "boolean" ? args.starred : void 0,
        limit: typeof args.limit === "number" ? args.limit : void 0
      });
      return formatSearchContactsText(data);
    }
    if (name === "get_contact") {
      const cardId = typeof args.id === "string" ? args.id.trim() : "";
      if (!UUID_REGEX.test(cardId)) {
        throw new Error("\u8ACB\u63D0\u4F9B\u6709\u6548\u7684\u806F\u7D61\u4EBA UUID\uFF08\u8ACB\u5148\u547C\u53EB search_contacts \u53D6\u5F97 id\uFF09");
      }
      const data = await this.client.getJson(`/assistant/cards/${cardId}`);
      return formatContactDetailText(data);
    }
    if (name === "list_reminders") {
      const data = await this.client.getJson("/assistant/reminders", {
        type: typeof args.type === "string" ? args.type : void 0,
        days: typeof args.days === "number" ? args.days : void 0
      });
      return formatRemindersText(data);
    }
    if (name === "search_gifts") {
      const data = await this.client.getJson("/assistant/gifts", {
        q: typeof args.q === "string" ? args.q : void 0,
        year: typeof args.year === "string" ? args.year : void 0,
        direction: typeof args.direction === "string" ? args.direction : void 0,
        occasion: typeof args.occasion === "string" ? args.occasion : void 0,
        limit: typeof args.limit === "number" ? args.limit : void 0
      });
      return formatGiftsText(data);
    }
    throw new Error(`\u672A\u77E5\u7684\u5DE5\u5177\u540D\u7A31\uFF1A${name}`);
  }
};

// src/index.ts
var apiBaseUrl = process.env.NCS_API_BASE_URL || "https://namecard-sys-api.onrender.com/api";
var apiKey = process.env.NCS_API_KEY || "";
var client = new NcsAssistantClient({ apiBaseUrl, apiKey });
var server = new NcsMcpServer(client);
var rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity
});
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    process.stdout.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" }
      })}
`
    );
    return;
  }
  void server.handleMessage(req).then((resp) => {
    if (resp) {
      process.stdout.write(`${JSON.stringify(resp)}
`);
    }
  }).catch((err) => {
    process.stderr.write(`[ncs-namecard-mcp] unhandled error: ${String(err)}
`);
    if (req.id !== void 0) {
      process.stdout.write(
        `${JSON.stringify({
          jsonrpc: "2.0",
          id: req.id ?? null,
          error: { code: -32603, message: "Internal error" }
        })}
`
      );
    }
  });
});
process.stderr.write(`[ncs-namecard-mcp] ready (endpoint=${apiBaseUrl})
`);
