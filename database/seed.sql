-- =============================================================================
-- NamecardSys — 台灣商工與人脈範例種子資料
-- =============================================================================

INSERT INTO tags (id, name, color) VALUES
  ('11111111-1111-4111-8111-111111111101', '重要客戶', '#E11D48'),
  ('11111111-1111-4111-8111-111111111102', '技術夥伴', '#2563EB'),
  ('11111111-1111-4111-8111-111111111103', '投資人', '#D97706'),
  ('11111111-1111-4111-8111-111111111104', '供應商', '#059669'),
  ('11111111-1111-4111-8111-111111111105', '商會人脈', '#7C3AED')
ON CONFLICT (name) DO NOTHING;

INSERT INTO companies (
  id, tax_id, official_name, entity_type, registration_status,
  representative, authorized_capital, paid_in_capital, established_date,
  registered_address, business_items, match_status, last_synced_at
) VALUES
(
  '22222222-2222-4222-8222-222222222201',
  '24536806',
  '雲端智匯科技股份有限公司',
  'company',
  '核准設立',
  '林志明',
  150000000,
  85000000,
  '2016-05-18',
  '臺北市信義區松仁路100號18樓',
  '["I301010 資訊軟體服務業", "I301020 資料處理服務業", "I301030 電子資訊供應服務業"]'::jsonb,
  'exact',
  NOW()
),
(
  '22222222-2222-4222-8222-222222222202',
  '53928417',
  '晨星精密工業股份有限公司',
  'company',
  '核准設立',
  '陳國華',
  300000000,
  220000000,
  '2011-09-02',
  '臺中市西屯區工業區三十八路28號',
  '["CB01010 機械設備製造業", "CC01080 電子零組件製造業", "F401010 國際貿易業"]'::jsonb,
  'fuzzy_matched',
  NOW()
),
(
  '22222222-2222-4222-8222-222222222203',
  '82914035',
  '嶼光設計工作室',
  'business',
  '核准設立',
  '張雅婷',
  500000,
  500000,
  '2022-03-10',
  '臺北市大安區永康街75巷12號2樓',
  '["I501010 產品設計業", "I503010 景觀、室內設計業"]'::jsonb,
  'ambiguous',
  NOW()
)
ON CONFLICT (tax_id) DO NOTHING;

INSERT INTO cards (
  id, company_id, full_name, english_name, titles, department,
  company_name, company_tax_id, phones, emails, social_links,
  website, address, met_at, industry_category, raw_ocr_text,
  ai_confidence, is_starred, needs_review
) VALUES
(
  '33333333-3333-4333-8333-333333333301',
  '22222222-2222-4222-8222-222222222201',
  '林志明',
  'Jason Lin',
  '["共同創辦人", "技術長 CTO"]'::jsonb,
  '研發中心',
  '雲端智匯科技股份有限公司',
  '24536806',
  '[{"type":"mobile","number":"0912-345-678","ext":null},{"type":"office","number":"02-2720-8899","ext":"201"}]'::jsonb,
  '["jason.lin@cloudwisdom.tw"]'::jsonb,
  '{"line":"jasonlin_tw","linkedin":"https://linkedin.com/in/jasonlin-tw","wechat":null}'::jsonb,
  'https://www.cloudwisdom.tw',
  '臺北市信義區松仁路100號18樓',
  '2026 COMPUTEX 南港展覽館 AI 論壇',
  '軟體與雲端服務',
  '雲端智匯科技股份有限公司 林志明 Jason Lin 共同創辦人 / 技術長 CTO 統編 24536806 0912-345-678',
  0.96,
  TRUE,
  FALSE
),
(
  '33333333-3333-4333-8333-333333333302',
  '22222222-2222-4222-8222-222222222202',
  '王淑芬',
  'Sophia Wang',
  '["業務副總經理"]'::jsonb,
  '全球業務處',
  '晨星精密工業股份有限公司',
  '53928417',
  '[{"type":"mobile","number":"0933-882-190","ext":null},{"type":"office","number":"04-2359-1122","ext":"508"}]'::jsonb,
  '["sophia.wang@morningstar-ind.com.tw"]'::jsonb,
  '{"line":"sophia_msind","linkedin":null,"wechat":"sophia_tw_ind"}'::jsonb,
  'https://www.morningstar-ind.com.tw',
  '臺中市西屯區工業區三十八路28號',
  '台中精密機械產業交流餐會',
  '精密製造業',
  '晨星精密工業股份有限公司 王淑芬 Sophia Wang 業務副總經理 04-2359-1122 #508',
  0.91,
  TRUE,
  FALSE
),
(
  '33333333-3333-4333-8333-333333333303',
  '22222222-2222-4222-8222-222222222203',
  '張雅婷',
  'Yating Chang',
  '["品牌設計總監"]'::jsonb,
  NULL,
  '嶼光設計工作室',
  NULL,
  '[{"type":"mobile","number":"0988-512-304","ext":null}]'::jsonb,
  '["hello@islandlight.design"]'::jsonb,
  '{"line":"islandlight.design","linkedin":null,"wechat":null}'::jsonb,
  'https://islandlight.design',
  '臺北市大安區永康街75巷12號2樓',
  '台北設計週開幕茶會',
  '品牌與產品設計',
  '嶼光設計工作室 張雅婷 品牌設計總監 0988-512-304 hello@islandlight.design',
  0.72,
  FALSE,
  TRUE
)
ON CONFLICT (id) DO NOTHING;

UPDATE cards
SET referrer_id = '33333333-3333-4333-8333-333333333301'
WHERE id = '33333333-3333-4333-8333-333333333302';

INSERT INTO card_tags (card_id, tag_id) VALUES
  ('33333333-3333-4333-8333-333333333301', '11111111-1111-4111-8111-111111111102'),
  ('33333333-3333-4333-8333-333333333301', '11111111-1111-4111-8111-111111111105'),
  ('33333333-3333-4333-8333-333333333302', '11111111-1111-4111-8111-111111111101'),
  ('33333333-3333-4333-8333-333333333303', '11111111-1111-4111-8111-111111111104')
ON CONFLICT DO NOTHING;

INSERT INTO card_notes (id, card_id, note_type, content, event_date, next_followup_date) VALUES
  ('44444444-4444-4444-8444-444444444401', '33333333-3333-4333-8333-333333333301', 'meeting', '於 COMPUTEX 攤位交流企業 AI Agent 導入架構，對方對私有雲部署有高度興趣。', '2026-06-04', '2026-06-18'),
  ('44444444-4444-4444-8444-444444444402', '33333333-3333-4333-8333-333333333302', 'negotiation', '討論 Q3 智慧工廠視覺檢測專案報價與試產時程，預計下週寄送 NDA。', '2026-07-12', '2026-07-20')
ON CONFLICT (id) DO NOTHING;
