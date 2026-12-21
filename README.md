# NCS鑫雲人脈系統（NamecardSys）

專為**跨裝置（手機即時拍照＋Mac/PC 桌面管理）**打造的雲端人脈與商工情報管理系統，核心目標為「**零廠商綁定、極速建檔、AI／本機雙引擎辨識、一人多卡整合、自動補齊台灣商工公開情報**」。

---

## 核心功能模組

### 1. 極速採集與前端影像校正
- **即時自動抓邊相機**：支援手機全螢幕即時偵測名片四邊形輪廓、自動穩定快門與正反面雙圖關聯，桌面端支援單張／多張批次拖曳上傳。
- **透視拉平與自動轉正**：採用 `OpenCV.js` + `jscanify`（含純 Canvas 單應矩陣降級）提供可拖曳四頂點微調，並依 AI 判讀朝向自動旋轉正向。
- **高清晰精實壓縮**：自動相容 iOS Safari / Android / 桌面端編碼（WebP / JPEG 精實壓縮），兼顧清晰閱讀與極小雲端儲存容量，支援左右滑動切換正反面與全螢幕燈箱檢視。

### 2. AI 結構化辨識＋本機免額度雙引擎
- **兩階段極速辨識**：呼叫 Google Gemini Vision API（強制 Structured Outputs JSON Schema，嚴禁幻覺補全）秒回聯絡人欄位，台灣商工登記情報改於背景靜默補齊，縮短等待時間；內建 503 自動重試、多模型逃生梯與冷卻熔斷機制。
- **本機免額度 OCR 備援**：內建瀏覽器端 `Tesseract.js` 本機名片辨識，零 AI Token 消耗即可自動解析並回填欄位，並免費串接經濟部商工登記自動補齊。
- **6 種社群聯絡整合**：支援 LINE、WeChat、WhatsApp、LinkedIn、Facebook、Instagram 單欄圖示化選擇編輯與一鍵複製／開啟。

### 3. 一人多張名片（多身份名片組）
- **掃描即時偵測合併**：建檔核對時自動比對同姓名、同電話或同 Email，一鍵選擇「併入成為新身份名片」、「更新主名片並封存舊名片為歷史身份」或「建立為獨立新聯絡人」。
- **名片夾事後多選合併**：管理模式勾選 2 張以上名片即可合併為同一人，於單一資料庫交易中完整集中所有名片圖檔、商工資料、收送禮、互動紀錄與標籤。
- **多身份切換與拆卡防呆**：詳情頁切換主／副身份時，同步聯動切換該公司的正反面圖檔與台灣商工登記情報，並隨時支援「設為主身份」、「拆回獨立聯絡人」與「移除附屬名片」。

### 4. 台灣經濟部商工登記雙軌自動補齊
- **軌道一（8 碼統編精準查詢）**：平行查詢經濟部公司登記與商業（行號）登記 API，自動抓取資本額、代表人、核准設立日與營業項目（摺疊式呈現）。
- **軌道二（無統編加權模糊比對）**：清洗公司後綴後搜尋存續中公司／商號，依「全銜相符 +60」、「縣市行政區相符 +30」、「名片姓名等於代表人 +20」加權排序；多筆同名行號存入 `candidate_companies` 供人工切換。
- **雙層快取與防重複請求**：內建 L1 進程內 10 分鐘 LRU 快取、L2 資料庫 `companies` 30 天快取與 Single-Flight 併發去重；協會／基金會／外商自動標記 `not_applicable`。

### 5. 首頁個人數位名片與人財網
- **我的多重數位名片**：支援建立多組身份數位名片、左右滑動切換並同步首頁稱謂、自訂純色／背景圖、紙本正反面保留、公開分享連結（`#/p/:slug`）與 QR Code / `.vcf` 一鍵交換。
- **人財網**：整合「商工登記快查」、「禮尚往來（送出／收到統計、搜尋、金額預設隱藏切換、可編輯紀錄、自訂場合與禮品照片 AI 估價查價）」及「好友生日雷達（當日與前後 7 日壽星提醒、`.ics` 行事曆匯出）」。
- **互動紀錄與數據看板**：可摺疊式互動跟進紀錄（區分手機／電腦捲動體驗）、語音口述 AI 摘要、引薦人關聯與右上角人脈數據看板。

### 6. 多用戶架構與企業級資安防護
- **多元驗證解鎖**：支援多用戶 Email／密碼登入（非阻塞 `scrypt` + HMAC-SHA256 Token）與 Apple Face ID / Touch ID（WebAuthn ECDSA 簽章驗證），含連續登入失敗自動鎖定防護。
- **權限控管與防外洩**：管理員可管理邀請碼、月度 AI 掃描配額、成員批次匯出開關、全站防複製保護、個人動態斜紋浮水印與高敏操作稽核日誌（`audit_logs`）；所有下載匯出皆改走 60 秒一次性憑證（`?ticket=`）。
- **台灣法規條款**：內建符合台灣個資法規範之隱私權條款與服務條款。

### 7. 資料互通、極速架構與離線降級
- **全串流無上限匯出與批次還原**：支援 RFC 2426 **vCard 3.0 (`.vcf`)**、**Google / Outlook / CRM CSV**、**ExcelJS 多工作表 (`.xlsx`)** 與 **完整帳號 JSON 備份**，採用 PostgreSQL Keyset 分頁全串流輸出避免記憶體尖峰；`.vcf` 匯入與 JSON 還原採用單交易 `UNNEST` 批次寫入。
- **秒開快取與離線試用**：單一 `/api/auth/bootstrap` 合併啟動請求＋瀏覽器端原生 IndexedDB 完整快照（含完整名片與禮品照片），搭配 0ms 品牌開屏動畫；無後端連線時自動切換為「範例試用模式」。

---

## 技術棧

| 層級 | 採用技術 |
| :--- | :--- |
| **前端（Web / PWA）** | React 19、TypeScript、Vite 6、Tailwind CSS 4、OpenCV.js / `jscanify`、`Tesseract.js`、IndexedDB |
| **後端（REST API）** | Node.js、TypeScript、Express 4、Zod、Multer、ExcelJS（Streaming WorkbookWriter）、Helmet |
| **AI 辨識引擎** | Google Gemini API（`@google/genai`，Structured Outputs、多模型自動備援） |
| **資料庫與儲存** | PostgreSQL（Neon，啟用 `pgcrypto`、`pg_trgm`、複合與表達式索引）、Cloudflare R2 / S3 / Local / Base64 抽象儲存層 |
| **雲端部署架構** | GitHub Pages（前端靜態 PWA）＋ Render（後端 API）＋ Neon（Serverless PostgreSQL） |

---

## 專案結構

```text
namecard-sys/
├── database/
│   ├── schema.sql                       # PostgreSQL 完整 DDL（users/companies/cards/card_identities/notes/gifts/tags/profiles/webauthn/audit_logs）、Trigger 與效能索引
│   └── seed.sql                         # 台灣範例名片與商工種子資料
├── backend/                             # Node.js + TypeScript + Express REST API
│   └── src/
│       ├── config/env.ts                # 環境變數與連線池調優參數驗證
│       ├── db/
│       │   ├── pool.ts                  # PostgreSQL 連線池（KeepAlive、逾時保護與安全交易封裝）
│       │   └── migrate.ts               # SHA-256 指紋冪等自動遷移
│       ├── middleware/                  # auth、security（速率限制／鎖定／一次性憑證）、upload、errorHandler
│       ├── schemas/validation.ts        # 全端點 Zod 請求驗證 Schema
│       ├── services/                    # card、gift、profile、user、webauthn、audit、moeaGcis、geminiVision、geminiRetry、giftVision、voice、storage、vcard、vcfImport、excel、syncExport
│       ├── routes/                      # health、auth、scan、cards、tags、gifts、profiles、voice、export
│       └── __tests__/                   # 34 項後端單元測試（涵蓋 AI 正規化、商工評分、合併、串流匯出、資安與快取）
├── frontend/                            # React + TypeScript + Vite PWA
│   └── src/
│       ├── components/                  # 首頁數位名片、名片夾、詳情多身份切換、商工情報卡、人財網、設定、即時抓邊相機、四頂點校正、數據看板、法律條款等元件
│       ├── hooks/                       # useTheme（深淺色主題）、usePreferences（排序／語言／鎖定偏好）
│       ├── services/api.ts              # 統一 API 客戶端與憑證管理
│       ├── utils/                       # opencvScanner、localCardOcr、imageCompress、bootstrapCache（IndexedDB）、vcardClient、webauthn、birthday、giftOccasions、qrCode、format
│       └── data/mockData.ts             # 離線範例試用資料
├── render.yaml                          # Render 雲端後端部署藍圖
└── docker-compose.yml                   # 容器化編排設定
```

---

## 系統架構與效能設計亮點

- **資料庫查詢與索引優化**：針對列表排序、多身份關聯、年度收送禮區間、不區分大小寫 Email 與同人去重建立複合與表達式索引；高頻互動／收送禮寫刪採單輪原子 CTE 驗權；匯出路徑採顯式欄位投影，不自 TOAST 搬運 Base64 圖片。
- **連線與部署穩定性**：連線池啟用 TCP KeepAlive 與 `statement_timeout`；啟動自動遷移以 `schema_sha256` 指紋比對，未異動時跳過 DDL 避免啟動搶鎖；路由層分流 JSON Body 上限防止記憶體尖峰。
- **跨裝置互動設計**：手機端採底部毛玻璃懸浮導覽列（中央強化拍照按鈕），平板／電腦端自動切換頂部常駐橫向導覽列與左右雙欄檢視。

---

© 鑫動力整合行銷 版權所有（NCS鑫雲人脈系統）
