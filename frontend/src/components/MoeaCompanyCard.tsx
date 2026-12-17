import { useState } from 'react';
import {
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Coins,
  MapPin,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { CandidateCompany, CardRecord } from '../types';
import {
  computeCompanyAge,
  ENTITY_TYPE_LABEL,
  formatCapitalInWan,
  MATCH_STATUS_META,
} from '../utils/format';

interface MoeaCompanyCardProps {
  card: CardRecord;
  onSelectCandidate: (candidate: CandidateCompany) => Promise<void>;
  onResync: () => Promise<void>;
}

export function MoeaCompanyCard({
  card,
  onSelectCandidate,
  onResync,
}: MoeaCompanyCardProps) {
  const [syncing, setSyncing] = useState(false);
  const [selectingTaxId, setSelectingTaxId] = useState<string | null>(null);

  const company = card.company;
  const matchMeta = company
    ? MATCH_STATUS_META[company.match_status]
    : MATCH_STATUS_META.unmatched;
  const companyAge = computeCompanyAge(company?.established_date);

  const handleResync = async () => {
    setSyncing(true);
    try {
      await onResync();
    } finally {
      setSyncing(false);
    }
  };

  const handleChooseCandidate = async (candidate: CandidateCompany) => {
    setSelectingTaxId(candidate.tax_id ?? candidate.official_name);
    try {
      await onSelectCandidate(candidate);
    } finally {
      setSelectingTaxId(null);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">台灣經濟部商工登記情報</h3>
            <p className="text-[11px] text-slate-500">
              雙軌自動比對（統編精準 / 名稱加權模糊查詢）
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${matchMeta.className}`}
          >
            {matchMeta.label}
          </span>
          <button
            type="button"
            onClick={handleResync}
            disabled={syncing}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            重查商工
          </button>
        </div>
      </div>

      {!company ? (
        <div className="py-6 text-center text-xs text-slate-500">
          尚未連結經濟部商工資料。填寫統一編號或台灣公司全銜後點擊「重查商工」即可自動補齊。
        </div>
      ) : company.match_status === 'not_applicable' ? (
        <div className="mt-4 rounded-xl bg-purple-50/70 border border-purple-100 p-4 text-xs text-purple-900">
          <p className="font-semibold">
            {company.official_name}（{ENTITY_TYPE_LABEL[company.entity_type]}）
          </p>
          <p className="mt-1 text-purple-700">
            此單位屬於協會、基金會、政府學校或純外商機構，非經濟部公司／商業登記管轄範圍，已自動標記為{' '}
            <code className="rounded bg-purple-100 px-1 py-0.5">not_applicable</code>。
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {/* 核心商工指標卡 */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                <Building2 className="h-3.5 w-3.5 text-slate-400" />
                組織型態 / 狀態
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-bold text-slate-900">
                  {ENTITY_TYPE_LABEL[company.entity_type]}
                </span>
                {company.registration_status && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                      company.registration_status.includes('核准')
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {company.registration_status}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                代表人 / 統編
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {company.representative || '未揭露'}
                {company.tax_id && (
                  <span className="ml-1.5 font-mono text-xs font-medium text-slate-500">
                    ({company.tax_id})
                  </span>
                )}
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                <Coins className="h-3.5 w-3.5 text-slate-400" />
                實收資本額
              </div>
              <p className="mt-1 text-sm font-bold text-teal-800">
                {formatCapitalInWan(company.paid_in_capital ?? company.authorized_capital)}
              </p>
              {company.authorized_capital &&
                company.paid_in_capital &&
                company.authorized_capital !== company.paid_in_capital && (
                  <p className="text-[11px] text-slate-500">
                    額定：{formatCapitalInWan(company.authorized_capital)}
                  </p>
                )}
            </div>

            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                核准設立 / 年資
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {company.established_date || '未揭露'}
              </p>
              {companyAge && <p className="text-[11px] font-medium text-indigo-600">{companyAge}</p>}
            </div>
          </div>

          {/* 登記地址與官銜 */}
          {company.registered_address && (
            <div className="flex items-start gap-2 text-xs text-slate-600">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>
                <strong className="text-slate-700">登記所在地：</strong>
                {company.registered_address}
              </span>
            </div>
          )}

          {/* 所營事業項目 */}
          {company.business_items.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Briefcase className="h-3.5 w-3.5 text-slate-400" />
                所營事業項目
              </div>
              <div className="flex flex-wrap gap-1.5">
                {company.business_items.map((item, idx) => (
                  <span
                    key={idx}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 多筆同名行號／候選商工公司人工切換確認面板 */}
      {card.candidate_companies.length > 1 && (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
          <p className="text-xs font-bold text-amber-900">
            偵測到 {card.candidate_companies.length} 筆同名或相近商工登記，請人工核對並切換正確公司／行號：
          </p>
          <div className="mt-2.5 space-y-2">
            {card.candidate_companies.map((cand, idx) => {
              const isCurrent =
                (cand.tax_id && cand.tax_id === company?.tax_id) ||
                (!cand.tax_id && cand.official_name === company?.official_name);
              const key = cand.tax_id ?? `${cand.official_name}-${idx}`;
              return (
                <div
                  key={key}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5 text-xs ${
                    isCurrent
                      ? 'border-emerald-300 bg-white shadow-xs'
                      : 'border-amber-200/80 bg-white/80'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">{cand.official_name}</span>
                      {cand.tax_id && (
                        <span className="font-mono text-[11px] text-slate-500">
                          統編 {cand.tax_id}
                        </span>
                      )}
                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                        比對分數 {cand.match_score}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      代表人：{cand.representative || '未知'} · 資本額：
                      {formatCapitalInWan(cand.paid_in_capital ?? cand.authorized_capital)} ·{' '}
                      {cand.registered_address || '無地址'}
                    </p>
                    {cand.match_reasons.length > 0 && (
                      <p className="mt-0.5 text-[10px] text-amber-800">
                        命中依據：{cand.match_reasons.join('、')}
                      </p>
                    )}
                  </div>

                  {isCurrent ? (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      已套用
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={selectingTaxId !== null}
                      onClick={() => handleChooseCandidate(cand)}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                    >
                      {selectingTaxId === (cand.tax_id ?? cand.official_name)
                        ? '切換中...'
                        : '套用此筆'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
