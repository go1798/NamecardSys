# NCS鑫雲人脈系統 — 唯讀 MCP Server

專為 **Muse、Claude Desktop、Cursor、Antigravity** 等支援標準 MCP（Model Context Protocol）的 AI 助理打造的零依賴唯讀查詢橋接器。

## 省 Token 特色
- **NCS 後端零 AI Token 消耗**：全程走 PostgreSQL 索引查詢。
- **僅 4 支高內聚工具**：`search_contacts`、`get_contact`、`list_reminders`、`search_gifts`（工具定義合計不到 400 Tokens）。
- **純文字極簡回傳**：自動排除 Base64 圖片、空欄位與冗餘 JSON 符號，並內建 30 秒記憶體快取。
- **嚴格唯讀隔離**：僅接受 `ncs_ro_` 個人唯讀金鑰，無法修改、刪除或越權存取他人資料。

## 建置方式
```bash
cd mcp-server
npx tsc
```

## 掛載到 Muse / Claude Desktop / Cursor（標準 MCP 設定）
先在 **NCS鑫雲人脈系統 → 設定 → 應用加鎖與隱私 → AI 助理唯讀金鑰 · MCP** 建立一組金鑰，然後貼入助理的 `mcpServers` 設定檔：

```json
{
  "mcpServers": {
    "ncs-namecard": {
      "command": "node",
      "args": [
        "/Users/mike/.gemini/antigravity/scratch/namecard-sys/mcp-server/ncs-namecard-mcp.mjs"
      ],
      "env": {
        "NCS_API_BASE_URL": "https://namecard-sys-api.onrender.com/api",
        "NCS_API_KEY": "ncs_ro_請貼上您剛建立的唯讀金鑰"
      }
    }
  }
}
```
