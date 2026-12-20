// Общие утилиты: даты (локальные, без UTC-сдвигов), пары, форматирование, экранирование.
export const APP_VERSION = '1.0.0';

export const SLOTS = [
  { n: 1, start: '08:30', end: '09:50' },
  { n: 2, start: '10:00', end: '11:20' },
  { n: 3, start: '12:20', end: '13:40' },
  { n: 4, start: '13:50', end: '15:10' },
  { n: 5, start: '15:30', end: '16:50' },
  { n: 6, start: '17:00', end: '18:20' },
];
export const WEEKDAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
export const WD_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
export const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
export const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const KINDS = ['Лекция', 'Семинар', 'Практическое занятие', 'Коллоквиум'];

export const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
export const nowISO = () => new Date().toISOString();
export const pad = (n) => String(n).padStart(2, '0');

export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => isoDate(new Date());
export const validISO = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
};
export const validTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (iso, n) => { const d = parseISO(iso); d.setDate(d.getDate() + n); return isoDate(d); };
export const diffDays = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000);
export const weekdayIdx = (iso) => (parseISO(iso).getDay() + 6) % 7; // Пн = 0
export const weekStart = (iso) => addDays(iso, -weekdayIdx(iso));
export const monthStart = (iso) => iso.slice(0, 8) + '01';
export const addMonths = (iso, n) => { const d = parseISO(iso); d.setDate(1); d.setMonth(d.getMonth() + n); return isoDate(d); };
export const daysInMonth = (iso) => { const d = parseISO(iso); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
export const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const nextWeekdayOnOrAfter = (iso, wd) => addDays(iso, (wd - weekdayIdx(iso) + 7) % 7);
export const dayOfYear = (iso) => { const d = parseISO(iso); return Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000); };

export function fmtDate(iso, style = 'short') {
  if (!iso) return '';
  const d = parseISO(iso);
  if (style === 'short') return `${d.getDate()} ${MONTHS_GEN[d.getMonth()].slice(0, 3)}`;
  if (style === 'dm') return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
  if (style === 'dmy') return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  if (style === 'long') return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
  if (style === 'full') return `${WEEKDAYS[weekdayIdx(iso)]}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
  if (style === 'wd') return `${WD_SHORT[weekdayIdx(iso)]}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()].slice(0, 3)}`;
  return iso;
}
export function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h) return `${h} ч ${m} мин`;
  if (m) return `${m} мин`;
  return `${s} с`;
}
export const fmtClock = (sec) => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600); return (h ? `${h}:` : '') + `${pad(Math.floor((sec % 3600) / 60))}:${pad(sec % 60)}`; };
export function fmtBytes(n) {
  if (n == null) return '';
  if (n < 1024) return n + ' Б';
  if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' КБ';
  if (n < 1073741824) return (n / 1048576).toFixed(1) + ' МБ';
  return (n / 1073741824).toFixed(2) + ' ГБ';
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const normName = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[\s,.;:()«»"']+/g, ' ').trim();
export const slotOfStart = (start) => SLOTS.find((s) => s.start === start)?.n ?? null;
export const slotTimes = (n) => SLOTS.find((s) => s.n === Number(n)) || null;
export const timeToMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const overlaps = (a, b) => timeToMin(a.start) < timeToMin(b.end) && timeToMin(b.start) < timeToMin(a.end);
export const sortBy = (arr, ...keys) => [...arr].sort((a, b) => { for (const k of keys) { const x = typeof k === 'function' ? k(a) : a[k], y = typeof k === 'function' ? k(b) : b[k]; if (x < y) return -1; if (x > y) return 1; } return 0; });

// Палитра цветов дисциплин: читается на обеих темах (цвет — только маркер, текст остаётся темным/светлым).
export const PALETTE = ['#9c4a3c', '#b5793a', '#a89040', '#6f8a4e', '#3f7f77', '#4a7390', '#6a5b9a', '#92567a', '#7d5a45', '#5c6b73', '#b0605a', '#7a8f2e'];
export const kindLabel = (k) => k || 'тип не указан';
