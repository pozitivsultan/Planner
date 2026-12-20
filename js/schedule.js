// Импорт расписания из JSON формата academic-planner-schedule: проверка → предпросмотр → применение → откат.
import { state, commit, by, activeSemester, saveSettings } from './store.js';
import * as S from './store.js';
import { uid, nowISO, todayISO, addDays, validISO, validTime, weekdayIdx, WEEKDAYS, normName, slotOfStart, overlaps, nextWeekdayOnOrAfter, PALETTE, sortBy } from './util.js';
import { newSeriesEvents } from './recurrence.js';

export class ImportError extends Error {}
export const FORMAT = 'academic-planner-schedule';
const UNSPEC = /^(не указан|не указано|—|-|)$/i;

export function parseScheduleText(text) {
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) { throw new ImportError('Файл не является корректным JSON: ' + e.message); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ImportError('Ожидался JSON-объект с полями format, version, events.');
  if (data.format !== FORMAT) throw new ImportError(`Неизвестный формат файла («${data.format ?? 'не указан'}»). Нужен «${FORMAT}».`);
  if (!Number.isInteger(data.version) || data.version < 1) throw new ImportError('Не указана версия формата.');
  if (data.version > 1) throw new ImportError(`Файл создан по более новой версии формата (${data.version}). Обновите приложение.`);
  for (const k of ['events', 'patterns', 'review']) if (data[k] != null && !Array.isArray(data[k])) throw new ImportError(`Поле «${k}» должно быть списком.`);
  if (data.semester != null && !Number.isInteger(data.semester)) throw new ImportError('Номер семестра должен быть целым числом.');
  return data;
}

const kindOf = (k) => (typeof k === 'string' && !UNSPEC.test(k.trim()) ? k.trim() : '');
function normEvent(e, label) {
  const reasons = [];
  if (!e || typeof e !== 'object') return { error: 'запись не является объектом' };
  const subject = String(e.subject || '').trim();
  if (!subject) reasons.push('нет названия дисциплины');
  if (!validISO(e.date)) reasons.push('некорректная дата');
  if (!validTime(e.start) || !validTime(e.end)) reasons.push('некорректное время начала/окончания');
  else if (e.start >= e.end) reasons.push('время окончания не позже начала');
  if (!reasons.length && e.day && e.day !== WEEKDAYS[weekdayIdx(e.date)]) reasons.push(`дата ${e.date} — это ${WEEKDAYS[weekdayIdx(e.date)].toLowerCase()}, а в записи указано «${e.day}»`);
  if (reasons.length) return { error: reasons.join('; ') };
  return { ev: { date: e.date, start: e.start, end: e.end, slot: slotOfStart(e.start), subject, kind: kindOf(e.kind), room: String(e.room || '').trim(), note: e.note ? String(e.note) : '', sourceCell: e.sourceCell || '', confidence: e.confidence || 'verified' } };
}
function normPattern(p) {
  const reasons = [];
  if (!p || typeof p !== 'object') return { error: 'запись не является объектом' };
  const subject = String(p.subject || '').trim();
  const wd = WEEKDAYS.indexOf(p.day);
  if (!subject) reasons.push('нет названия дисциплины');
  if (wd < 0) reasons.push('не указан день недели');
  if (!validTime(p.start) || !validTime(p.end) || p.start >= p.end) reasons.push('некорректное время');
  const repeat = p.repeat || 'weekly';
  if (!['weekly', 'biweekly'].includes(repeat)) reasons.push('неизвестная периодичность «' + repeat + '»');
  if (reasons.length) return { error: reasons.join('; ') };
  return { pat: { weekday: wd, day: p.day, start: p.start, end: p.end, slot: slotOfStart(p.start), subject, kind: kindOf(p.kind), room: String(p.room || '').trim(), repeat, note: p.note || '', sourceCell: p.sourceCell || '', confidence: p.confidence || 'verified' } };
}

/** Разбор файла в «чистые» списки + пункты для ручной проверки. */
export function validateSchedule(data) {
  const events = [], patterns = [], review = [], invalid = [];
  for (const [i, e] of (data.events || []).entries()) {
    const r = normEvent(e);
    if (r.error) { invalid.push({ raw: JSON.stringify(e)?.slice(0, 160), reason: `событие №${i + 1}: ${r.error}` }); continue; }
    if (r.ev.confidence !== 'verified') { review.push({ id: `auto-ev-${i}`, raw: `${r.ev.subject}, ${r.ev.date} ${r.ev.start}`, reason: `В файле отмечено как «${r.ev.confidence}» — требуется ручная проверка.`, candidateEvents: [r.ev], candidatePatterns: [], fromFile: true }); continue; }
    events.push(r.ev);
  }
  for (const [i, p] of (data.patterns || []).entries()) {
    const r = normPattern(p);
    if (r.error) { invalid.push({ raw: JSON.stringify(p)?.slice(0, 160), reason: `шаблон №${i + 1}: ${r.error}` }); continue; }
    if (!['grid', 'verified'].includes(r.pat.confidence)) { review.push({ id: `auto-pt-${i}`, raw: `${r.pat.subject}, ${r.pat.day} ${r.pat.start}`, reason: `В файле отмечено как «${r.pat.confidence}» — требуется ручная проверка.`, candidateEvents: [], candidatePatterns: [r.pat], fromFile: true }); continue; }
    patterns.push(r.pat);
  }
  for (const [i, rv] of (data.review || []).entries()) {
    const ce = [], cp = [];
    for (const e of rv.candidateEvents || []) { const r = normEvent({ ...e, confidence: 'verified' }); if (r.ev) ce.push(r.ev); else invalid.push({ raw: String(rv.raw || ''), reason: 'вариант в пункте проверки: ' + r.error }); }
    for (const p of rv.candidatePatterns || []) { const r = normPattern({ ...p, confidence: 'grid' }); if (r.pat) cp.push(r.pat); else invalid.push({ raw: String(rv.raw || ''), reason: 'вариант в пункте проверки: ' + r.error }); }
    review.push({ id: String(rv.id || `file-rv-${i}`), raw: String(rv.raw || ''), sourceCell: rv.sourceCell || '', reason: String(rv.reason || 'Требуется ручная проверка.'), candidateEvents: ce, candidatePatterns: cp, fromFile: true });
  }
  return { events, patterns, review, invalid };
}

const evKey = (semId, subj, date, start, kind) => [semId, normName(subj), date, start, normName(kind)].join('|');
const patKey = (semId, subj, wd, start, kind, repeat) => [semId, normName(subj), wd, start, normName(kind), repeat].join('|');

/** Предпросмотр: ничего не записывает. opts: {semesterId, mode:'add'|'replace', startDate, removeManual, accepted:Set(reviewId)} */
export function buildPreview(data, opts) {
  const v = validateSchedule(data);
  const sem = by('semesters', opts.semesterId);
  const mode = opts.mode || 'add';
  const warnings = [];
  if (data.semester != null && sem && data.semester !== sem.number) warnings.push(`Файл составлен для семестра №${data.semester}, а выбран семестр №${sem.number}.`);
  if (data.group && data.group !== '201') warnings.push(`В файле указана группа «${data.group}».`);
  // существующие записи (в режиме «заменить» — без тех, что будут удалены)
  const removedEv = mode === 'replace' ? state.events.filter((e) => e.semesterId === sem.id && (e.source === 'import' || opts.removeManual)) : [];
  const removedSr = mode === 'replace' ? state.series.filter((s) => s.semesterId === sem.id && (s.source === 'import' || opts.removeManual)) : [];
  const rmE = new Set(removedEv.map((e) => e.id)), rmS = new Set(removedSr.map((s) => s.id));
  const existing = state.events.filter((e) => e.semesterId === sem.id && !rmE.has(e.id));
  const existingSeries = state.series.filter((s) => s.semesterId === sem.id && !rmS.has(s.id));
  const subjName = (id) => S.subjectName(id);
  const haveEv = new Set(existing.map((e) => evKey(sem.id, subjName(e.subjectId), e.date, e.start, e.kind)));
  const haveSr = new Set(existingSeries.map((s) => patKey(sem.id, subjName(s.subjectId), s.weekday, s.start, s.kind, s.repeat)));

  const accepted = opts.accepted || new Set();
  const candEvents = [], candPats = [];
  for (const r of v.review) if (accepted.has(r.id)) { candEvents.push(...r.candidateEvents); candPats.push(...r.candidatePatterns); }
  const newEvents = [], duplicates = [];
  const seen = new Set(haveEv);
  for (const e of [...v.events, ...candEvents]) {
    const k = evKey(sem.id, e.subject, e.date, e.start, e.kind);
    if (seen.has(k)) duplicates.push(e); else { seen.add(k); newEvents.push(e); }
  }
  const startDate = opts.startDate && validISO(opts.startDate) ? opts.startDate : '';
  const patterns = [], dupPatterns = [];
  const seenP = new Set(haveSr);
  for (const p of [...v.patterns, ...candPats]) {
    const k = patKey(sem.id, p.subject, p.weekday, p.start, p.kind, p.repeat);
    if (seenP.has(k)) dupPatterns.push(p); else { seenP.add(k); patterns.push(p); }
  }
  const patternsPending = patterns.length > 0 && !startDate;
  // конфликты: пересечение по времени в один день у разных дисциплин
  const conflicts = [];
  const pool = existing.filter((e) => e.status !== 'cancelled').map((e) => ({ date: e.date, start: e.start, end: e.end, subject: subjName(e.subjectId) }));
  for (const e of newEvents) {
    for (const o of pool) if (o.date === e.date && overlaps(o, e) && normName(o.subject) !== normName(e.subject)) conflicts.push({ date: e.date, a: `${e.subject} ${e.start}`, b: `${o.subject} ${o.start}` });
    pool.push(e);
  }
  const dates = [...newEvents, ...duplicates].map((e) => e.date).sort();
  const perSubject = new Map();
  const bump = (name, key) => { const k = normName(name); const o = perSubject.get(k) || { name, events: 0, patterns: 0, exists: state.subjects.some((s) => s.semesterId === sem.id && normName(s.name) === k) }; o[key]++; perSubject.set(k, o); };
  newEvents.forEach((e) => bump(e.subject, 'events'));
  patterns.forEach((p) => bump(p.subject, 'patterns'));
  return {
    meta: { group: data.group || '', semester: data.semester ?? null, source: data.source || '', generatedAt: data.generatedAt || '', academicYear: data.academicYear || '', notes: Array.isArray(data.notes) ? data.notes.map(String) : [], generator: data.generator || '' },
    semester: sem, mode, startDate, range: dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null,
    subjects: [...perSubject.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    newEvents, duplicates, patterns, dupPatterns, patternsPending, review: v.review, invalid: v.invalid, conflicts, warnings,
    removedEvents: removedEv, removedSeries: removedSr, acceptedIds: [...accepted],
  };
}

export async function applyImport(preview, opts = {}) {
  const sem = preview.semester;
  const startDate = preview.startDate;
  const batchId = uid();
  const ops = [];
  // дисциплины
  const subjMap = new Map(state.subjects.filter((s) => s.semesterId === sem.id).map((s) => [normName(s.name), s]));
  const addedSubjects = [];
  let colorIdx = state.subjects.length;
  const subjectFor = (name) => {
    const k = normName(name);
    if (subjMap.has(k)) return subjMap.get(k);
    const s = { id: uid(), semesterId: sem.id, name, teacher: '', color: PALETTE[colorIdx++ % PALETTE.length], examDate: '', plannedLectureCount: 0, plannedSeminarCount: 0 };
    subjMap.set(k, s); addedSubjects.push(s.id); ops.push(['put', 'subjects', s]);
    return s;
  };
  for (const e of preview.removedEvents) ops.push(['del', 'events', e.id]);
  for (const s of preview.removedSeries) ops.push(['del', 'series', s.id]);
  // также удаляем события удаляемых серий, которых нет в removedEvents (на всякий случай)
  const addedEventIds = [], addedSeriesIds = [];
  for (const e of preview.newEvents) {
    const subj = subjectFor(e.subject);
    const rec = { id: uid(), semesterId: sem.id, subjectId: subj.id, date: e.date, slot: e.slot, start: e.start, end: e.end, kind: e.kind, room: e.room, seriesId: null, seriesIndex: null, origDate: e.date, status: 'scheduled', moved: false, source: 'import', importBatchId: batchId, note: e.note || '' };
    addedEventIds.push(rec.id); ops.push(['put', 'events', rec]);
  }
  if (!preview.patternsPending) {
    for (const p of preview.patterns) {
      const subj = subjectFor(p.subject);
      const series = { id: uid(), semesterId: sem.id, subjectId: subj.id, kind: p.kind, weekday: p.weekday, slot: p.slot, start: p.start, end: p.end, room: p.room, firstDate: nextWeekdayOnOrAfter(startDate, p.weekday), repeat: p.repeat, dates: [], count: null, endDate: null, source: 'import', importBatchId: batchId };
      addedSeriesIds.push(series.id); ops.push(['put', 'series', series]);
      for (const ev of newSeriesEvents(series, [], { until: addDays(todayISO(), 120), semesterEnd: sem.endDate || null, makeId: uid })) { ev.note = p.note || ''; ops.push(['put', 'events', ev]); }
    }
  }
  const batch = { id: batchId, importedAt: nowISO(), source: preview.meta.source, generatedAt: preview.meta.generatedAt, group: preview.meta.group, fileSemester: preview.meta.semester, semesterId: sem.id, mode: preview.mode, addedEventIds, addedSeriesIds, addedSubjectIds: addedSubjects, removedEvents: preview.removedEvents, removedSeries: preview.removedSeries, undone: false, summary: { events: addedEventIds.length, series: addedSeriesIds.length, duplicates: preview.duplicates.length, subjects: addedSubjects.length } };
  ops.push(['put', 'importLog', batch]);
  if (opts.saveStartDate && startDate && !sem.startDate) ops.push(['put', 'semesters', { ...sem, startDate }]);
  await commit(ops);
  return batch;
}

export const lastImport = () => sortBy(state.importLog.filter((b) => !b.undone), (b) => b.importedAt).pop() || null;

export async function undoLastImport() {
  const b = lastImport();
  if (!b) throw new Error('Нет импорта, который можно откатить.');
  const ops = [];
  const addedS = new Set(b.addedSeriesIds);
  for (const e of state.events) if (e.importBatchId === b.id || addedS.has(e.seriesId)) ops.push(['del', 'events', e.id]);
  for (const id of b.addedSeriesIds) ops.push(['del', 'series', id]);
  for (const s of b.removedSeries) ops.push(['put', 'series', s]);
  for (const e of b.removedEvents) ops.push(['put', 'events', e]);
  // добавленные дисциплины удаляем, только если на них больше ничего не ссылается
  for (const id of b.addedSubjectIds) {
    const used = ['seminars', 'assessments', 'topics', 'lectures', 'materials', 'tasks', 'sessions'].some((st) => state[st].some((r) => r.subjectId === id && !(st === 'seminars' && !r.grade && !r.date && !r.title && !r.absent)))
      || state.events.some((e) => e.subjectId === id && e.importBatchId !== b.id && !addedS.has(e.seriesId)) || state.series.some((s) => s.subjectId === id && !addedS.has(s.id));
    if (!used) { ops.push(['del', 'subjects', id]); for (const r of state.seminars.filter((x) => x.subjectId === id)) ops.push(['del', 'seminars', r.id]); }
  }
  ops.push(['put', 'importLog', { ...b, undone: true, undoneAt: nowISO() }]);
  await commit(ops);
  return b;
}
