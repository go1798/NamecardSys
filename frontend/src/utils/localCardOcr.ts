import type { PhoneEntry } from '../types';

export interface LocalOcrExtractedCard {
  full_name: string | null;
  english_name: string | null;
  titles: string[];
  department: string | null;
  company_name: string | null;
  company_tax_id: string | null;
  phones: PhoneEntry[];
  emails: string[];
  website: string | null;
  address: string | null;
  social_links: {
    line: string | null;
    linkedin: string | null;
    wechat: string | null;
  };
  raw_ocr_text: string;
  ai_confidence: number;
}

export interface LocalOcrProgress {
  stage: 'loading_engine' | 'recognizing_front' | 'recognizing_back' | 'parsing';
  percent: number;
  label: string;
}

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Tesseract?: any;
  }
}

const TW_CITIES =
  '台北市|臺北市|新北市|桃園市|台中市|臺中市|台南市|臺南市|高雄市|基隆市|新竹市|新竹縣|苗栗縣|彰化縣|南投縣|雲林縣|嘉義市|嘉義縣|屏東縣|宜蘭縣|花蓮縣|台東縣|臺東縣|澎湖縣|金門縣|連江縣';

const COMPANY_SUFFIX_RE =
  /(股份有限公司|有限公司|控股公司|企業有限公司|科技有限公司|實業股份有限公司|企業社|實業社|商行|工程行|工作室|律師事務所|會計師事務所|建築師事務所|事務所|基金會|協會|公會|商業銀行|銀行|國際集團|集團)/;

const ENGLISH_COMPANY_RE = /\b(Co\.?,?\s*Ltd\.?|Corp\.?|Corporation|Inc\.?|Limited|Group|LLC|GmbH)\b/i;

const TITLE_KEYWORDS = [
  '共同創辦人',
  '榮譽董事長',
  '副董事長',
  '董事長',
  '執行長',
  '總經理',
  '副總經理',
  '副總',
  '總監',
  '技術長',
  '營運長',
  '財務長',
  '行銷長',
  '資訊長',
  '協理',
  '處長',
  '廠長',
  '部長',
  '區經理',
  '業務經理',
  '專案經理',
  '產品經理',
  '經理',
  '副理',
  '襄理',
  '主任',
  '課長',
  '組長',
  '領班',
  '專員',
  '顧問',
  '創辦人',
  '合夥人',
  '理事長',
  '秘書長',
  '社長',
  '會長',
  '院長',
  '副院長',
  '醫師',
  '律師',
  '會計師',
  '建築師',
  '技師',
  '特助',
  '秘書',
  '業務代表',
  '工程師',
  '設計師',
  '董事長特助',
  'Chairman',
  'President',
  'Founder',
  'Co-Founder',
  'CEO',
  'CTO',
  'CFO',
  'COO',
  'CMO',
  'CIO',
  'VP',
  'Vice President',
  'General Manager',
  'Director',
  'Manager',
  'Consultant',
  'Engineer',
];

const DEPT_RE =
  /([\u4e00-\u9fff]{2,8}(?:事業部|事業處|管理部|業務部|行銷部|研發部|資訊部|工程部|財務部|會計部|人資部|採購部|企劃部|營運部|客服部|製造部|品保部|行政部|法務部|部|處|課|組|中心))/;

const NON_NAME_WORDS = new Set([
  '名片',
  '電話',
  '手機',
  '傳真',
  '地址',
  '信箱',
  '網址',
  '統編',
  '統一編號',
  '公司',
  '企業',
  '科技',
  '國際',
  '集團',
  '銀行',
  '台灣',
  '臺灣',
  '台北',
  '臺北',
  '台中',
  '臺中',
  '高雄',
  '新竹',
  '桃園',
  '新北',
  '台南',
  '臺南',
  '總部',
  '總公司',
  '分公司',
  '營業處',
  '辦事處',
  '聯絡人',
  '負責人',
  '代表人',
  '服務項目',
  '營業項目',
]);

const ENGLISH_NON_NAME_RE =
  /\b(taiwan|taipei|taichung|kaohsiung|tainan|hsinchu|taoyuan|road|rd|street|st|sec|section|lane|alley|floor|fl|no|city|dist|district|co|ltd|inc|corp|company|group|international|tech|technology|logistics|transportation|travel|email|mail|tel|fax|mobile|cell|phone|line|web|www|http|com|tw|net|org|ceo|cto|cfo|coo|vp|director|manager|president|chairman|founder|general)\b/i;

function normalizeOcrLine(line: string): string {
  return line
    .replace(/\u3000/g, ' ')
    .replace(/[｜|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanPhoneDisplay(raw: string): string {
  return raw
    .replace(/^(\+?886[\s-]?)0?/, (m) => (m.includes('886') ? '+886-' : ''))
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * 純程式台灣商務名片規則解析器（零 AI Token、可獨立進行單元測試）
 */
export function parseTaiwanBusinessCardText(rawText: string): LocalOcrExtractedCard {
  const rawLines = rawText
    .split(/\r?\n/)
    .map(normalizeOcrLine)
    .filter((l) => l.length > 0);

  // 1. Emails
  const emailSet = new Set<string>();
  const emailRegex = /[a-zA-Z0-9._%+-]+\s*@\s*[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  for (const line of rawLines) {
    const matches = line.match(emailRegex) ?? [];
    for (const m of matches) {
      const cleaned = m.replace(/\s+/g, '').toLowerCase();
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
        emailSet.add(cleaned);
      }
    }
  }
  const emails = [...emailSet];

  // 2. Website
  let website: string | null = null;
  const urlRe = /(https?:\/\/[^\s,]+|www\.[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}[^\s,]*)/i;
  for (const line of rawLines) {
    const withoutEmail = line.replace(emailRegex, ' ');
    const m = withoutEmail.match(urlRe);
    if (m) {
      website = m[1].replace(/[.;,]+$/, '');
      if (!/^https?:\/\//i.test(website)) {
        website = `https://${website}`;
      }
      break;
    }
  }

  // 3. Tax ID (8 digits)
  let companyTaxId: string | null = null;
  for (const line of rawLines) {
    const labeled = line.match(/(?:統\s*一\s*編\s*號|統\s*編|Tax\s*ID|GUI|VAT)\s*[:：#]?\s*(\d{8})\b/i);
    if (labeled) {
      companyTaxId = labeled[1];
      break;
    }
  }

  // 4. Phones (mobile / office / fax + extension)
  const phones: PhoneEntry[] = [];
  const seenPhoneDigits = new Set<string>();
  const pushPhone = (type: PhoneEntry['type'], numberRaw: string, extRaw?: string | null) => {
    const digits = numberRaw.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) return;
    if (companyTaxId && digits === companyTaxId) return;
    if (seenPhoneDigits.has(digits)) return;
    seenPhoneDigits.add(digits);
    phones.push({
      type,
      number: cleanPhoneDisplay(numberRaw),
      ext: extRaw ? extRaw.replace(/\D/g, '') || null : null,
    });
  };

  for (const line of rawLines) {
    // 排除明顯地址行裡的門牌數字干擾
    const lineForPhone = line.replace(emailRegex, ' ');

    // 手機：09xx-xxx-xxx 或 +886-9xx-xxx-xxx
    const mobileRe = /(?:\+?886[\s-]?0?9\d{2}[\s-]?\d{3}[\s-]?\d{3}|09\d{2}[\s-]?\d{3}[\s-]?\d{3})/g;
    for (const m of lineForPhone.match(mobileRe) ?? []) {
      pushPhone('mobile', m, null);
    }

    // 傳真 / 市話（含分機）
    const isFaxLine = /\b(?:fax|f)\b|傳\s*真/i.test(lineForPhone);
    const landlineRe =
      /(?:\+?886[\s-]?0?[2-8]\d?[\s-]?\d{3,4}[\s-]?\d{3,4}|\(?0[2-8]\d?\)?[\s-]?\d{3,4}[\s-]?\d{3,4})(?:\s*(?:ext\.?|#|分機|轉)\s*(\d{1,6}))?/gi;
    let lm: RegExpExecArray | null;
    while ((lm = landlineRe.exec(lineForPhone)) !== null) {
      const fullMatch = lm[0];
      const ext = lm[1] ?? null;
      const numberOnly = fullMatch.replace(/\s*(?:ext\.?|#|分機|轉)\s*\d{1,6}$/i, '').trim();
      // 判斷此片段前面是否標示 Fax / 傳真
      const before = lineForPhone.slice(Math.max(0, lm.index - 12), lm.index);
      const isFaxHere = /(?:fax|傳真|F\s*[:：.])\s*$/i.test(before) || (isFaxLine && !/(?:tel|T\s*[:：.]|電話)/i.test(before));
      pushPhone(isFaxHere ? 'fax' : 'office', numberOnly, ext);
    }
  }

  // 5. Social links (LINE / LinkedIn / WeChat)
  let lineId: string | null = null;
  let linkedin: string | null = null;
  let wechat: string | null = null;
  for (const line of rawLines) {
    if (!lineId) {
      const m = line.match(/\bLINE(?:\s*ID)?\s*[:：]?\s*(@?[a-zA-Z0-9._-]{3,32})/i);
      if (m) lineId = m[1];
    }
    if (!linkedin) {
      const m = line.match(/(?:linkedin\.com\/in\/[a-zA-Z0-9._-]+|LinkedIn\s*[:：]\s*([^\s]+))/i);
      if (m) linkedin = m[1] || m[0];
    }
    if (!wechat) {
      const m = line.match(/(?:WeChat|微信)(?:\s*ID)?\s*[:：]?\s*([a-zA-Z0-9._-]{4,32})/i);
      if (m) wechat = m[1];
    }
  }

  // 6. Address
  let address: string | null = null;
  const addrRe = new RegExp(`(?:\\d{3,6}\\s*)?((?:${TW_CITIES})[^\\n]{4,45})`);
  for (const line of rawLines) {
    const m = line.match(addrRe);
    if (m) {
      // 去除結尾黏在一起的電話或 Email
      address = m[1]
        .replace(/(?:TEL|FAX|Mobile|E-?mail|統編).*$/i, '')
        .replace(/\s+/g, '')
        .trim();
      break;
    }
  }

  // 7. Company Name
  let companyName: string | null = null;
  for (const line of rawLines) {
    if (line.match(addrRe)) continue;
    if (COMPANY_SUFFIX_RE.test(line)) {
      // 若同列有英文副標，優先取中文全銜
      const zhCompany = line.match(
        /([\u4e00-\u9fffA-Za-z0-9()（）&\s]{2,32}(?:股份有限公司|有限公司|企業社|實業社|商行|工程行|工作室|事務所|基金會|協會|銀行|集團))/
      );
      companyName = (zhCompany ? zhCompany[1] : line).replace(/\s+/g, '').trim();
      break;
    }
  }
  if (!companyName) {
    for (const line of rawLines) {
      if (ENGLISH_COMPANY_RE.test(line)) {
        companyName = line.trim();
        break;
      }
    }
  }

  // 8. Titles & Department
  const foundTitles: string[] = [];
  let department: string | null = null;
  for (const line of rawLines) {
    if (companyName && line.replace(/\s+/g, '').includes(companyName)) continue;
    if (address && line.replace(/\s+/g, '').includes(address.slice(0, 8))) continue;

    if (!department) {
      const dm = line.match(DEPT_RE);
      if (dm && !COMPANY_SUFFIX_RE.test(dm[1])) {
        department = dm[1];
      }
    }

    for (const kw of TITLE_KEYWORDS) {
      const isAscii = /^[A-Za-z\s-]+$/.test(kw);
      const matched = isAscii
        ? new RegExp(`\\b${kw.replace(/\s+/g, '\\s+')}\\b`, 'i').test(line)
        : line.includes(kw);
      if (matched && !foundTitles.includes(kw)) {
        // 避免「副總經理」同時又重複塞入「總經理」與「經理」
        const alreadyCovered = foundTitles.some((t) => t.includes(kw));
        if (!alreadyCovered) {
          foundTitles.push(kw);
        }
      }
    }
  }

  // 9. Full Name & English Name
  let fullName: string | null = null;
  let englishName: string | null = null;

  for (const line of rawLines) {
    const compact = line.replace(/\s+/g, '');
    if (companyName && compact.includes(companyName)) continue;
    if (address && compact.includes(address.slice(0, 6))) continue;
    if (emailRegex.test(line) || /https?:\/\/|www\./i.test(line)) continue;
    if (/\d{4,}/.test(line)) continue;

    // 檢查「中文名 + 英文名」同列（例如：林泰宇 David Lin、陳志明 Jason Chen）
    const bilingual = line.match(
      /^([\u4e00-\u9fff]{2,4})\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})$/
    );
    if (bilingual) {
      const candZh = bilingual[1];
      const candEn = bilingual[2];
      if (!NON_NAME_WORDS.has(candZh) && !TITLE_KEYWORDS.includes(candZh)) {
        fullName = fullName ?? candZh;
        if (!ENGLISH_NON_NAME_RE.test(candEn)) {
          englishName = englishName ?? candEn;
        }
        break;
      }
    }

    // 拆掉職稱與空白後檢查是否剩下純 2~4 字中文姓名
    let stripped = line;
    for (const kw of TITLE_KEYWORDS) {
      stripped = stripped.replace(new RegExp(kw, 'gi'), ' ');
    }
    if (department) stripped = stripped.replace(department, ' ');
    stripped = stripped.replace(/[()（）/|｜·•,，]/g, ' ').trim();

    if (!fullName) {
      const zhTokens = stripped.match(/[\u4e00-\u9fff]{2,4}/g) ?? [];
      for (const tok of zhTokens) {
        if (
          tok.length >= 2 &&
          tok.length <= 4 &&
          !NON_NAME_WORDS.has(tok) &&
          !TITLE_KEYWORDS.includes(tok) &&
          !COMPANY_SUFFIX_RE.test(tok)
        ) {
          fullName = tok;
          break;
        }
      }
    }

    if (!englishName) {
      const enMatch = stripped.match(/\b([A-Z][a-z]{1,14}(?:\s+[A-Z][a-z]{1,14}){1,2})\b/);
      if (enMatch && !ENGLISH_NON_NAME_RE.test(enMatch[1])) {
        englishName = enMatch[1];
      }
    }
  }

  // 估算結構化完整度分數（供前端顯示參考，並標記建議人工快速複核）
  let hits = 0;
  if (fullName || englishName) hits += 2;
  if (companyName) hits += 2;
  if (phones.length > 0) hits += 2;
  if (emails.length > 0) hits += 1;
  if (address || companyTaxId) hits += 1;
  const confidence = Math.min(0.74, Math.max(0.35, Math.round((0.35 + hits * 0.05) * 100) / 100));

  return {
    full_name: fullName,
    english_name: englishName,
    titles: foundTitles.slice(0, 4),
    department,
    company_name: companyName,
    company_tax_id: companyTaxId,
    phones,
    emails,
    website,
    address,
    social_links: {
      line: lineId,
      linkedin,
      wechat,
    },
    raw_ocr_text: rawLines.join('\n'),
    ai_confidence: confidence,
  };
}

let tesseractScriptPromise: Promise<boolean> | null = null;

function loadScriptWithTimeout(src: string, timeoutMs = 15000): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onload = () => {
      window.clearTimeout(timer);
      finish(true);
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      finish(false);
    };
    document.head.appendChild(script);
  });
}

async function ensureTesseractLoaded(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (window.Tesseract && typeof window.Tesseract.createWorker === 'function') return true;
  if (tesseractScriptPromise) return tesseractScriptPromise;

  tesseractScriptPromise = (async () => {
    const urls = [
      'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js',
      'https://unpkg.com/tesseract.js@5/dist/tesseract.min.js',
    ];
    for (const url of urls) {
      const ok = await loadScriptWithTimeout(url, 15000);
      if (ok && window.Tesseract && typeof window.Tesseract.createWorker === 'function') {
        return true;
      }
    }
    tesseractScriptPromise = null;
    return false;
  })();

  return tesseractScriptPromise;
}

/**
 * 針對 OCR 進行影像前處理：
 * 灰階化 ＋ 若偵測為深色名片底色（平均亮度 < 115）自動反相為白底黑字 ＋ 對比拉伸，
 * 大幅提升本機 Tesseract 對黑底／深藍底名片的辨識率。
 */
async function preprocessImageForOcr(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const maxSide = 1400;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const d = imageData.data;

        let sumLuma = 0;
        const pixelCount = w * h;
        for (let i = 0; i < d.length; i += 4) {
          sumLuma += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        }
        const avgLuma = sumLuma / Math.max(1, pixelCount);
        const isDarkCard = avgLuma < 115;

        // 灰階＋（深底反相）＋溫和對比增強
        const contrast = 1.35;
        for (let i = 0; i < d.length; i += 4) {
          let luma = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          if (isDarkCard) luma = 255 - luma;
          luma = Math.min(255, Math.max(0, (luma - 128) * contrast + 128));
          d[i] = luma;
          d[i + 1] = luma;
          d[i + 2] = luma;
        }
        ctx.putImageData(imageData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * 瀏覽器端本機免費 OCR 辨識（零 AI 額度消耗、不經 Gemini API）
 */
export async function runLocalBusinessCardOcr(
  frontDataUrl: string,
  backDataUrl?: string | null,
  options?: {
    languageHint?: string;
    onProgress?: (p: LocalOcrProgress) => void;
  }
): Promise<LocalOcrExtractedCard> {
  options?.onProgress?.({
    stage: 'loading_engine',
    percent: 5,
    label: '正在載入本機免費 OCR 引擎（首次需下載繁中語言包）...',
  });

  const loaded = await ensureTesseractLoaded();
  if (!loaded || !window.Tesseract) {
    throw new Error('無法載入本機 OCR 引擎，請確認網路連線後再試一次');
  }

  const langs =
    options?.languageHint === 'en'
      ? 'eng'
      : options?.languageHint === 'ja'
        ? 'jpn+chi_tra+eng'
        : 'chi_tra+eng';

  let currentPhase: 'front' | 'back' = 'front';
  const worker = await window.Tesseract.createWorker(langs, 1, {
    logger: (m: { status?: string; progress?: number }) => {
      if (!m || typeof m.progress !== 'number') return;
      const pct = Math.round(m.progress * 100);
      if (m.status === 'recognizing text') {
        if (currentPhase === 'front') {
          options?.onProgress?.({
            stage: 'recognizing_front',
            percent: backDataUrl ? Math.round(20 + pct * 0.45) : Math.round(20 + pct * 0.72),
            label: `本機辨識正面名片中... ${pct}%`,
          });
        } else {
          options?.onProgress?.({
            stage: 'recognizing_back',
            percent: Math.round(65 + pct * 0.3),
            label: `本機辨識背面名片中... ${pct}%`,
          });
        }
      } else if (m.status?.includes('loading')) {
        options?.onProgress?.({
          stage: 'loading_engine',
          percent: Math.min(20, Math.max(5, Math.round(pct * 0.2))),
          label: `準備繁中／英文離線字庫... ${pct}%`,
        });
      }
    },
  });

  try {
    const frontPrepped = await preprocessImageForOcr(frontDataUrl);
    const frontRes = await worker.recognize(frontPrepped);
    const texts: string[] = [String(frontRes?.data?.text || '').trim()];

    if (backDataUrl) {
      currentPhase = 'back';
      const backPrepped = await preprocessImageForOcr(backDataUrl);
      const backRes = await worker.recognize(backPrepped);
      const backText = String(backRes?.data?.text || '').trim();
      if (backText) texts.push(backText);
    }

    options?.onProgress?.({
      stage: 'parsing',
      percent: 96,
      label: '正在解析台灣名片欄位...',
    });

    const combined = texts.filter(Boolean).join('\n');
    return parseTaiwanBusinessCardText(combined);
  } finally {
    await worker.terminate();
  }
}
