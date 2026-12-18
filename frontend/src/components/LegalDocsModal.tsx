import { FileText, ShieldCheck, X } from 'lucide-react';

export type LegalDocType = 'privacy' | 'terms';

interface LegalDocsModalProps {
  docType: LegalDocType | null;
  onSwitchDoc: (next: LegalDocType) => void;
  onClose: () => void;
}

export function LegalDocsModal({ docType, onSwitchDoc, onClose }: LegalDocsModalProps) {
  if (!docType) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl dark:border-white/10 dark:bg-[#18181b]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 頂部切換列 */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/10">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSwitchDoc('privacy')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                docType === 'privacy'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-zinc-300'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              隱私權條款
            </button>
            <button
              type="button"
              onClick={() => onSwitchDoc('terms')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                docType === 'terms'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-zinc-300'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              服務條款
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="關閉條款視窗"
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 條文內容區 */}
        <div className="flex-1 overflow-y-auto px-5 py-5 text-xs leading-relaxed text-slate-700 space-y-4 dark:text-zinc-300">
          {docType === 'privacy' ? (
            <>
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  NCS鑫雲人脈系統 隱私權保護政策
                </h2>
                <p className="mt-1 text-[11px] text-slate-400">
                  最後修訂日期：2026 年 12 月 ｜ 營運主體：鑫動力整合行銷有限公司
                </p>
              </div>

              <p>
                歡迎您使用由<strong>鑫動力整合行銷有限公司</strong>（以下稱「本公司」）所建置與維運之「<strong>NCS鑫雲人脈系統</strong>」（以下稱「本系統」）。本公司高度重視您的個人資料安全，並恪遵中華民國《個人資料保護法》（以下稱「個資法」）及相關法令規範，謹依個資法第 8 條規定告知下列事項：
              </p>

              <section className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  一、個人資料蒐集之目的與類別
                </h3>
                <p>
                  本公司於提供會員認證、雲端名片管理、商務人脈建檔、禮尚往來紀錄、公開數位名片分享及系統資安稽核之目的範圍內，蒐集下列個人資料：
                </p>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    <strong>帳號識別資訊</strong>：您註冊時填寫之電子信箱、顯示名稱、經單向安全雜湊加密之密碼及登入稽核紀錄（含登入時間、IP 位址與瀏覽器裝置資訊）。
                  </li>
                  <li>
                    <strong>您主動建檔之人脈與商務資料</strong>：名片正反面影像、聯絡人姓名、職稱、公司、電話、電子郵件、地址、生日、暱稱、備忘紀錄、收送禮紀錄及禮品照片。
                  </li>
                  <li>
                    <strong>個人數位名片資料</strong>：您主動建立並選擇設為公開分享之個人名片內容。
                  </li>
                </ul>
              </section>

              <section className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  二、AI 辨識、生物辨識與公開商工資料處理說明
                </h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    <strong>AI 影像與語音辨識</strong>：當您使用名片掃描、語音備忘摘要或禮品照片辨識查價功能時，該次影像或音訊資料將透過加密傳輸交由第三方 AI 引擎（Google Gemini API）進行文字抽取與結構化解析，僅用於當次辨識服務。
                  </li>
                  <li>
                    <strong>Apple Face ID / Touch ID 生物辨識</strong>：本系統採用國際標準 WebAuthn / Passkey 技術，臉部與指紋特徵完全留存於您個人裝置之安全晶片內，本公司伺服器僅儲存裝置公鑰，<strong>絕不蒐集、存取或保存任何生物特徵資料</strong>。
                  </li>
                  <li>
                    <strong>商工登記補齊</strong>：本系統查詢之台灣公司及行號登記資料，均源自經濟部商業發展署對外開放之政府公開資訊。
                  </li>
                </ul>
              </section>

              <section className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  三、資料利用期間、地區、對象與保護措施
                </h3>
                <p>
                  您於本系統之資料於帳號存續期間及法令要求保存期限內，儲存於安全加密之雲端資料庫，並嚴格落實<strong>多用戶帳號隔離</strong>（各帳號資料彼此無法存取）。本系統採 HTTPS 加密傳輸、密碼安全雜湊、登入暴力破解鎖定、一次性短效下載憑證及資安稽核日誌，以防止個人資料遭竊取、竄改或洩漏。除法令規定、司法機關依法調閱或經您明確同意（如開啟公開名片分享或自行設定 Webhook 串接）外，本公司絕不向第三方揭露或販售您的資料。
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  四、依個資法第 3 條您享有之當事人權利
                </h3>
                <p>就您提供予本系統之個人資料，您得隨時行使下列權利：</p>
                <ul className="list-disc pl-5 space-y-1">
                  <li>查詢或請求閱覽。</li>
                  <li>請求製給複製本（您亦可隨時透過「設定 → 一鍵同步與備份」自行匯出完整資料）。</li>
                  <li>請求補充或更正。</li>
                  <li>請求停止蒐集、處理或利用。</li>
                  <li>請求刪除帳號與所有關聯資料（可聯繫系統管理員或本公司客服窗口辦理）。</li>
                </ul>
              </section>

              <section className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  五、政策修訂與聯繫方式
                </h3>
                <p>
                  本公司得因應法規變更或服務調整修訂本政策，並公告於本系統「關於本程式」頁面。若您對本隱私權保護政策有任何疑問或權利行使需求，請透過本公司正式窗口聯繫<strong>鑫動力整合行銷有限公司</strong>。
                </p>
              </section>
            </>
          ) : (
            <>
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  NCS鑫雲人脈系統 使用者服務條款
                </h2>
                <p className="mt-1 text-[11px] text-slate-400">
                  最後修訂日期：2026 年 12 月 ｜ 營運主體：鑫動力整合行銷有限公司
                </p>
              </div>

              <p>
                本服務條款（以下稱「本條款」）係由<strong>鑫動力整合行銷有限公司</strong>（以下稱「本公司」）與使用「<strong>NCS鑫雲人脈系統</strong>」（以下稱「本系統」）之註冊會員（以下稱「使用者」）所訂定。當您完成註冊、登入或開始使用本系統，即視為您已詳細閱讀、瞭解並同意遵守本條款所有約定。
              </p>

              <section className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  一、帳號註冊與保管義務
                </h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li>本系統採邀請碼授權註冊制，使用者應提供真實且正確之電子信箱及必要資料，不得冒用他人身分或未經授權轉讓邀請碼。</li>
                  <li>使用者應妥善保管個人帳號、密碼及所綁定之生物辨識裝置，不得將帳號出借、轉讓或共用予第三人；凡經由該帳號所為之一切操作，均視為使用者本人行為。</li>
                  <li>系統管理員得依團隊資安政策調整個別帳號之每月 AI 掃描配額、批次匯出權限、防複製與浮水印保護設定，或於發現異常存取時暫停帳號使用。</li>
                </ul>
              </section>

              <section className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  二、合法使用與第三方個資合規責任
                </h3>
                <p>
                  使用者保證其上傳至本系統之名片影像、聯絡方式、互動備忘與其他資料，均係基於正當商務往來合法取得，並遵守中華民國《個人資料保護法》及相關法令規定。使用者不得利用本系統從事任何非法蒐集、垃圾訊息發送、侵害他人隱私權、智慧財產權或其他違反公序良俗之行為，亦不得以自動化爬蟲、惡意大量請求或逆向工程方式干擾本系統正常運作。
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  三、AI 辨識、商工資訊與估價輔助之免責聲明
                </h3>
                <p>
                  本系統提供之 AI 名片文字辨識、語音摘要、禮品照片台灣市價估算及經濟部商工公開資料比對等功能，均屬輔助建檔性質，受限於影像清晰度、網路狀況及公開資料更新時間差，本公司不保證辨識或估價結果百分之百正確，使用者於正式商務聯繫或決策前應自行核對確認。因系統例行維護、雲端第三方服務中斷或不可抗力事由導致之暫時無法使用，本公司將盡力恢復，並建議使用者定期使用內建備份功能妥善保存重要資料。
                </p>
              </section>

              <section className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  四、智慧財產權歸屬
                </h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li>本系統所包含之軟體程式碼、視覺介面設計、系統架構、商標與品牌識別，其智慧財產權均歸<strong>鑫動力整合行銷有限公司</strong>所有，未經本公司書面授權，任何人不得擅自重製、改作、散布、公開傳輸或作為商業競品使用。</li>
                  <li>使用者自行上傳與建檔之名片資料與商務紀錄，其資料權利歸使用者本人所有。</li>
                </ul>
              </section>

              <section className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  五、準據法與管轄法院
                </h3>
                <p>
                  本條款之解釋、履行及未盡事宜，悉依<strong>中華民國法律</strong>為準據法。因本條款或使用本系統所生之一切爭議，雙方同意本於誠信原則優先協商解決；若涉訴訟時，雙方同意以<strong>臺灣臺北地方法院</strong>為第一審管轄法院。
                </p>
              </section>
            </>
          )}
        </div>

        <div className="border-t border-slate-100 px-5 py-3 flex justify-end dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer"
          >
            我已閱讀並了解
          </button>
        </div>
      </div>
    </div>
  );
}
