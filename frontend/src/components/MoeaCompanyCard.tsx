import { useEffect, useState } from 'react';
import {
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  MapPin,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { CandidateCompany, CardIdentityRecord, CardRecord } from '../types';
import {
  computeCompanyAge,
  ENTITY_TYPE_LABEL,
  formatCapitalInWan,
  MATCH_STATUS_META,
} from '../utils/format';

interface MoeaCompanyCardProps {
  card: CardRecord;
  viewingIdentity?: CardIdentityRecord | null;
  onSelectCandidate: (candidate: CandidateCompany) => Promise<void>;
  onResync: () => Promise<void>;
}

export function MoeaCompanyCard({
  card,
  viewingIdentity = null,
  onSelectCandidate,
  onResync,
}: MoeaCompanyCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [selectingTaxId, setSelectingTaxId] = useState<string | null>(null);
  const [itemsExpanded, setItemsExpanded] = useState(false);

  useEffect(() => {
    setExpanded(false);
    setItemsExpanded(false);
  }, [card.id]);

  useEffect(() => {
    setItemsExpanded(false);
  }, [viewingIdentity?.id]);

  const company = viewingIdentity ? viewingIdentity.company ?? null : card.company;
  const candidateCompanies = viewingIdentity
    ? viewingIdentity.candidate_companies ?? []
    : card.candidate_companies;
  const matchMeta = company
    ? MATCH_STATUS_META[company.match_status]
    : MATCH_STATUS_META.unmatched;
  const companyAge = computeCompanyAge(company?.established_date);

  const handleResync = async () => {
    setExpanded(true);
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
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-[#18181b]">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setExpanded((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded((v) => !v);
          }
        }}
        className={`flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none ${
          expanded ? 'pb-4 border-b border-slate-100 dark:border-white/10' : ''
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              台灣經濟部商工登記情報
              {viewingIdentity && (
                <span className="ml-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  · {viewingIdentity.company_name || '附屬身份'}
                </span>
              )}
            </h3>
            <p className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
              {company
                ? `${ENTITY_TYPE_LABEL[company.entity_type]} · ${
                    company.paid_in_capital || company.authorized_capital
                      ? `資本額 ${formatCapitalInWan(company.paid_in_capital ?? company.authorized_capital)}`
                      : company.registration_status || '點擊展開查看詳情'
                  }`
                : '點擊展開或重查商工與商號登記情報'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${matchMeta.className}`}
          >
            {matchMeta.label}
          </span>
          {!viewingIdentity && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleResync();
              }}
              disabled={syncing}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              重查
            </button>
          )}
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-zinc-300">
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </div>
      </div>

      {expanded && (
        <>
          {!company ? (
        <div className="py-6 text-center text-xs text-slate-500 dark:text-zinc-400">
          {viewingIdentity
            ? '此附屬身份尚未連結經濟部商工資料；若需重新查詢，可先將此名片「設為主身份」後點擊「重查」。'
            : '尚未連結經濟部商工資料。填寫統一編號或台灣公司全銜後點擊「重查」即可自動補齊。'}
        </div>
      ) : company.match_status === 'not_applicable' ? (
        <div className="mt-4 rounded-xl border border-purple-500/25 bg-purple-500/10 p-4 text-xs text-purple-900 dark:text-purple-200">
          <p className="font-semibold">
            {company.official_name}（{ENTITY_TYPE_LABEL[company.entity_type]}）
          </p>
          <p className="mt-1 opacity-80">
            此單位屬於協會、基金會、政府學校或純外商機構，非經濟部公司／商業登記管轄範圍（
            <code className="rounded bg-purple-500/20 px-1 py-0.5">not_applicable</code>）。
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-white/5 dark:bg-white/[0.04]">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                <Building2 className="h-3.5 w-3.5" />
                組織型態 / 狀態
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  {ENTITY_TYPE_LABEL[company.entity_type]}
                </span>
                {company.registration_status && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                      company.registration_status.includes('核准')
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {company.registration_status}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-white/5 dark:bg-white/[0.04]">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                <UserCheck className="h-3.5 w-3.5" />
                代表人 / 統編
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                {company.representative || '未揭露'}
                {company.tax_id && (
                  <span className="ml-1.5 font-mono text-xs font-medium text-slate-500 dark:text-zinc-400">
                    ({company.tax_id})
                  </span>
                )}
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-white/5 dark:bg-white/[0.04]">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                <Coins className="h-3.5 w-3.5" />
                實收資本額
              </div>
              <p className="mt-1 text-sm font-bold text-teal-700 dark:text-teal-400">
                {formatCapitalInWan(company.paid_in_capital ?? company.authorized_capital)}
              </p>
              {company.authorized_capital &&
                company.paid_in_capital &&
                company.authorized_capital !== company.paid_in_capital && (
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    額定：{formatCapitalInWan(company.authorized_capital)}
                  </p>
                )}
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-white/5 dark:bg-white/[0.04]">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                <Calendar className="h-3.5 w-3.5" />
                核准設立 / 年資
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                {company.established_date || '未揭露'}
              </p>
              {companyAge && (
                <p className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                  {companyAge}
                </p>
              )}
            </div>
          </div>

          {company.registered_address && (
            <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-zinc-400">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-zinc-500" />
              <span>
                <strong className="text-slate-800 dark:text-zinc-200">登記所在地：</strong>
                {company.registered_address}
              </span>
            </div>
          )}

          {company.business_items.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  <Briefcase className="h-3.5 w-3.5 text-slate-400 dark:text-zinc-500" />
                  營業項目
                </div>
                {company.business_items.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setItemsExpanded((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-600 hover:bg-slate-200 dark:bg-white/10 dark:text-indigo-300 cursor-pointer"
                  >
                    {itemsExpanded ? (
                      <>
                        收合
                        <ChevronUp className="h-3 w-3" />
                      </>
                    ) : (
                      <>
                        展開全部 ({company.business_items.length})
                        <ChevronDown className="h-3 w-3" />
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className={itemsExpanded ? 'flex flex-wrap gap-1.5' : 'flex items-center gap-1.5 overflow-hidden'}>
                {(itemsExpanded ? company.business_items : company.business_items.slice(0, 2)).map(
                  (item, idx) => (
                    <span
                      key={idx}
                      className={`rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 ${
                        itemsExpanded ? '' : 'truncate max-w-[48%]'
                      }`}
                    >
                      {item}
                    </span>
                  )
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 多筆同名行號人工切換確認 */}
      {!viewingIdentity && candidateCompanies.length > 1 && (
        <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
          <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
            偵測到 {candidateCompanies.length} 筆同名或相近商工登記，請人工確認切換：
          </p>
          <div className="mt-2.5 space-y-2">
            {candidateCompanies.map((cand, idx) => {
              const isCurrent =
                (cand.tax_id && cand.tax_id === company?.tax_id) ||
                (!cand.tax_id && cand.official_name === company?.official_name);
              const key = cand.tax_id ?? `${cand.official_name}-${idx}`;
              return (
                <div
                  key={key}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5 text-xs ${
                    isCurrent
                      ? 'border-emerald-500/40 bg-white dark:bg-[#111114]'
                      : 'border-amber-500/20 bg-white/80 dark:bg-[#111114]/70'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          cand.entity_type === 'business'
                            ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                            : 'bg-teal-500/15 text-teal-700 dark:text-teal-300'
                        }`}
                      >
                        {ENTITY_TYPE_LABEL[cand.entity_type]}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {cand.official_name}
                      </span>
                      {cand.tax_id && (
                        <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                          統編 {cand.tax_id}
                        </span>
                      )}
                      <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-300">
                        分數 {cand.match_score}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-zinc-400">
                      代表人：{cand.representative || '未知'} · 資本額：
                      {formatCapitalInWan(cand.paid_in_capital ?? cand.authorized_capital)} ·{' '}
                      {cand.registered_address || '無地址'}
                    </p>
                    {cand.match_reasons.length > 0 && (
                      <p className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-400">
                        依據：{cand.match_reasons.join('、')}
                      </p>
                    )}
                  </div>

                  {isCurrent ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      已套用
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={selectingTaxId !== null}
                      onClick={() => void handleChooseCandidate(cand)}
                      className="rounded-full bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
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
        </>
      )}
    </section>
  );
}
