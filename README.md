# NamecardSys — 個人專屬雲端名片人脈管理系統

專為**跨裝置（手機拍照＋Mac/PC 桌面管理）**打造的個人雲端名片人脈管理系統，核心理念為「**零廠商綁定、極速建檔、高精度 AI 結構化辨識、自動補齊台灣商工公開情報**」。

---

## 核心特色

1. **純前端即時邊緣偵測與透視校正（路線 A）**
   - 手機端支援呼叫相機拍攝正反面雙圖關聯，桌面端支援單張／批次拖曳上傳。
   - 採用 `OpenCV.js` + `jscanify` 自動尋找最大四邊形輪廓，提供**可拖曳四頂點微調框**（支援滑鼠與觸控），並具備離線純 Canvas 單應矩陣透視拉平降級機制。
   - 依邊長自動判斷台灣標準名片 90:54 比例（橫式 `1600×960`／直式 `960×1600`），輸出高畫質 `WebP (quality: 0.9)`。
2. **Gemini Vision API 結構化視覺辨識（防幻覺）**
   - 強制套用扁平化 Structured Outputs JSON Schema，抽取姓名、英文名、職稱、部門、公司、8 碼統編、手機／市話／傳真與分機、Email、社群連結、OCR 全文與信心分數。
   - 嚴禁幻覺補全；`ai_confidence < 0.75` 自動標記 `needs_review = true`。
3. **台灣經濟部商工登記雙軌自動補齊**
   - **軌道一（精準）：** 8 碼統編直查經濟部公司／商業（行號）與所營事業 Open Data API。
   - **軌道二（模糊）：** 清洗後綴以存續中條件搜尋，並依「全銜相符 +60」、「縣市行政區相符 +30」、「名片姓名等於代表人 +20」加權排序。
   - 自動正規化公司／行號資本額、民國年轉西元年 ISO `DATE`、協會／基金會／外商自動標記 `not_applicable`，多筆同名行號存入 `candidate_companies` 供前端人工切換確認。
4. **PostgreSQL 交易安全與 `pg_trgm` 毫秒檢索**
   - 五表分離設計（`companies`、`cards`、`card_notes`、`tags`、`card_tags`），寫入名片與商工主檔全程包於 `BEGIN ... COMMIT / ROLLBACK` 交易。
   - 啟用 `pgcrypto` 與 `pg_trgm` GIN 索引及 `jsonb_path_ops` 索引，支援入庫前去重偵測、引薦人自關聯與互動時間軸。
5. **資料互通與離線範例試用模式**
   - 支援 RFC 2426 **vCard 3.0 (`.vcf`)** 單筆／批次匯出（相容 iPhone / Android / macOS 通訊錄）與 **ExcelJS 多工作表備份 (`.xlsx`)**。
   - 後端未啟動時前端自動降級為「**範例試用模式**」，零設定即可完整體驗介面與透視裁切。

---

## 專案結構

```text
namecard-sys/
├── database/
│   ├── schema.sql               # PostgreSQL 五表 DDL、Trigger 與 pg_trgm/JSONB 索引
│   └── seed.sql                 # 台灣範例名片與商工種子資料
├── backend/                     # Node.js + TypeScript + Express + Zod + Multer + ExcelJS
│   └── src/
│       ├── config/env.ts
│       ├── db/{pool,migrate}.ts
│       ├── schemas/validation.ts
│       ├── services/{geminiVision,moeaGcis,storage,card,vcard,excel}.service.ts
│       ├── routes/{health,scan,cards,tags,export}.routes.ts
│       └── __tests__/services.test.ts
├── frontend/                    # React + TypeScript + Vite + Tailwind + OpenCV.js / jscanify
│   └── src/
│       ├── components/{TopBar,CardList,CardDetail,MoeaCompanyCard,NotesTimeline,PerspectiveCropper,ScanModal,ImageLightbox}.tsx
│       ├── utils/{opencvScanner,vcardClient,format}.ts
│       ├── services/api.ts
│       └── data/mockData.ts
└── docker-compose.yml           # PostgreSQL 16 + Backend + Frontend 一鍵部署
```

---

## 快速啟動

### 方式一：Docker Compose 一鍵部署（推薦）
```bash
cp .env.example .env
# 於 .env 填入您的 GEMINI_API_KEY
docker compose up -d --build
```
啟動後開啟 `http://localhost:5173`。

### 方式二：本機開發啟動
```bash
# 1. 安裝前後端相依套件
npm run install:all

# 2. 準備環境變數（若僅先體驗前端試用模式，可略過 PostgreSQL）
cp .env.example .env

# 3. 執行資料庫遷移（需本機或雲端 PostgreSQL）
npm run db:migrate

# 4. 啟動後端 (port 3001) 與前端 (port 5173)
npm run dev:backend
npm run dev:frontend
```

### 測試與型別檢查
```bash
npm run typecheck
npm run test
npm run build
```
