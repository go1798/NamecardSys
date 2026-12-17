import type { CardRecord } from '../types';
import { triggerBlobDownload } from './vcardClient';

export interface UpcomingBirthday {
  card: CardRecord;
  daysUntil: number; // 0 = 今天生日
  monthDayLabel: string; // e.g. "12/20"
  turningAge: number | null;
}

export interface WindowBirthdayItem {
  card: CardRecord;
  /** 0 = 今天；正數 = 未來 N 天；負數 = 過去 N 天 */
  dayOffset: number;
  monthDayLabel: string;
  turningAge: number | null;
}

/**
 * 計算「當日＋前後 N 日」生日雷達（例如前後 7 天）
 */
export function getBirthdayWindow(
  cards: CardRecord[],
  pastDays = 7,
  futureDays = 7
): {
  today: WindowBirthdayItem[];
  upcoming: WindowBirthdayItem[];
  past: WindowBirthdayItem[];
} {
  const now = new Date();
  const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayList: WindowBirthdayItem[] = [];
  const upcomingList: WindowBirthdayItem[] = [];
  const pastList: WindowBirthdayItem[] = [];

  for (const card of cards) {
    if (!card.birthday) continue;
    const match = card.birthday.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) continue;

    const birthYear = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);

    // 檢查去年、今年、明年三個候選日，找與今天差距最小者（正確處理跨年 12/28 ~ 1/4！）
    const candidates = [todayDate.getFullYear() - 1, todayDate.getFullYear(), todayDate.getFullYear() + 1].map(
      (yr) => {
        const dt = new Date(yr, month - 1, day);
        const diff = Math.round((dt.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24));
        return { yr, diff };
      }
    );

    const closest = candidates.reduce((best, cur) =>
      Math.abs(cur.diff) < Math.abs(best.diff) ? cur : best
    );

    if (closest.diff < -pastDays || closest.diff > futureDays) continue;

    const item: WindowBirthdayItem = {
      card,
      dayOffset: closest.diff,
      monthDayLabel: `${month}/${day}`,
      turningAge: card.birthday_year_known ? closest.yr - birthYear : null,
    };

    if (closest.diff === 0) todayList.push(item);
    else if (closest.diff > 0) upcomingList.push(item);
    else pastList.push(item);
  }

  upcomingList.sort((a, b) => a.dayOffset - b.dayOffset);
  pastList.sort((a, b) => b.dayOffset - a.dayOffset); // 最近剛過的排前面（-1, -2...）

  return { today: todayList, upcoming: upcomingList, past: pastList };
}

/**
 * 計算距離下一次生日的天數（支援「已知出生年」與「僅記錄月/日」）
 */
export function getUpcomingBirthdays(cards: CardRecord[], withinDays = 14): UpcomingBirthday[] {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const results: UpcomingBirthday[] = [];

  for (const card of cards) {
    if (!card.birthday) continue;
    const match = card.birthday.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) continue;

    const birthYear = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);

    let nextBday = new Date(today.getFullYear(), month - 1, day);
    if (nextBday < today) {
      nextBday = new Date(today.getFullYear() + 1, month - 1, day);
    }

    const diffDays = Math.round((nextBday.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays <= withinDays) {
      results.push({
        card,
        daysUntil: diffDays,
        monthDayLabel: `${month}/${day}`,
        turningAge: card.birthday_year_known ? nextBday.getFullYear() - birthYear : null,
      });
    }
  }

  return results.sort((a, b) => a.daysUntil - b.daysUntil);
}

export function formatBirthdayDisplay(
  birthday: string | null | undefined,
  yearKnown: boolean
): string | null {
  if (!birthday) return null;
  const match = birthday.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return birthday;
  const [, y, m, d] = match;
  return yearKnown ? `${y}/${Number(m)}/${Number(d)}` : `${Number(m)} 月 ${Number(d)} 日`;
}

/**
 * 匯出壽星年度重複提醒行事曆 (.ics)，可直接匯入 iPhone / Google / macOS 行事曆
 */
export function exportBirthdaysIcs(cards: CardRecord[]): number {
  const withBday = cards.filter((c) => Boolean(c.birthday));
  if (withBday.length === 0) return 0;

  const year = new Date().getFullYear();
  const events: string[] = [];

  for (const card of withBday) {
    const match = card.birthday!.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) continue;
    const mm = match[2];
    const dd = match[3];
    const name = card.full_name || card.english_name || '聯絡人';
    const company = card.company_name ? ` (${card.company_name})` : '';
    const prefs = card.personal_preferences ? `\\n喜好與禁忌：${card.personal_preferences}` : '';

    events.push(
      [
        'BEGIN:VEVENT',
        `UID:bday-${card.id}@namecardsys`,
        `DTSTART;VALUE=DATE:${year}${mm}${dd}`,
        'RRULE:FREQ=YEARLY',
        `SUMMARY:🎂 ${name}${company} 生日`,
        `DESCRIPTION:記得祝賀或準備生日禮品！${prefs}`,
        'BEGIN:VALARM',
        'TRIGGER:-P3D',
        'ACTION:DISPLAY',
        `DESCRIPTION:${name} 3 天後生日`,
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NamecardSys//Birthday Reminders//ZH',
    'CALSCALE:GREGORIAN',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  triggerBlobDownload(blob, `namecards-birthdays-${year}.ics`);
  return events.length;
}
