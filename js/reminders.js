// Напоминания. Доставка: проверка при открытии/возврате в приложение и раз в минуту, пока оно открыто.
// Системное уведомление показывается, если выдано разрешение; но надёжная доставка при закрытом приложении
// без push-сервера невозможна — поэтому все сработавшие напоминания также копятся во «Входящих».
import { state, getMeta, setMeta, subjectName, by } from './store.js';
import { parseISO, addDays, todayISO, pad, fmtDate, isoDate } from './util.js';

export const REMINDER_KINDS = [['same', 'В день события'], ['1', 'За 1 день'], ['3', 'За 3 дня'], ['7', 'За неделю'], ['custom', 'Своя дата и время']];

function fireTime(dueDate, spec, timeHM) {
  if (spec.kind === 'custom') return spec.at ? new Date(spec.at) : null;
  const off = spec.kind === 'same' ? 0 : Number(spec.kind);
  const d = parseISO(addDays(dueDate, -off));
  const [h, m] = timeHM.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}

/** Все напоминания, время которых уже наступило (без учёта уже показанных). */
export function dueReminders(now = new Date()) {
  const out = [], t = state.settings.reminderTime || '09:00';
  const today = todayISO();
  for (const task of state.tasks) {
    if (task.completed) continue;
    for (const spec of task.reminders || []) {
      if(!task.dueDate && spec.kind!=="custom") continue;
      const at = fireTime(task.dueDate, spec, t);
      if (at && at <= now && (spec.kind==="custom" || task.dueDate >= addDays(today, -1))) out.push({ key: `task:${task.id}:${spec.kind}:${spec.at || task.dueDate}`, title: 'Дедлайн: ' + task.title, body: `Срок — ${fmtDate(task.dueDate || isoDate(at), 'long')}`, at: at.toISOString() });
    }
  }
  for (const g of state.goals) {
    if (g.completed) continue;
    for (const spec of g.reminders || []) {
      if(!g.dueDate && spec.kind!=="custom") continue;
      const at = fireTime(g.dueDate, spec, t);
      if (at && at <= now && (spec.kind==="custom" || g.dueDate >= addDays(today, -1))) out.push({ key: `goal:${g.id}:${spec.kind}:${spec.at || g.dueDate}`, title: 'Цель: ' + g.title, body: `Срок — ${fmtDate(g.dueDate || isoDate(at), 'long')}`, at: at.toISOString() });
    }
  }
  // экзамены и зачёты: журнал + дата в карточке дисциплины
  const exams = [];
  for (const a of state.assessments) if (['exam', 'credit'].includes(a.type) && a.date && !a.result) exams.push({ id: a.id, date: a.date, title: (a.type === 'exam' ? 'Экзамен' : 'Зачёт') + ': ' + (a.title || subjectName(a.subjectId)), subj: a.subjectId });
  for (const s of state.subjects) if (s.examDate && by('semesters', s.semesterId)?.status !== 'archived') exams.push({ id: 's' + s.id, date: s.examDate, title: 'Зачёт/экзамен: ' + s.name, subj: s.id });
  for (const e of exams) for (const off of state.settings.examReminderDays || []) {
    const at = fireTime(e.date, { kind: off === 0 ? 'same' : String(off) }, t);
    if (at <= now && e.date >= addDays(today, -1)) out.push({ key: `exam:${e.id}:${off}:${e.date}`, title: e.title, body: off ? `Через ${off} дн. — ${fmtDate(e.date, 'long')}` : `Сегодня, ${fmtDate(e.date, 'long')}`, at: at.toISOString() });
  }
  // напоминание о резервной копии (если в приложении уже есть данные)
  const days = state.settings.backupReminderDays;
  const hasData = state.subjects.length || state.events.length || state.materials.length || state.tasks.length;
  const ref = state.settings.lastBackupAt || state.settings.firstRunAt;
  if (days > 0 && hasData && ref) {
    const since = Math.floor((now - new Date(ref)) / 86400000);
    if (since >= days) out.push({ key: `backup:${today}`, title: 'Пора сделать резервную копию', body: state.settings.lastBackupAt ? `Последняя копия — ${since} дн. назад. Настройки → Резервная копия.` : 'Копий ещё не было. Настройки → Резервная копия.', at: now.toISOString() });
  }
  return out;
}

export async function loadInbox() { return (await getMeta('inbox')) || []; }
export async function dismissInbox(key) { const l = (await loadInbox()).filter((x) => x.key !== key); await setMeta('inbox', l); return l; }
export async function clearInbox() { await setMeta('inbox', []); }

/** Добавляет новые сработавшие напоминания во «Входящие» и пытается показать уведомление. Возвращает новые. */
export async function checkReminders(now = new Date()) {
  const fired = new Set((await getMeta('fired')) || []);
  const inbox = await loadInbox();
  const fresh = dueReminders(now).filter((r) => !fired.has(r.key));
  if (!fresh.length) return [];
  for (const r of fresh) { fired.add(r.key); inbox.unshift({ ...r, seen: false }); }
  await setMeta('fired', [...fired].slice(-800));
  await setMeta('inbox', inbox.slice(0, 100));
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    for (const r of fresh.slice(0, 5)) {
      try {
        const reg = await navigator.serviceWorker?.getRegistration();
        if (reg?.showNotification) await reg.showNotification(r.title, { body: r.body, tag: r.key, icon: './icons/icon-192.png' });
        else new Notification(r.title, { body: r.body, tag: r.key });
      } catch (e) { console.warn('notification failed', e); }
    }
  }
  return fresh;
}
