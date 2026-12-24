import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Cpu,
  Crop,
  GitMerge,
  Image as ImageIcon,
  Loader2,
  RotateCw,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  AdditionalCompanyEntry,
  CandidateCompany,
  CardRecord,
  CropCorners,
  DuplicateMatch,
  MoeaEnrichmentResult,
  PhoneEntry,
  SocialLinks,
  TagRecord,
} from '../types';
import { apiClient, type AddIdentityPayload, type CreateCardPayload } from '../services/api';
import {
  ensureOpenCvLoaded,
  rotateWarpedImage,
  type PerspectiveWarpResult,
} from '../utils/opencvScanner';
import {
  applyCardEnhanceMode,
  CARD_ENHANCE_LABELS,
  type CardEnhanceMode,
} from '../utils/cardImageEnhance';
import { formatCapitalInWan } from '../utils/format';
import { runLocalBusinessCardOcr, type LocalOcrProgress } from '../utils/localCardOcr';
import { PerspectiveCropper } from './PerspectiveCropper';
import { LiveCameraScanner, type LiveCapturePayload } from './LiveCameraScanner';
import { SocialLinksEditor } from './SocialLinksEditor';

interface ScanModalProps {
  isOpen: boolean;
  initialStep?: 'upload' | 'camera';
  isDemoMode: boolean;
  tags: TagRecord[];
  existingCards?: CardRecord[];
  ocrLanguage?: string;
  aiCloudConsent?: boolean;
  onClose: () => void;
  onSaveCard: (payload: CreateCardPayload) => Promise<CardRecord | void>;
  onAddIdentityToCard?: (targetCardId: string, payload: AddIdentityPayload) => Promise<void>;
}

interface WarpedSide {
  result: PerspectiveWarpResult;
  corners: CropCorners;
  rawDataUrl?: string;
}

function formatFriendlyScanError(err: unknown): string {
  const raw = err instanceof Error ? err.message : '';
  const lower = raw.toLowerCase();

  if (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return 'Google AI 伺服器目前尖峰忙碌中，請稍候幾秒後點擊「重新 AI 辨識」再試一次，或先手動填寫建檔。';
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('rate limit')) {
    return 'Google AI 請求過於頻繁，請稍候幾秒後再點「重新 AI 辨識」。';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('timeout')) {
    return '網路連線暫時不穩或伺服器喚醒中，請稍候幾秒後點擊「重新 AI 辨識」重試。';
  }
  if (raw && !raw.includes('{"error"') && !raw.startsWith('got status:')) {
    return raw;
  }
  return 'AI 辨識服務暫時無法回應，請稍候幾秒後點擊「重新 AI 辨識」或改為手動填寫。';
}

export function ScanModal({
  isOpen,
  initialStep = 'upload',
  isDemoMode,
  tags,
  existingCards = [],
  ocrLanguage = 'auto',
  aiCloudConsent = true,
  onClose,
  onSaveCard,
  onAddIdentityToCard,
}: ScanModalProps) {
  const frontInputRef = useRef<HTMLInputElement | null>(null);
  const backInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<'upload' | 'camera' | 'crop' | 'review'>(initialStep);
  const [croppingSide, setCroppingSide] = useState<'front' | 'back'>('front');
  const [pendingRawSrc, setPendingRawSrc] = useState<string | null>(null);
  const [batchQueue, setBatchQueue] = useState<File[]>([]);

  const [frontWarped, setFrontWarped] = useState<WarpedSide | null>(null);
  const [backWarped, setBackWarped] = useState<WarpedSide | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCroppingSide('front');
      setStep(initialStep);
      void ensureOpenCvLoaded(10000);
    }
  }, [isOpen, initialStep]);

  const [analyzing, setAnalyzing] = useState(false);
  const [runningLocalOcr, setRunningLocalOcr] = useState(false);
  const [localOcrProgress, setLocalOcrProgress] = useState<LocalOcrProgress | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [autoRotateNotice, setAutoRotateNotice] = useState<string | null>(null);

  // 結構化建檔表單狀態
  const [frontImageUrl, setFrontImageUrl] = useState<string | null>(null);
  const [backImageUrl, setBackImageUrl] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [englishName, setEnglishName] = useState('');
  const [titlesText, setTitlesText] = useState('');
  const [department, setDepartment] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [mobile, setMobile] = useState('');
  const [officePhone, setOfficePhone] = useState('');
  const [officeExt, setOfficeExt] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [address, setAddress] = useState('');
  const [socialLinks, setSocialLinks] = useState<SocialLinks>({
    line: null,
    wechat: null,
    whatsapp: null,
    linkedin: null,
    facebook: null,
    instagram: null,
  });
  const [metAt, setMetAt] = useState('');
  const [industry, setIndustry] = useState('');
  const [rawOcrText, setRawOcrText] = useState<string | null>(null);
  const [aiConfidence, setAiConfidence] = useState<number | null>(null);
  const [needsReview, setNeedsReview] = useState(false);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [moeaResult, setMoeaResult] = useState<MoeaEnrichmentResult | null>(null);
  const [selectedCompany, setSelectedCompany] = useState<CandidateCompany | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [mergeMode, setMergeMode] = useState<'append' | 'replace_primary' | 'new'>('append');
  const [mergeTargetCardId, setMergeTargetCardId] = useState<string | null>(null);
  const [userChoseNew, setUserChoseNew] = useState(false);
  const [lookingUpMoea, setLookingUpMoea] = useState(false);
  const [additionalCompanies, setAdditionalCompanies] = useState<AdditionalCompanyEntry[]>([]);
  const [selectedAdditionalIdx, setSelectedAdditionalIdx] = useState<number[]>([]);
  const [enhancingSide, setEnhancingSide] = useState<'front' | 'back' | null>(null);

  const handleChangeEnhanceMode = async (side: 'front' | 'back', mode: CardEnhanceMode) => {
    const target = side === 'front' ? frontWarped : backWarped;
    const baseDataUrl = target?.result.originalDataUrl || target?.result.dataUrl;
    if (!target || !baseDataUrl) return;
    setEnhancingSide(side);
    try {
      const updated = await applyCardEnhanceMode(baseDataUrl, mode);
      const nextResult: PerspectiveWarpResult = {
        ...target.result,
        blob: updated.blob,
        dataUrl: updated.dataUrl,
        originalDataUrl: baseDataUrl,
        enhanceMode: mode,
      };
      if (side === 'front') {
        setFrontWarped({ ...target, result: nextResult });
      } else {
        setBackWarped({ ...target, result: nextResult });
      }
    } finally {
      setEnhancingSide(null);
    }
  };

  // 即時合併後端去重結果與本機名片庫比對（支援本機 OCR、手動修改姓名/電話與試用模式）
  const effectiveDuplicates = useMemo<DuplicateMatch[]>(() => {
    const byId = new Map<string, DuplicateMatch>();
    for (const d of duplicates) {
      byId.set(d.card_id, { ...d, reasons: [...d.reasons] });
    }
    const cleanName = fullName.trim().toLowerCase();
    const cleanCompany = companyName.trim().toLowerCase();
    const targetEmail = email.trim().toLowerCase();
    const targetPhones = [mobile, officePhone]
      .map((p) => p.replace(/\D/g, ''))
      .filter((d) => d.length >= 7);

    if (cleanName.length >= 2 || targetEmail || targetPhones.length > 0) {
      for (const card of existingCards) {
        const reasons: string[] = [];
        const cardName = card.full_name?.trim().toLowerCase() ?? '';
        const cardCompany = card.company_name?.trim().toLowerCase() ?? '';
        if (cleanName.length >= 2 && cardName === cleanName) {
          if (cleanCompany && cardCompany === cleanCompany) {
            reasons.push('姓名與公司名稱完全相同');
          } else {
            reasons.push('同名聯絡人（可併入為同一人的多張名片）');
          }
        }
        if (
          targetEmail &&
          card.emails.some((em) => em.trim().toLowerCase() === targetEmail)
        ) {
          reasons.push(`相同 Email：${email.trim()}`);
        }
        const cardPhoneDigits = card.phones.map((p) => p.number.replace(/\D/g, ''));
        const matchedPhone = targetPhones.find((tp) => cardPhoneDigits.includes(tp));
        if (matchedPhone) {
          reasons.push(`相同電話號碼：${matchedPhone}`);
        }
        if (reasons.length > 0) {
          const prev = byId.get(card.id);
          if (!prev) {
            byId.set(card.id, {
              card_id: card.id,
              full_name: card.full_name,
              company_name: card.company_name,
              reasons,
            });
          } else {
            for (const r of reasons) {
              if (!prev.reasons.includes(r)) prev.reasons.push(r);
            }
          }
        }
      }
    }
    return Array.from(byId.values()).slice(0, 6);
  }, [duplicates, existingCards, fullName, companyName, email, mobile, officePhone]);

  useEffect(() => {
    if (effectiveDuplicates.length === 0) {
      setMergeTargetCardId(null);
      return;
    }
    setMergeTargetCardId((prev) =>
      prev && effectiveDuplicates.some((d) => d.card_id === prev)
        ? prev
        : effectiveDuplicates[0].card_id
    );
    if (!userChoseNew) {
      setMergeMode((prev) => (prev === 'new' ? 'append' : prev));
    }
  }, [effectiveDuplicates, userChoseNew]);

  if (!isOpen) return null;

  const resetForm = () => {
    setStep('upload');
    setPendingRawSrc(null);
    setFrontWarped(null);
    setBackWarped(null);
    setAdditionalCompanies([]);
    setSelectedAdditionalIdx([]);
    setErrorMsg(null);
    setAutoRotateNotice(null);
    setFrontImageUrl(null);
    setBackImageUrl(null);
    setFullName('');
    setEnglishName('');
    setTitlesText('');
    setDepartment('');
    setCompanyName('');
    setTaxId('');
    setMobile('');
    setOfficePhone('');
    setOfficeExt('');
    setEmail('');
    setWebsite('');
    setAddress('');
    setSocialLinks({
      line: null,
      wechat: null,
      whatsapp: null,
      linkedin: null,
      facebook: null,
      instagram: null,
    });
    setMetAt('');
    setIndustry('');
    setRawOcrText(null);
    setAiConfidence(null);
    setNeedsReview(false);
    setSelectedTagIds([]);
    setMoeaResult(null);
    setSelectedCompany(null);
    setDuplicates([]);
    setMergeMode('append');
    setMergeTargetCardId(null);
    setUserChoseNew(false);
  };

  const openCropForFile = (file: File, side: 'front' | 'back') => {
    const reader = new FileReader();
    reader.onload = () => {
      setCroppingSide(side);
      setPendingRawSrc(String(reader.result));
      setStep('crop');
    };
    reader.readAsDataURL(file);
  };

  const handleFilesSelected = (files: FileList | null, side: 'front' | 'back') => {
    if (!files || files.length === 0) return;
    const fileArr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (fileArr.length === 0) return;
    if (side === 'front' && fileArr.length > 1) {
      // 支援批次拖曳多張名片依序校正建檔
      setBatchQueue(fileArr.slice(1));
    }
    openCropForFile(fileArr[0], side);
  };

  const handleCropConfirmed = (result: PerspectiveWarpResult, corners: CropCorners) => {
    if (croppingSide === 'front') {
      setFrontWarped({ result, corners, rawDataUrl: pendingRawSrc ?? undefined });
      setFrontImageUrl(result.dataUrl);
    } else {
      setBackWarped({ result, corners, rawDataUrl: pendingRawSrc ?? undefined });
      setBackImageUrl(result.dataUrl);
    }
    setPendingRawSrc(null);
    setStep('upload');
  };

  const openLiveCamera = (side: 'front' | 'back') => {
    setCroppingSide(side);
    setStep('camera');
  };

  const handleLiveCapture = (payload: LiveCapturePayload) => {
    if (payload.warped && payload.corners) {
      const sideData: WarpedSide = {
        result: payload.warped,
        corners: payload.corners,
        rawDataUrl: payload.rawDataUrl,
      };
      if (croppingSide === 'front') {
        setFrontWarped(sideData);
        setFrontImageUrl(payload.warped.dataUrl);
      } else {
        setBackWarped(sideData);
        setBackImageUrl(payload.warped.dataUrl);
      }
      setStep('upload');
    } else {
      // 未鎖定邊界時，自動帶入四頂點手動微調畫面
      setPendingRawSrc(payload.rawDataUrl);
      setStep('crop');
    }
  };

  const handleRotateSide90 = async (side: 'front' | 'back') => {
    const target = side === 'front' ? frontWarped : backWarped;
    if (!target) return;
    const rotated = await rotateWarpedImage(target.result.dataUrl, 90);
    const updated: WarpedSide = { ...target, result: rotated };
    if (side === 'front') {
      setFrontWarped(updated);
      setFrontImageUrl(rotated.dataUrl);
    } else {
      setBackWarped(updated);
      setBackImageUrl(rotated.dataUrl);
    }
  };

  const handleAnalyzeWithAi = async () => {
    if (!frontWarped) {
      setStep('review');
      return;
    }

    // 隱私開關保護：若使用者已於「隱私設定」關閉 AI 雲端辨識授權，強制改走本機免上傳 OCR
    if (!aiCloudConsent) {
      await handleLocalFreeOcr('已依隱私設定關閉 AI 雲端辨識，本次完全於本機完成辨識');
      return;
    }

    setAnalyzing(true);
    setErrorMsg(null);

    if (isDemoMode) {
      // 試用模式：保留真實透視拉平後的 WebP 影像，並示範結構化辨識結果供編輯
      await new Promise((r) => setTimeout(r, 650));
      setFrontImageUrl(frontWarped.result.dataUrl);
      setBackImageUrl(backWarped?.result.dataUrl ?? null);
      setFullName('陳柏宇');
      setEnglishName('Eric Chen');
      setTitlesText('產品副理');
      setCompanyName('智聯綠能科技股份有限公司');
      setTaxId('90128475');
      setMobile('0921-604-882');
      setEmail('eric.chen@smartgreen.tw');
      setAddress('新竹縣竹北市高鐵七路65號12樓');
      setIndustry('綠能與物聯網');
      setAiConfidence(0.92);
      setNeedsReview(false);
      setMoeaResult({
        match_status: 'exact',
        selected: {
          tax_id: '90128475',
          official_name: '智聯綠能科技股份有限公司',
          entity_type: 'company',
          registration_status: '核准設立',
          representative: '陳柏宇',
          authorized_capital: 50000000,
          paid_in_capital: 30000000,
          established_date: '2021-04-15',
          registered_address: '新竹縣竹北市高鐵七路65號12樓',
          business_items: ['CC01080 電子零組件製造業', 'IG03010 能源技術服務業'],
          match_score: 100,
          match_reasons: ['統一編號精準相符 (試用模式範例)'],
        },
        candidates: [],
      });
      setSelectedCompany({
        tax_id: '90128475',
        official_name: '智聯綠能科技股份有限公司',
        entity_type: 'company',
        registration_status: '核准設立',
        representative: '陳柏宇',
        authorized_capital: 50000000,
        paid_in_capital: 30000000,
        established_date: '2021-04-15',
        registered_address: '新竹縣竹北市高鐵七路65號12樓',
        business_items: ['CC01080 電子零組件製造業', 'IG03010 能源技術服務業'],
        match_score: 100,
        match_reasons: ['統一編號精準相符 (試用模式範例)'],
      });
      setAnalyzing(false);
      setStep('review');
      return;
    }

    try {
      // 第一階段：秒顯辨識結果（deferMoea: true 不讓經濟部 API 拖慢初始辨識等待時間）
      const res = await apiClient.analyzeScan(
        frontWarped.result.blob,
        backWarped?.result.blob ?? null,
        ocrLanguage,
        { deferMoea: true }
      );

      // 第二層自動轉正：依 Gemini Vision 判讀的文字朝向，將豎著拍或倒拍的名片自動旋轉成正向！
      let resolvedFrontUrl = res.front_image_url;
      let resolvedBackUrl = res.back_image_url;
      const fRot = res.extracted.front_rotation_degrees ?? 0;
      const bRot = res.extracted.back_rotation_degrees ?? 0;

      if (fRot === 90 || fRot === 180 || fRot === 270) {
        try {
          const rotated = await rotateWarpedImage(frontWarped.result.dataUrl, fRot);
          setFrontWarped((prev) => (prev ? { ...prev, result: rotated } : prev));
          resolvedFrontUrl = rotated.dataUrl;
          setAutoRotateNotice(`AI 已偵測文字朝向並自動順時針轉正 ${fRot}°`);
        } catch {
          // keep original if canvas rotation fails
        }
      }
      if (backWarped && (bRot === 90 || bRot === 180 || bRot === 270)) {
        try {
          const rotatedBack = await rotateWarpedImage(backWarped.result.dataUrl, bRot);
          setBackWarped((prev) => (prev ? { ...prev, result: rotatedBack } : prev));
          resolvedBackUrl = rotatedBack.dataUrl;
        } catch {
          // keep original
        }
      }

      setFrontImageUrl(resolvedFrontUrl);
      setBackImageUrl(resolvedBackUrl);
      setFullName(res.extracted.full_name ?? '');
      setEnglishName(res.extracted.english_name ?? '');
      setTitlesText(res.extracted.titles.join(', '));
      setDepartment(res.extracted.department ?? '');
      setCompanyName(res.extracted.company_name ?? '');
      setTaxId(res.extracted.company_tax_id ?? res.moea.selected?.tax_id ?? '');

      const firstMobile = res.extracted.phones.find((p) => p.type === 'mobile');
      const firstOffice = res.extracted.phones.find((p) => p.type !== 'mobile');
      setMobile(firstMobile?.number ?? '');
      setOfficePhone(firstOffice?.number ?? '');
      setOfficeExt(firstOffice?.ext ?? '');
      setEmail(res.extracted.emails[0] ?? '');
      setWebsite(res.extracted.website ?? '');
      setAddress(res.extracted.address ?? '');
      setSocialLinks({
        line: res.extracted.social_links?.line ?? null,
        wechat: res.extracted.social_links?.wechat ?? null,
        whatsapp: res.extracted.social_links?.whatsapp ?? null,
        linkedin: res.extracted.social_links?.linkedin ?? null,
        facebook: res.extracted.social_links?.facebook ?? null,
        instagram: res.extracted.social_links?.instagram ?? null,
      });
      setIndustry(res.extracted.industry_category ?? '');
      setRawOcrText(res.extracted.raw_ocr_text);
      setAiConfidence(res.extracted.ai_confidence);
      setNeedsReview(res.extracted.needs_review || res.duplicates.length > 0);
      setMoeaResult(res.moea);
      setSelectedCompany(res.moea.selected);
      setDuplicates(res.duplicates);
      const extras = res.extracted.additional_companies ?? [];
      setAdditionalCompanies(extras);
      setSelectedAdditionalIdx(extras.map((_, idx) => idx));
      setStep('review');

      // 第二階段：若辨識出統編或公司／商號名稱，改於背景靜默補查台灣經濟部商工情報（不阻擋核對與編輯）
      if (
        !res.moea.selected &&
        (res.extracted.company_tax_id || res.extracted.company_name)
      ) {
        setLookingUpMoea(true);
        void apiClient
          .moeaLookup({
            tax_id: res.extracted.company_tax_id,
            company_name: res.extracted.company_name,
            address: res.extracted.address,
            full_name: res.extracted.full_name,
          })
          .then((moea) => {
            setMoeaResult(moea);
            setSelectedCompany(moea.selected);
            if (moea.selected?.tax_id) {
              setTaxId((prev) => prev || moea.selected!.tax_id || '');
            }
          })
          .catch(() => {
            // 商工背景查詢失敗不干擾已辨識出的名片資料
          })
          .finally(() => {
            setLookingUpMoea(false);
          });
      }
    } catch (err) {
      setErrorMsg(formatFriendlyScanError(err));
      setFrontImageUrl(frontWarped.result.dataUrl);
      setBackImageUrl(backWarped?.result.dataUrl ?? null);
      setStep('review');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleLocalFreeOcr = async (customNotice?: string) => {
    if (!frontWarped) {
      setStep('review');
      return;
    }

    setRunningLocalOcr(true);
    setErrorMsg(null);
    setAutoRotateNotice(null);
    setLocalOcrProgress({
      stage: 'loading_engine',
      percent: 5,
      label: '正在啟動本機免額度 OCR 辨識引擎...',
    });

    try {
      const parsed = await runLocalBusinessCardOcr(
        frontWarped.result.dataUrl,
        backWarped?.result.dataUrl ?? null,
        {
          languageHint: ocrLanguage,
          onProgress: (p) => setLocalOcrProgress(p),
        }
      );

      setFrontImageUrl(frontWarped.result.dataUrl);
      setBackImageUrl(backWarped?.result.dataUrl ?? null);
      setFullName(parsed.full_name ?? '');
      setEnglishName(parsed.english_name ?? '');
      setTitlesText(parsed.titles.join(', '));
      setDepartment(parsed.department ?? '');
      setCompanyName(parsed.company_name ?? '');
      setTaxId(parsed.company_tax_id ?? '');

      const firstMobile = parsed.phones.find((p) => p.type === 'mobile');
      const firstOffice = parsed.phones.find((p) => p.type !== 'mobile');
      setMobile(firstMobile?.number ?? '');
      setOfficePhone(firstOffice?.number ?? '');
      setOfficeExt(firstOffice?.ext ?? '');
      setEmail(parsed.emails[0] ?? '');
      setWebsite(parsed.website ?? '');
      setAddress(parsed.address ?? '');
      setSocialLinks({
        line: parsed.social_links?.line ?? null,
        wechat: parsed.social_links?.wechat ?? null,
        whatsapp: null,
        linkedin: parsed.social_links?.linkedin ?? null,
        facebook: null,
        instagram: null,
      });
      setRawOcrText(parsed.raw_ocr_text || null);
      setAiConfidence(parsed.ai_confidence);
      setNeedsReview(true);
      setStep('review');
      setAutoRotateNotice(customNotice || '本機辨識完成，請核對欄位');

      // 免費連動台灣經濟部商工登記自動補齊（完全不消耗 AI 額度）
      if (!isDemoMode && (parsed.company_tax_id || parsed.company_name)) {
        setLookingUpMoea(true);
        try {
          const moea = await apiClient.moeaLookup({
            tax_id: parsed.company_tax_id,
            company_name: parsed.company_name,
            address: parsed.address,
            full_name: parsed.full_name,
          });
          setMoeaResult(moea);
          setSelectedCompany(moea.selected);
          if (moea.selected?.tax_id && !parsed.company_tax_id) {
            setTaxId(moea.selected.tax_id);
          }
          if (moea.selected?.official_name && !parsed.company_name) {
            setCompanyName(moea.selected.official_name);
          }
        } catch {
          // 商工查詢失敗不影響本機辨識結果
        } finally {
          setLookingUpMoea(false);
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : '本機免額度辨識失敗，請改為手動填寫'
      );
      setFrontImageUrl(frontWarped.result.dataUrl);
      setBackImageUrl(backWarped?.result.dataUrl ?? null);
      setStep('review');
    } finally {
      setRunningLocalOcr(false);
      setLocalOcrProgress(null);
    }
  };

  const handleManualMoeaLookup = async () => {
    if (isDemoMode) return;
    setLookingUpMoea(true);
    try {
      const result = await apiClient.moeaLookup({
        tax_id: taxId || null,
        company_name: companyName || null,
        address: address || null,
        full_name: fullName || null,
      });
      setMoeaResult(result);
      setSelectedCompany(result.selected);
      if (result.selected?.tax_id && !taxId) {
        setTaxId(result.selected.tax_id);
      }
    } finally {
      setLookingUpMoea(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const phones: PhoneEntry[] = [];
      if (mobile.trim()) phones.push({ type: 'mobile', number: mobile.trim(), ext: null });
      if (officePhone.trim()) {
        phones.push({ type: 'office', number: officePhone.trim(), ext: officeExt.trim() || null });
      }
      const cleanTax = taxId.replace(/\D/g, '');
      const basePayload: CreateCardPayload = {
        full_name: fullName.trim() || null,
        english_name: englishName.trim() || null,
        titles: titlesText
          .split(/[,，/]/)
          .map((s) => s.trim())
          .filter(Boolean),
        department: department.trim() || null,
        company_name: companyName.trim() || null,
        company_tax_id: cleanTax.length === 8 ? cleanTax : null,
        phones,
        emails: email.trim() ? [email.trim()] : [],
        social_links: {
          line: socialLinks.line?.trim() || null,
          wechat: socialLinks.wechat?.trim() || null,
          whatsapp: socialLinks.whatsapp?.trim() || null,
          linkedin: socialLinks.linkedin?.trim() || null,
          facebook: socialLinks.facebook?.trim() || null,
          instagram: socialLinks.instagram?.trim() || null,
        },
        website: website.trim() || null,
        address: address.trim() || null,
        front_image_url: frontImageUrl,
        back_image_url: backImageUrl,
        met_at: metAt.trim() || null,
        industry_category: industry.trim() || null,
        candidate_companies: moeaResult?.candidates ?? [],
        selected_company: selectedCompany,
        company_match_status: moeaResult?.match_status,
        raw_ocr_text: rawOcrText,
        ai_confidence: aiConfidence,
        needs_review: needsReview,
        tag_ids: selectedTagIds,
        skip_moea_lookup: true,
      };

      const targetId =
        mergeTargetCardId ?? effectiveDuplicates[0]?.card_id ?? null;
      let savedCardId: string | null = null;
      if (
        onAddIdentityToCard &&
        effectiveDuplicates.length > 0 &&
        mergeMode !== 'new' &&
        targetId
      ) {
        await onAddIdentityToCard(targetId, {
          ...basePayload,
          mode: mergeMode,
          keep_old_as_historical: true,
        });
        savedCardId = targetId;
      } else {
        const created = await onSaveCard(basePayload);
        savedCardId = created?.id ?? null;
      }

      // 若 AI 在名片正反面辨識出多家關係企業且使用者已勾選，自動存入同一人的多身份名片組
      if (savedCardId && onAddIdentityToCard && selectedAdditionalIdx.length > 0) {
        for (const idx of selectedAdditionalIdx) {
          const extra = additionalCompanies[idx];
          if (!extra) continue;
          try {
            await onAddIdentityToCard(savedCardId, {
              ...basePayload,
              company_name: extra.company_name,
              company_tax_id: extra.company_tax_id,
              titles: extra.titles.length > 0 ? extra.titles : basePayload.titles,
              department: extra.department,
              phones: extra.phones.length > 0 ? extra.phones : [],
              emails: extra.emails,
              address: extra.address,
              website: extra.website,
              front_image_url: backImageUrl || frontImageUrl,
              back_image_url: null,
              selected_company: null,
              candidate_companies: [],
              skip_moea_lookup: false,
              mode: 'append',
              keep_old_as_historical: false,
            });
          } catch {
            // 單家附屬公司寫入失敗不中斷主建檔流程
          }
        }
      }

      // 若還有批次佇列中的下一張名片，自動接續校正
      if (batchQueue.length > 0) {
        const [nextFile, ...rest] = batchQueue;
        resetForm();
        setBatchQueue(rest);
        openCropForFile(nextFile, 'front');
      } else {
        resetForm();
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '儲存名片失敗');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-white/10 dark:bg-[#18181b] dark:text-white">
        {/* Modal 標題列 */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-white/10">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              掃描並建立新名片
              {batchQueue.length > 0 && (
                <span className="ml-2 rounded-full bg-indigo-500/20 px-2 py-0.5 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                  批次待處理尚有 {batchQueue.length} 張
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              步驟：{step === 'upload' ? '1. 拍攝／上傳名片' : step === 'crop' ? '2. 調整名片邊框' : '3. 核對辨識與商工情報'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setBatchQueue([]);
              onClose();
            }}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal 內容 */}
        <div className="flex-1 overflow-y-auto p-5">
          {runningLocalOcr && localOcrProgress && (
            <div className="mb-4 rounded-xl border border-indigo-300/60 bg-indigo-50 px-3.5 py-3 text-xs text-indigo-950 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-100">
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
                  {localOcrProgress.label}
                </span>
                <span>{localOcrProgress.percent}%</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-indigo-200/80 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all duration-300 dark:bg-indigo-400"
                  style={{ width: `${Math.max(5, Math.min(100, localOcrProgress.percent))}%` }}
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 flex flex-col gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50 px-3.5 py-3 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-100">
              <div className="flex items-start gap-2 leading-relaxed">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
                <span>{errorMsg}</span>
              </div>
              {step === 'review' && frontWarped && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleAnalyzeWithAi()}
                    disabled={analyzing || runningLocalOcr}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
                  >
                    {analyzing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        重新辨識中...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        重新 AI 辨識
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLocalFreeOcr()}
                    disabled={analyzing || runningLocalOcr}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-emerald-600/40 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    本機免額度辨識
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 步驟 1：拍攝或拖曳正反面 */}
          {step === 'upload' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* 正面卡片 */}
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleFilesSelected(e.dataTransfer.files, 'front');
                  }}
                  className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-5 text-center transition hover:border-indigo-400 dark:border-white/15 dark:bg-white/[0.03] dark:hover:border-indigo-400/60"
                >
                  {frontWarped ? (
                    <div className="w-full space-y-2">
                      <img
                        src={frontWarped.result.dataUrl}
                        alt="已校正正面"
                        className="mx-auto max-h-44 rounded-xl border border-slate-200 object-contain shadow-xs"
                      />
                      <p className="text-[11px] font-medium text-emerald-700">
                        <CheckCircle2 className="inline h-3.5 w-3.5 mr-1" />
                        正面已完成
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        {(['auto', 'original', 'high_contrast'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            disabled={enhancingSide === 'front'}
                            onClick={() => void handleChangeEnhanceMode('front', m)}
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                              (frontWarped.result.enhanceMode ?? 'auto') === m
                                ? 'bg-indigo-600 text-white'
                                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 dark:border-white/10 dark:bg-white/10 dark:text-zinc-300'
                            }`}
                          >
                            {CARD_ENHANCE_LABELS[m]}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleRotateSide90('front')}
                          className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/25 cursor-pointer"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                          旋轉 90°
                        </button>
                        {frontWarped.rawDataUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setCroppingSide('front');
                              setPendingRawSrc(frontWarped.rawDataUrl!);
                              setStep('crop');
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-indigo-600 cursor-pointer"
                          >
                            <Crop className="h-3.5 w-3.5" />
                            微調四頂點
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openLiveCamera('front')}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline cursor-pointer"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          重新即時拍攝
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600 mb-3">
                        <Camera className="h-6 w-6" />
                      </div>
                      <p className="text-sm font-bold text-slate-800 dark:text-white">名片正面 *</p>
                      <div className="mt-4 flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => openLiveCamera('front')}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 cursor-pointer"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          即時抓邊拍照
                        </button>
                        <button
                          type="button"
                          onClick={() => frontInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/15 cursor-pointer"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                          相簿／檔案
                        </button>
                      </div>
                    </>
                  )}
                  <input
                    ref={frontInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => handleFilesSelected(e.target.files, 'front')}
                  />
                </div>

                {/* 背面卡片 */}
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleFilesSelected(e.dataTransfer.files, 'back');
                  }}
                  className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-5 text-center transition hover:border-indigo-400 dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-indigo-400/60"
                >
                  {backWarped ? (
                    <div className="w-full space-y-2">
                      <img
                        src={backWarped.result.dataUrl}
                        alt="已校正背面"
                        className="mx-auto max-h-44 rounded-xl border border-slate-200 object-contain shadow-xs"
                      />
                      <p className="text-[11px] font-medium text-emerald-700">
                        <CheckCircle2 className="inline h-3.5 w-3.5 mr-1" />
                        背面已完成
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        {(['auto', 'original', 'high_contrast'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            disabled={enhancingSide === 'back'}
                            onClick={() => void handleChangeEnhanceMode('back', m)}
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                              (backWarped.result.enhanceMode ?? 'auto') === m
                                ? 'bg-indigo-600 text-white'
                                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 dark:border-white/10 dark:bg-white/10 dark:text-zinc-300'
                            }`}
                          >
                            {CARD_ENHANCE_LABELS[m]}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleRotateSide90('back')}
                          className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/25 cursor-pointer"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                          旋轉 90°
                        </button>
                        {backWarped.rawDataUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setCroppingSide('back');
                              setPendingRawSrc(backWarped.rawDataUrl!);
                              setStep('crop');
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-indigo-600 cursor-pointer"
                          >
                            <Crop className="h-3.5 w-3.5" />
                            微調四頂點
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openLiveCamera('back')}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline cursor-pointer"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          重新即時拍攝
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-200/80 text-slate-600 mb-3 dark:bg-white/10 dark:text-zinc-300">
                        <Upload className="h-6 w-6" />
                      </div>
                      <p className="text-sm font-bold text-slate-700 dark:text-zinc-200">名片背面</p>
                      <div className="mt-4 flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => openLiveCamera('back')}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 dark:bg-white dark:text-slate-900 cursor-pointer"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          即時抓邊拍照
                        </button>
                        <button
                          type="button"
                          onClick={() => backInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/15 cursor-pointer"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                          相簿／檔案
                        </button>
                      </div>
                    </>
                  )}
                  <input
                    ref={backInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleFilesSelected(e.target.files, 'back')}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setStep('review')}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  無圖檔，直接手動建檔 →
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!frontWarped || analyzing || runningLocalOcr}
                    onClick={() => void handleLocalFreeOcr()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 disabled:opacity-40 dark:text-emerald-300 cursor-pointer"
                  >
                    {runningLocalOcr ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        本機辨識中...
                      </>
                    ) : (
                      <>
                        <Cpu className="h-4 w-4" />
                        本機免額度辨識
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={!frontWarped || analyzing || runningLocalOcr}
                    onClick={handleAnalyzeWithAi}
                    className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold text-white shadow-sm disabled:opacity-40 cursor-pointer ${
                      aiCloudConsent
                        ? 'bg-indigo-600 hover:bg-indigo-700'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    {analyzing || runningLocalOcr ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {aiCloudConsent ? 'AI 快速辨識名片中...' : '本機隱私辨識中...'}
                      </>
                    ) : aiCloudConsent ? (
                      <>
                        <Sparkles className="h-4 w-4" />
                        啟動 AI 結構化辨識
                      </>
                    ) : (
                      <>
                        <Cpu className="h-4 w-4" />
                        啟動本機隱私辨識
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 步驟 2：OpenCV + jscanify 四頂點透視校正 */}
          {step === 'crop' && pendingRawSrc && (
            <PerspectiveCropper
              imageSrc={pendingRawSrc}
              sideLabel={croppingSide === 'front' ? '名片正面' : '名片背面'}
              onConfirm={handleCropConfirmed}
              onCancel={() => {
                setPendingRawSrc(null);
                setStep('upload');
              }}
            />
          )}

          {/* 步驟 3：核對 AI 辨識結果、去重警告與商工資訊 */}
          {step === 'review' && (
            <form onSubmit={handleSave} className="space-y-4">
              {/* 已拉平名片縮圖預覽：正面／背面旋轉各自放於圖片正下方，下方同一排為重新辨識與本機辨識 */}
              {frontImageUrl && (
                <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                  <div
                    className={`grid gap-3 ${
                      backImageUrl ? 'grid-cols-2' : 'grid-cols-1 max-w-[220px] mx-auto'
                    }`}
                  >
                    <div className="flex flex-col items-center gap-2">
                      <img
                        src={frontImageUrl}
                        alt="正面名片預覽"
                        className="h-24 w-full rounded-xl border border-black/10 bg-zinc-900 object-contain dark:border-white/10"
                      />
                      <button
                        type="button"
                        onClick={() => void handleRotateSide90('front')}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        正面旋轉 90°
                      </button>
                    </div>

                    {backImageUrl && (
                      <div className="flex flex-col items-center gap-2">
                        <img
                          src={backImageUrl}
                          alt="背面名片預覽"
                          className="h-24 w-full rounded-xl border border-black/10 bg-zinc-900 object-contain dark:border-white/10"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRotateSide90('back')}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/10 dark:text-zinc-200 cursor-pointer"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                          背面旋轉 90°
                        </button>
                      </div>
                    )}
                  </div>

                  {frontWarped && (
                    <div className="grid grid-cols-2 gap-2 border-t border-slate-200/80 pt-2.5 dark:border-white/10">
                      <button
                        type="button"
                        onClick={() => void handleAnalyzeWithAi()}
                        disabled={analyzing || runningLocalOcr}
                        className="inline-flex items-center justify-center gap-1.5 rounded-full border border-indigo-400/50 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-500/20 disabled:opacity-60 dark:border-indigo-400/40 dark:bg-indigo-500/20 dark:text-indigo-200 cursor-pointer"
                      >
                        {analyzing ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            AI 辨識中...
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-3.5 w-3.5" />
                            重新 AI 辨識
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleLocalFreeOcr()}
                        disabled={analyzing || runningLocalOcr}
                        className="inline-flex items-center justify-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 disabled:opacity-60 dark:text-emerald-300 cursor-pointer"
                      >
                        <Cpu className="h-3.5 w-3.5" />
                        {runningLocalOcr ? '本機辨識中...' : '本機免額度辨識'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {autoRotateNotice && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <RotateCw className="h-3.5 w-3.5 shrink-0" />
                  <span>{autoRotateNotice}</span>
                </div>
              )}
              {/* 同人偵測與一鍵合併成多身份名片選擇區 */}
              {effectiveDuplicates.length > 0 && (() => {
                const selectedDup =
                  effectiveDuplicates.find((d) => d.card_id === mergeTargetCardId) ??
                  effectiveDuplicates[0];
                const targetLabel = selectedDup.full_name || '現有聯絡人';
                return (
                  <div className="space-y-2.5 rounded-2xl border border-indigo-400/40 bg-indigo-50/80 p-3.5 text-xs text-slate-800 dark:border-indigo-400/30 dark:bg-indigo-500/10 dark:text-zinc-100">
                    <div className="flex items-start gap-2">
                      <GitMerge className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-indigo-900 dark:text-indigo-200">
                          偵測到名片夾中已有同一位人脈（{effectiveDuplicates.length} 筆符合）
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-zinc-300">
                          {selectedDup.full_name || '未命名'}
                          {selectedDup.company_name ? ` · ${selectedDup.company_name}` : ''}
                          {' — '}
                          {selectedDup.reasons.join('、')}
                        </p>
                      </div>
                    </div>

                    {effectiveDuplicates.length > 1 && (
                      <div className="flex flex-wrap gap-1.5">
                        {effectiveDuplicates.map((d) => {
                          const active = d.card_id === selectedDup.card_id;
                          return (
                            <button
                              key={d.card_id}
                              type="button"
                              onClick={() => setMergeTargetCardId(d.card_id)}
                              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                                active
                                  ? 'border-indigo-600 bg-indigo-600 text-white'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200'
                              }`}
                            >
                              {d.full_name || '未命名'}
                              {d.company_name ? `（${d.company_name}）` : ''}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {onAddIdentityToCard && (
                      <div className="grid grid-cols-1 gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setUserChoseNew(false);
                            setMergeMode('append');
                          }}
                          className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                            mergeMode === 'append'
                              ? 'border-indigo-500 bg-white shadow-xs dark:border-indigo-400 dark:bg-[#1c1c1e]'
                              : 'border-slate-200/80 bg-white/60 hover:bg-white dark:border-white/10 dark:bg-white/[0.03]'
                          }`}
                        >
                          <span
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                              mergeMode === 'append'
                                ? 'border-indigo-600 bg-indigo-600'
                                : 'border-slate-300 dark:border-zinc-500'
                            }`}
                          />
                          <span>
                            <span className="font-bold text-slate-900 dark:text-white">
                              併入「{targetLabel}」成為新身份名片
                            </span>
                            <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-zinc-400">
                              保留主名片，加入多身份名片組並共享紀錄
                            </span>
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setUserChoseNew(false);
                            setMergeMode('replace_primary');
                          }}
                          className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                            mergeMode === 'replace_primary'
                              ? 'border-indigo-500 bg-white shadow-xs dark:border-indigo-400 dark:bg-[#1c1c1e]'
                              : 'border-slate-200/80 bg-white/60 hover:bg-white dark:border-white/10 dark:bg-white/[0.03]'
                          }`}
                        >
                          <span
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                              mergeMode === 'replace_primary'
                                ? 'border-indigo-600 bg-indigo-600'
                                : 'border-slate-300 dark:border-zinc-500'
                            }`}
                          />
                          <span>
                            <span className="font-bold text-slate-900 dark:text-white">
                              更新「{targetLabel}」為主名片
                            </span>
                            <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-zinc-400">
                              設為預設主身份，舊名片自動保留為歷史名片
                            </span>
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setUserChoseNew(true);
                            setMergeMode('new');
                          }}
                          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                            mergeMode === 'new'
                              ? 'border-slate-700 bg-white shadow-xs dark:border-white/40 dark:bg-[#1c1c1e]'
                              : 'border-slate-200/80 bg-white/60 hover:bg-white dark:border-white/10 dark:bg-white/[0.03]'
                          }`}
                        >
                          <span
                            className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                              mergeMode === 'new'
                                ? 'border-slate-800 bg-slate-800 dark:border-white dark:bg-white'
                                : 'border-slate-300 dark:border-zinc-500'
                            }`}
                          />
                          <span className="font-semibold text-slate-700 dark:text-zinc-200">
                            建立為獨立新聯絡人
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* AI 偵測到名片上印有多家關聯公司／關係企業：勾選後自動加入多身份名片組 */}
              {additionalCompanies.length > 0 && (
                <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3 space-y-2 text-xs">
                  <p className="font-bold text-indigo-800 dark:text-indigo-200">
                    偵測到名片含其他 {additionalCompanies.length} 家關聯公司（勾選將自動併入多身份）
                  </p>
                  <div className="space-y-1.5">
                    {additionalCompanies.map((comp, idx) => {
                      const checked = selectedAdditionalIdx.includes(idx);
                      return (
                        <label
                          key={idx}
                          className="flex items-start gap-2 rounded-lg bg-white/90 px-2.5 py-2 cursor-pointer dark:bg-[#18181b]"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedAdditionalIdx((prev) =>
                                prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
                              )
                            }
                            className="mt-0.5 rounded border-slate-300 text-indigo-600"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-slate-900 dark:text-white">
                              {comp.company_name}
                              {comp.company_tax_id && (
                                <span className="ml-1.5 font-mono text-[11px] font-normal text-indigo-600 dark:text-indigo-300">
                                  統編 {comp.company_tax_id}
                                </span>
                              )}
                            </p>
                            {(comp.titles.length > 0 || comp.address || comp.phones[0]) && (
                              <p className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                                {[comp.titles.join('/'), comp.phones[0]?.number, comp.address]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 背景商工補查提示（不阻擋核對與儲存） */}
              {lookingUpMoea && !selectedCompany && (
                <div className="flex items-center gap-2 rounded-xl border border-teal-500/30 bg-teal-500/10 px-3.5 py-2 text-xs font-medium text-teal-800 dark:text-teal-200">
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-teal-600 dark:text-teal-300" />
                  <span>正在背景補查台灣經濟部商工與商號情報...</span>
                </div>
              )}

              {/* AI 辨識與商工結果預覽 */}
              {selectedCompany && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs text-teal-950">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">
                      商工自動補齊：{selectedCompany.official_name}
                      {selectedCompany.tax_id ? `（統編 ${selectedCompany.tax_id}）` : ''}
                    </span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-teal-700 border border-teal-200">
                      代表人：{selectedCompany.representative || '未知'} · 資本額：
                      {formatCapitalInWan(
                        selectedCompany.paid_in_capital ?? selectedCompany.authorized_capital
                      )}
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&_span]:text-slate-600 dark:[&_span]:text-zinc-400 [&_input]:bg-slate-50 dark:[&_input]:bg-[#111114] dark:[&_input]:border-white/10 dark:[&_input]:text-white">
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">姓名</span>
                  <input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="例：林志明"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">英文名</span>
                  <input
                    value={englishName}
                    onChange={(e) => setEnglishName(e.target.value)}
                    placeholder="例：Jason Lin"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">職稱</span>
                  <input
                    value={titlesText}
                    onChange={(e) => setTitlesText(e.target.value)}
                    placeholder="例：共同創辦人, 技術長"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">部門</span>
                  <input
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">公司／行號名稱</span>
                  <input
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="例：雲端智匯科技股份有限公司"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </label>
                <div className="block text-xs">
                  <span className="font-semibold text-slate-600">統一編號</span>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      value={taxId}
                      onChange={(e) => setTaxId(e.target.value)}
                      maxLength={8}
                      placeholder="例：24536806"
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none"
                    />
                    {!isDemoMode && (
                      <button
                        type="button"
                        onClick={handleManualMoeaLookup}
                        disabled={lookingUpMoea}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Search className="h-3.5 w-3.5" />
                        {lookingUpMoea ? '查詢中' : '查商工'}
                      </button>
                    )}
                  </div>
                </div>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">手機號碼</span>
                  <input
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="0912-345-678"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </label>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <label className="col-span-2 block">
                    <span className="font-semibold text-slate-600">公司市話</span>
                    <input
                      value={officePhone}
                      onChange={(e) => setOfficePhone(e.target.value)}
                      placeholder="02-2720-8899"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-600">分機</span>
                    <input
                      value={officeExt}
                      onChange={(e) => setOfficeExt(e.target.value)}
                      placeholder="201"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </label>
                </div>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">Email</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">認識場合</span>
                  <input
                    value={metAt}
                    onChange={(e) => setMetAt(e.target.value)}
                    placeholder="例：2026 COMPUTEX 展場"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </label>
                <label className="block text-xs sm:col-span-2">
                  <span className="font-semibold text-slate-600">地址</span>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">網站</span>
                  <input
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">產業分類</span>
                  <input
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </label>

                {/* 單欄選擇式社群聯絡編輯器（6 種社群軟體代表圖示） */}
                <SocialLinksEditor value={socialLinks} onChange={setSocialLinks} />
              </div>

              {/* 選擇標籤 */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-xs font-semibold text-slate-600 mr-1">標籤：</span>
                {tags.map((tag) => {
                  const active = selectedTagIds.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() =>
                        setSelectedTagIds((prev) =>
                          prev.includes(tag.id)
                            ? prev.filter((id) => id !== tag.id)
                            : [...prev, tag.id]
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium cursor-pointer ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: tag.color }}
                      />
                      {tag.name}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setStep('upload')}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  ← 返回圖片上傳
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      寫入資料庫...
                    </>
                  ) : onAddIdentityToCard && effectiveDuplicates.length > 0 && mergeMode === 'append' ? (
                    <>
                      <GitMerge className="h-4 w-4" />
                      併入為新身份名片
                    </>
                  ) : onAddIdentityToCard &&
                    effectiveDuplicates.length > 0 &&
                    mergeMode === 'replace_primary' ? (
                    <>
                      <GitMerge className="h-4 w-4" />
                      更新主名片並留存舊身份
                    </>
                  ) : (
                    '確認並儲存名片'
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* 全螢幕即時相機自動抓邊取景器（類蒙恬名片王） */}
      {step === 'camera' && (
        <LiveCameraScanner
          sideLabel={croppingSide === 'front' ? '名片正面' : '名片背面'}
          onCapture={handleLiveCapture}
          onFallbackUpload={() => {
            setStep('upload');
            if (croppingSide === 'front') {
              frontInputRef.current?.click();
            } else {
              backInputRef.current?.click();
            }
          }}
          onClose={() => {
            if (initialStep === 'camera' && !frontWarped && !backWarped) {
              resetForm();
              onClose();
            } else {
              setStep('upload');
            }
          }}
        />
      )}
    </div>
  );
}
