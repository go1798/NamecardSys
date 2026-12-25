-- =============================================================================
-- NamecardSys — PostgreSQL 資料庫架構（五表分離設計）
-- 啟用擴充套件：pgcrypto（UUID）、pg_trgm（Trigram 模糊檢索）
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- =============================================================================
-- 共用 Trigger 函式：自動更新 updated_at 時間戳記
-- =============================================================================
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- 0. users & app_settings（多用戶帳號、邀請碼與個人 Webhook 設定）
-- =============================================================================
CREATE TABLE IF NOT EXISTS users (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email               VARCHAR(255) NOT NULL UNIQUE,
  password_hash       TEXT NOT NULL,
  display_name        VARCHAR(120) NOT NULL,
  role                VARCHAR(16) NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  monthly_scan_quota  INTEGER NOT NULL DEFAULT 100 CHECK (monthly_scan_quota >= 0),
  ai_scan_count       INTEGER NOT NULL DEFAULT 0,
  ai_scan_month       VARCHAR(7) NOT NULL DEFAULT TO_CHAR(NOW(), 'YYYY-MM'),
  webhook_url         TEXT,
  token_version       INTEGER NOT NULL DEFAULT 1,
  last_login_at       TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 既有資料庫無痛升級欄位（防盜帳 Token 版本號）
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS app_settings (
  key         VARCHAR(64) PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 1. companies（台灣經濟部商工登記主檔 — 全站共享快取）
-- =============================================================================
CREATE TABLE IF NOT EXISTS companies (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_id              VARCHAR(8) UNIQUE,
  official_name       VARCHAR(255) NOT NULL,
  entity_type         VARCHAR(32) NOT NULL DEFAULT 'company'
                        CHECK (entity_type IN ('company', 'business', 'organization', 'foreign', 'unknown')),
  registration_status VARCHAR(64),
  representative      VARCHAR(120),
  authorized_capital  BIGINT,
  paid_in_capital     BIGINT,
  established_date    DATE,
  registered_address  TEXT,
  business_items      JSONB NOT NULL DEFAULT '[]'::jsonb,
  match_status        VARCHAR(32) NOT NULL DEFAULT 'unmatched'
                        CHECK (match_status IN ('exact', 'fuzzy_matched', 'ambiguous', 'not_found', 'not_applicable', 'unmatched')),
  raw_gov_data        JSONB,
  last_synced_at      TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_companies_updated_at ON companies;
CREATE TRIGGER trg_companies_updated_at
  BEFORE UPDATE ON companies
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- =============================================================================
-- 2. cards（名片主檔）
-- =============================================================================
CREATE TABLE IF NOT EXISTS cards (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
  referrer_id         UUID REFERENCES cards(id) ON DELETE SET NULL,
  full_name           VARCHAR(120),
  english_name        VARCHAR(120),
  titles              JSONB NOT NULL DEFAULT '[]'::jsonb,
  department          VARCHAR(160),
  company_name        VARCHAR(255),
  company_tax_id      VARCHAR(8),
  phones              JSONB NOT NULL DEFAULT '[]'::jsonb,
  emails              JSONB NOT NULL DEFAULT '[]'::jsonb,
  social_links        JSONB NOT NULL DEFAULT '{}'::jsonb,
  website             VARCHAR(512),
  address             TEXT,
  front_image_url     TEXT,
  back_image_url      TEXT,
  crop_corners        JSONB,
  met_at              VARCHAR(255),
  industry_category   VARCHAR(120),
  candidate_companies JSONB NOT NULL DEFAULT '[]'::jsonb,
  raw_ocr_text        TEXT,
  ai_confidence       NUMERIC(3,2) CHECK (ai_confidence IS NULL OR (ai_confidence >= 0 AND ai_confidence <= 1)),
  is_starred          BOOLEAN NOT NULL DEFAULT FALSE,
  needs_review        BOOLEAN NOT NULL DEFAULT FALSE,
  birthday            DATE,
  birthday_year_known BOOLEAN NOT NULL DEFAULT TRUE,
  personal_preferences TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_cards_tax_id_digits CHECK (company_tax_id IS NULL OR company_tax_id ~ '^[0-9]{8}$'),
  CONSTRAINT chk_cards_no_self_referrer CHECK (referrer_id IS NULL OR referrer_id <> id)
);

-- 既有資料庫無痛升級欄位（冪等）
ALTER TABLE cards ADD COLUMN IF NOT EXISTS birthday DATE;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS birthday_year_known BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS personal_preferences TEXT;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS synced_to_phone_at TIMESTAMPTZ;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS nickname VARCHAR(120);
ALTER TABLE cards ADD COLUMN IF NOT EXISTS memo TEXT;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS extra_addresses JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS company_sort_name VARCHAR(160);
CREATE INDEX IF NOT EXISTS idx_cards_user_id ON cards(user_id);
CREATE INDEX IF NOT EXISTS idx_cards_user_starred_updated ON cards(user_id, is_starred DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_cards_user_lower_full_name ON cards(user_id, LOWER(TRIM(full_name))) WHERE full_name IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cards_nickname_trgm ON cards USING GIN (nickname gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_cards_memo_trgm ON cards USING GIN (memo gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_cards_company_tax_id_trgm ON cards USING GIN (company_tax_id gin_trgm_ops);

DROP TRIGGER IF EXISTS trg_cards_updated_at ON cards;
CREATE TRIGGER trg_cards_updated_at
  BEFORE UPDATE ON cards
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- =============================================================================
-- 3. card_notes（互動跟進紀錄時間軸）
-- =============================================================================
CREATE TABLE IF NOT EXISTS card_notes (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id             UUID NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  note_type           VARCHAR(32) NOT NULL DEFAULT 'general'
                        CHECK (note_type IN ('meeting', 'call', 'negotiation', 'followup', 'general')),
  content             TEXT NOT NULL,
  event_date          DATE NOT NULL DEFAULT CURRENT_DATE,
  next_followup_date  DATE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_card_notes_updated_at ON card_notes;
CREATE TRIGGER trg_card_notes_updated_at
  BEFORE UPDATE ON card_notes
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- =============================================================================
-- 4. tags & card_tags（多對多標籤系統）
-- =============================================================================
CREATE TABLE IF NOT EXISTS tags (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(64) NOT NULL,
  color       VARCHAR(16) NOT NULL DEFAULT '#3B82F6',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE tags ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
-- 移除舊版全站 UNIQUE(name)，改為每用戶內獨立唯一
ALTER TABLE tags DROP CONSTRAINT IF EXISTS tags_name_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_tags_user_name_uniq ON tags(COALESCE(user_id, '00000000-0000-0000-0000-000000000000'::uuid), name);
CREATE INDEX IF NOT EXISTS idx_tags_user_id ON tags(user_id);

DROP TRIGGER IF EXISTS trg_tags_updated_at ON tags;
CREATE TRIGGER trg_tags_updated_at
  BEFORE UPDATE ON tags
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS card_tags (
  card_id     UUID NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  tag_id      UUID NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (card_id, tag_id)
);

-- =============================================================================
-- 5. card_gifts（收送禮往來紀錄，支援禮品照片縮圖）
-- =============================================================================
CREATE TABLE IF NOT EXISTS card_gifts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id         UUID NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  direction       VARCHAR(16) NOT NULL CHECK (direction IN ('sent', 'received')),
  occasion        VARCHAR(64) NOT NULL DEFAULT '其他',
  gift_name       VARCHAR(255) NOT NULL,
  quantity        INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  estimated_value INTEGER CHECK (estimated_value IS NULL OR estimated_value >= 0),
  gift_date       DATE NOT NULL DEFAULT CURRENT_DATE,
  photo_url       TEXT,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_card_gifts_updated_at ON card_gifts;
CREATE TRIGGER trg_card_gifts_updated_at
  BEFORE UPDATE ON card_gifts
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_card_gifts_card_id ON card_gifts(card_id);
CREATE INDEX IF NOT EXISTS idx_card_gifts_card_date_desc ON card_gifts(card_id, gift_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_card_gifts_date ON card_gifts(gift_date DESC, created_at DESC);

-- =============================================================================
-- 6. my_profiles（我的多重身份數位名片）
-- =============================================================================
CREATE TABLE IF NOT EXISTS my_profiles (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            VARCHAR(80) NOT NULL UNIQUE,
  identity_label  VARCHAR(80) NOT NULL DEFAULT '主要身份',
  theme_preset    VARCHAR(32) NOT NULL DEFAULT 'violet',
  avatar_url      TEXT,
  card_front_image_url TEXT,
  card_back_image_url  TEXT,
  full_name       VARCHAR(120) NOT NULL,
  english_name    VARCHAR(120),
  title           VARCHAR(160),
  company_name    VARCHAR(255),
  company_tax_id  VARCHAR(8),
  phones          JSONB NOT NULL DEFAULT '[]'::jsonb,
  emails          JSONB NOT NULL DEFAULT '[]'::jsonb,
  website         VARCHAR(512),
  address         TEXT,
  social_links    JSONB NOT NULL DEFAULT '{}'::jsonb,
  bio             TEXT,
  is_default      BOOLEAN NOT NULL DEFAULT FALSE,
  is_public       BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_my_profiles_updated_at ON my_profiles;
CREATE TRIGGER trg_my_profiles_updated_at
  BEFORE UPDATE ON my_profiles
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_my_profiles_slug ON my_profiles(slug);

-- 既有資料庫無痛升級個人紙本名片與多用戶欄位（冪等）
ALTER TABLE my_profiles ADD COLUMN IF NOT EXISTS card_front_image_url TEXT;
ALTER TABLE my_profiles ADD COLUMN IF NOT EXISTS card_back_image_url TEXT;
ALTER TABLE my_profiles ADD COLUMN IF NOT EXISTS custom_bg_color VARCHAR(16);
ALTER TABLE my_profiles ADD COLUMN IF NOT EXISTS custom_bg_image_url TEXT;
ALTER TABLE my_profiles ADD COLUMN IF NOT EXISTS company_logo_url TEXT;
ALTER TABLE my_profiles ADD COLUMN IF NOT EXISTS show_avatar BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE my_profiles ADD COLUMN IF NOT EXISTS show_company_logo BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE my_profiles ADD COLUMN IF NOT EXISTS extra_links JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE my_profiles ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_my_profiles_user_id ON my_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_my_profiles_user_order ON my_profiles(user_id, is_default DESC, sort_order ASC, created_at ASC);

-- =============================================================================
-- 7. webauthn_credentials（Apple Face ID / Touch ID 生物辨識憑證，依用戶隔離）
-- =============================================================================
CREATE TABLE IF NOT EXISTS webauthn_credentials (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID REFERENCES users(id) ON DELETE CASCADE,
  credential_id   TEXT NOT NULL UNIQUE,
  public_key_spki TEXT NOT NULL,
  algorithm       INTEGER NOT NULL DEFAULT -7,
  rp_id           VARCHAR(255) NOT NULL,
  device_label    VARCHAR(120) NOT NULL DEFAULT 'Apple 裝置',
  sign_count      INTEGER NOT NULL DEFAULT 0,
  last_used_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE webauthn_credentials ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_webauthn_rp_id ON webauthn_credentials(rp_id);
CREATE INDEX IF NOT EXISTS idx_webauthn_user_id ON webauthn_credentials(user_id);
CREATE INDEX IF NOT EXISTS idx_webauthn_rp_user ON webauthn_credentials(rp_id, user_id);
CREATE INDEX IF NOT EXISTS idx_users_lower_email ON users(LOWER(email));

-- =============================================================================
-- 8. 企業級資安擴充：成員匯出權限控管與稽核日誌（冪等）
-- =============================================================================
ALTER TABLE users ADD COLUMN IF NOT EXISTS allow_batch_export BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS audit_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  user_email  VARCHAR(255),
  action      VARCHAR(64) NOT NULL,
  detail      JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address  VARCHAR(64),
  user_agent  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id);

-- =============================================================================
-- 9. card_identities（一人多張名片：附屬身份名片匣，歸屬於主聯絡人 cards.id）
-- =============================================================================
CREATE TABLE IF NOT EXISTS card_identities (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id             UUID NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  company_id          UUID REFERENCES companies(id) ON DELETE SET NULL,
  company_name        VARCHAR(255),
  company_tax_id      VARCHAR(8),
  titles              JSONB NOT NULL DEFAULT '[]'::jsonb,
  department          VARCHAR(160),
  phones              JSONB NOT NULL DEFAULT '[]'::jsonb,
  emails              JSONB NOT NULL DEFAULT '[]'::jsonb,
  website             VARCHAR(512),
  address             TEXT,
  front_image_url     TEXT,
  back_image_url      TEXT,
  industry_category   VARCHAR(120),
  candidate_companies JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_historical       BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order          INTEGER NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_card_identities_tax_id CHECK (company_tax_id IS NULL OR company_tax_id ~ '^[0-9]{8}$')
);

DROP TRIGGER IF EXISTS trg_card_identities_updated_at ON card_identities;
CREATE TRIGGER trg_card_identities_updated_at
  BEFORE UPDATE ON card_identities
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_card_identities_card_id ON card_identities(card_id);
CREATE INDEX IF NOT EXISTS idx_card_identities_card_order ON card_identities(card_id, is_historical ASC, sort_order ASC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_card_identities_company_id ON card_identities(company_id);
CREATE INDEX IF NOT EXISTS idx_card_identities_company_name_trgm ON card_identities USING GIN (company_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_card_identities_tax_id_trgm ON card_identities USING GIN (company_tax_id gin_trgm_ops);

-- =============================================================================
-- 4.7 個人唯讀 AI 助理金鑰表（供 MCP Server / Muse 外部助理安全查詢，嚴格用戶隔離）
-- =============================================================================
CREATE TABLE IF NOT EXISTS api_keys (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name                 VARCHAR(80) NOT NULL,
  key_prefix           VARCHAR(24) NOT NULL,
  key_hash             VARCHAR(128) UNIQUE NOT NULL,
  scope                VARCHAR(32) NOT NULL DEFAULT 'readonly',
  include_gift_amounts BOOLEAN NOT NULL DEFAULT FALSE,
  last_used_at         TIMESTAMPTZ,
  revoked_at           TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_api_keys_scope CHECK (scope IN ('readonly'))
);

DROP TRIGGER IF EXISTS trg_api_keys_updated_at ON api_keys;
CREATE TRIGGER trg_api_keys_updated_at
  BEFORE UPDATE ON api_keys
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_api_keys_user_id ON api_keys(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_keys_hash_active ON api_keys(key_hash) WHERE revoked_at IS NULL;

-- =============================================================================
-- 4.8 PWA Web Push 推播訂閱表（支援 iPhone 主畫面 / Android / 桌面鎖屏推播）
-- =============================================================================
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint         TEXT UNIQUE NOT NULL,
  p256dh           TEXT NOT NULL,
  auth_secret      TEXT NOT NULL,
  user_agent       TEXT,
  notify_birthdays BOOLEAN NOT NULL DEFAULT TRUE,
  notify_followups BOOLEAN NOT NULL DEFAULT TRUE,
  notify_silent    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS notify_birthdays BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS notify_followups BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS notify_silent BOOLEAN NOT NULL DEFAULT FALSE;

DROP TRIGGER IF EXISTS trg_push_subscriptions_updated_at ON push_subscriptions;
CREATE TRIGGER trg_push_subscriptions_updated_at
  BEFORE UPDATE ON push_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id ON push_subscriptions(user_id);

-- =============================================================================
-- 5. 效能索引（外鍵、JSONB jsonb_path_ops、pg_trgm 模糊搜尋 GIN 索引）
-- =============================================================================

-- 外鍵與常用篩選索引
CREATE INDEX IF NOT EXISTS idx_cards_company_id ON cards(company_id);
CREATE INDEX IF NOT EXISTS idx_cards_referrer_id ON cards(referrer_id);
CREATE INDEX IF NOT EXISTS idx_cards_company_tax_id ON cards(company_tax_id);
CREATE INDEX IF NOT EXISTS idx_cards_is_starred ON cards(is_starred) WHERE is_starred = TRUE;
CREATE INDEX IF NOT EXISTS idx_cards_needs_review ON cards(needs_review) WHERE needs_review = TRUE;
CREATE INDEX IF NOT EXISTS idx_cards_created_at_desc ON cards(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_card_notes_card_id ON card_notes(card_id);
CREATE INDEX IF NOT EXISTS idx_card_notes_card_event_desc ON card_notes(card_id, event_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_card_notes_event_date ON card_notes(event_date DESC);
CREATE INDEX IF NOT EXISTS idx_card_notes_next_followup ON card_notes(next_followup_date) WHERE next_followup_date IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_card_tags_tag_id ON card_tags(tag_id);
CREATE INDEX IF NOT EXISTS idx_companies_tax_id ON companies(tax_id);
CREATE INDEX IF NOT EXISTS idx_companies_tax_id_trgm ON companies USING GIN (tax_id gin_trgm_ops);

-- JSONB 結構化查詢索引（jsonb_path_ops）
CREATE INDEX IF NOT EXISTS idx_cards_phones_gin ON cards USING GIN (phones jsonb_path_ops);
CREATE INDEX IF NOT EXISTS idx_cards_emails_gin ON cards USING GIN (emails jsonb_path_ops);
CREATE INDEX IF NOT EXISTS idx_cards_titles_gin ON cards USING GIN (titles jsonb_path_ops);

-- pg_trgm 毫秒級多維度模糊搜尋 GIN 索引
CREATE INDEX IF NOT EXISTS idx_cards_full_name_trgm ON cards USING GIN (full_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_cards_english_name_trgm ON cards USING GIN (english_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_cards_company_name_trgm ON cards USING GIN (company_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_cards_met_at_trgm ON cards USING GIN (met_at gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_cards_raw_ocr_text_trgm ON cards USING GIN (raw_ocr_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_companies_official_name_trgm ON companies USING GIN (official_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_companies_representative_trgm ON companies USING GIN (representative gin_trgm_ops);
