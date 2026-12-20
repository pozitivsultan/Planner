// Расчёты для главной, плана и статистики.
import { state, by, activeSemester, subjectName } from './store.js';
import { todayISO, addDays, weekStart, isoDate, sortBy } from './util.js';

export const weekRange = (iso = todayISO()) => [weekStart(iso), addDays(weekStart(iso), 6)];
export const sessionDate = (s) => isoDate(new Date(s.startedAt));
export const focusSeconds = (from, to, semId = null) => state.sessions.filter((s) => { const d = sessionDate(s); return d >= from && d <= to && (!semId || !s.semesterId || s.semesterId === semId); }).reduce((a, s) => a + (s.workSeconds || 0), 0);
export const semFocusSeconds = () => { const sem = activeSemester(); return state.sessions.filter((s) => !s.semesterId || s.semesterId === sem?.id).reduce((a, s) => a + (s.workSeconds || 0), 0); };
export const activeTasks = () => state.tasks.filter((t) => !t.semesterId || t.semesterId === activeSemester()?.id);

/** Будущие зачёты/экзамены: записи журнала без результата + дата в карточке дисциплины. */
export function upcomingExams(from = todayISO()) {
  const out = [], sem = activeSemester();
  for (const a of state.assessments) {
    const subj = by('subjects', a.subjectId);
    if (!subj || subj.semesterId !== sem?.id) continue;
    if (['exam', 'credit'].includes(a.type) && a.date >= from && !a.result) out.push({ date: a.date, title: `${a.type === 'exam' ? 'Экзамен' : 'Зачёт'}: ${a.title || subj.name}`, subjectId: a.subjectId, key: a.subjectId + a.date });
  }
  for (const s of state.subjects) if (s.semesterId === sem?.id && s.examDate && s.examDate >= from && !out.some((o) => o.key === s.id + s.examDate)) out.push({ date: s.examDate, title: `Зачёт/экзамен: ${s.name}`, subjectId: s.id, key: s.id + s.examDate });
  return sortBy(out, 'date');
}
export const examDatesSet = () => { const m = new Map(); for (const e of upcomingExams('0000-01-01')) (m.get(e.date) || m.set(e.date, []).get(e.date)).push(e); return m; };
