// Состояние приложения в памяти + запись в IndexedDB после каждого изменения (автосохранение).
// Файлы лежат в IndexedDB как Blob; здесь хранятся только их метаданные.
import { openDB, getAll, getOne, commitOps, STORES, StorageError } from './db.js';
import { uid, nowISO, todayISO, normName, PALETTE, sortBy, addDays } from './util.js';
import { newSeriesEvents, isOpen } from './recurrence.js';

export const SCHEMA_VERSION = 1;
export const MEM_STORES = STORES.filter((s) => s !== 'blobs' && s !== 'settings' && s !== 'meta');
export const state = { settings: null };
for (const s of MEM_STORES) state[s] = [];
export let db = null;
const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const emit = () => listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } });

export const DEFAULT_SETTINGS = () => ({
  id: 'app', theme: 'dark', semesterId: null, reminderTime: '09:00', examReminderDays: [7, 1], backupReminderDays: 7,
  lastBackupAt: null, firstRunAt: nowISO(), focus: { work: 25, brk: 5, countdown: 45 }, calView: 'week', notifAsked: false,
});

/** Миграции данных между версиями схемы. data: { store: [records] }. */
export const MIGRATIONS = {
  1(data) { // 0 → 1: гарантируем наличие обязательных полей у записей старого формата
    for (const l of data.lectures || []) l.fileIds ||= [];
    for (const s of data.seminars || []) { s.fileIds ||= []; s.absent ??= false; s.grade ??= ''; }
    for (const a of data.assessments || []) { a.fileIds ||= []; a.result ??= ''; }
    for (const t of data.tasks || []) t.reminders ||= [];
    for (const g of data.goals || []) g.reminders ||= [];
    for (const s of data.subjects || []) { s.plannedLectureCount ??= 0; s.plannedSeminarCount ??= 0; s.teacher ??= ''; s.examDate ??= ''; }
    for (const e of data.events || []) { e.status ||= 'scheduled'; e.source ||= 'manual'; }
  },
};
export function migrateData(data, from) {
  for (let v = from + 1; v <= SCHEMA_VERSION; v++) MIGRATIONS[v]?.(data);
  return data;
}

export async function init(dbName) {
  db = await openDB(dbName);
  const data = {};
  for (const s of MEM_STORES) data[s] = await getAll(db, s);
  const metaSchema = await getOne(db, 'meta', 'schema');
  const from = metaSchema?.value ?? 0;
  if (from > SCHEMA_VERSION) throw new StorageError('Данные созданы более новой версией приложения. Обновите приложение.', 'newer');
  if (from < SCHEMA_VERSION) {
    migrateData(data, from);
    const ops = [];
    for (const s of MEM_STORES) for (const r of data[s]) ops.push(['put', s, r]);
    ops.push(['put', 'meta', { id: 'schema', value: SCHEMA_VERSION }]);
    await commitOps(db, ops);
  }
  for (const s of MEM_STORES) state[s] = data[s];
  let st = await getOne(db, 'settings', 'app');
  if (!st) { st = DEFAULT_SETTINGS(); await commitOps(db, [['put', 'settings', st]]); }
  state.settings = { ...DEFAULT_SETTINGS(), ...st, focus: { ...DEFAULT_SETTINGS().focus, ...(st.focus || {}) } };
  return state;
}

/** Перечитать всё из БД (после восстановления копии). */
export async function reload() {
  const data = {};
  for (const s of MEM_STORES) data[s] = await getAll(db, s);
  for (const s of MEM_STORES) state[s] = data[s];
  const st = await getOne(db, 'settings', 'app');
  state.settings = { ...DEFAULT_SETTINGS(), ...(st || {}), focus: { ...DEFAULT_SETTINGS().focus, ...(st?.focus || {}) } };
  emit();
}

/** Применить пачку операций атомарно. Память обновляется только после успешной записи. */
export async function commit(ops, { silent = false, history = !silent } = {}) {
  const stamp = nowISO();
  const prepared = ops.map((o) => {
    if (o[0] === 'put' && o[1] !== 'blobs' && o[1] !== 'meta') {
      const rec = { ...o[2] }; rec.createdAt ||= stamp; rec.updatedAt = stamp; return ['put', o[1], rec];
    }
    return o;
  });
  await commitOps(db, prepared, history);
  for (const [kind, store, arg] of prepared) {
    if (store === 'settings') { if (kind === 'put') state.settings = arg; continue; }
    if (!MEM_STORES.includes(store)) continue;
    const arr = state[store];
    if (kind === 'put') { const i = arr.findIndex((x) => x.id === arg.id); if (i >= 0) arr[i] = arg; else arr.push(arg); }
    else if (kind === 'del') { const i = arr.findIndex((x) => x.id === arg); if (i >= 0) arr.splice(i, 1); }
    else if (kind === 'clear') arr.length = 0;
  }
  if (!silent) emit();
}
export const put = async (store, rec) => { rec.id ||= uid(); await commit([['put', store, rec]]); return state[store].find((x) => x.id === rec.id) || rec; };
export const del = (store, id) => commit([['del', store, id]]);
export async function saveSettings(patch) { await commit([['put', 'settings', { ...state.settings, ...patch }]]); }
export const getMeta = async (id) => (await getOne(db, 'meta', id))?.value;
export const setMeta = (id, value) => commitOps(db, [['put', 'meta', { id, value }]]);

// ---------- Выборки ----------
export const by = (store, id) => state[store].find((x) => x.id === id);
export const activeSemester = () => by('semesters', state.settings.semesterId) || state.semesters.find((s) => s.status === 'active') || null;
export const semSubjects = (semId = activeSemester()?.id) => sortBy(state.subjects.filter((s) => s.semesterId === semId), (s) => s.name.toLowerCase());
export const subjectById = (id) => by('subjects', id);
export const subjectColor = (id) => by('subjects', id)?.color || '#8a7a68';
export const subjectName = (id) => by('subjects', id)?.name || 'Без дисциплины';

// ---------- Семестры ----------
export async function createSemester({ number, startDate = '', endDate = '' }) {
  number = Number(number);
  if (!Number.isInteger(number) || number < 1 || number > 20) throw new Error('Номер семестра — целое число от 1 до 20.');
  if (startDate && endDate && endDate < startDate) throw new Error('Дата окончания раньше даты начала.');
  if (state.semesters.some((s) => s.number === number && s.status !== 'archived')) throw new Error(`Семестр №${number} уже существует.`);
  const sem = { id: uid(), number, startDate, endDate, status: 'active', taskGoal: 0 };
  await commit([['put', 'semesters', sem], ['put', 'settings', { ...state.settings, semesterId: sem.id }]]);
  return sem;
}
export async function archiveSemester(id) {
  const s = by('semesters', id);
  await commit([['put', 'semesters', { ...s, status: 'archived', archivedAt: nowISO() }]]);
}

// ---------- Дисциплины, семинары, журнал ----------
const filledSeminar = (s) => !!(s.grade || s.absent || s.date || s.title || s.teacher || (s.fileIds && s.fileIds.length));

/** Приводит число слотов семинаров к n. Заполненные строки не удаляются. */
export function planSeminarSlots(subjectId, n) {
  const slots = state.seminars.filter((x) => x.subjectId === subjectId).sort((a, b) => a.number - b.number);
  const create = [], remove = [], blocked = [];
  const have = new Set(slots.map((s) => s.number));
  for (let i = 1; i <= n; i++) if (!have.has(i)) create.push(i);
  for (const s of slots) if (s.number > n) (filledSeminar(s) ? blocked : remove).push(s);
  const maxFilled = blocked.length ? Math.max(...blocked.map((s) => s.number)) : 0;
  return { create, remove, blocked, effective: Math.max(n, maxFilled) };
}
export function seminarOps(subjectId, n) {
  const plan = planSeminarSlots(subjectId, n);
  const ops = plan.create.map((number) => ['put', 'seminars', { id: uid(), subjectId, number, title: '', date: '', teacher: '', fileIds: [], grade: '', absent: false }]);
  for (const s of plan.remove) ops.push(['del', 'seminars', s.id]);
  return { ops, plan };
}
export async function saveSubject(data) {
  const name = String(data.name || '').trim();
  if (!name) throw new Error('Укажите название дисциплины.');
  const sem = activeSemester();
  if (!sem) throw new Error('Сначала создайте семестр.');
  const existing = data.id ? by('subjects', data.id) : null;
  if (state.subjects.some((s) => s.semesterId === (existing?.semesterId || sem.id) && s.id !== data.id && normName(s.name) === normName(name)))
    throw new Error('Дисциплина с таким названием уже есть в этом семестре.');
  const lc = Math.max(0, Math.min(999, Number(data.plannedLectureCount) || 0));
  const sc = Math.max(0, Math.min(999, Number(data.plannedSeminarCount) || 0));
  const rec = { ...(existing || { id: uid(), semesterId: sem.id }), name, teacher: String(data.teacher || '').trim(), color: data.color || existing?.color || PALETTE[state.subjects.length % PALETTE.length], examDate: data.examDate || '', plannedLectureCount: lc, plannedSeminarCount: sc };
  const { ops, plan } = seminarOps(rec.id, sc);
  rec.plannedSeminarCount = existing ? plan.effective : sc;
  await commit([['put', 'subjects', rec], ...ops]);
  return { subject: rec, plan };
}
export async function deleteSubject(id) {
  const fileIds = new Set();
  const ops = [];
  const take = (store, pred) => state[store].filter(pred).forEach((r) => { (r.fileIds || []).forEach((f) => fileIds.add(f)); if (r.fileId) fileIds.add(r.fileId); ops.push(['del', store, r.id]); });
  for (const st of ['topics', 'lectures', 'seminars', 'assessments', 'events', 'series', 'materials']) take(st, (r) => r.subjectId === id);
  for (const t of state.tasks.filter((t) => t.subjectId === id)) ops.push(['put', 'tasks', { ...t, subjectId: '' }]);
  for (const t of state.sessions.filter((t) => t.subjectId === id)) ops.push(['put', 'sessions', { ...t, subjectId: '' }]);
  for (const f of fileIds) { ops.push(['del', 'files', f]); ops.push(['del', 'blobs', f]); }
  ops.push(['del', 'subjects', id]);
  await commit(ops);
}

export const gradeNum = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 2 && n <= 5 ? n : null; };
/** Все оценки журнала дисциплины: семинары (не пропуски) + контрольные/тесты/коллоквиумы/зачёты/экзамены с числовой оценкой. */
export function gradeList(subjectId) {
  const g = [];
  for (const s of state.seminars) if (s.subjectId === subjectId && gradeNum(s.grade)) g.push({ date: s.date, v: gradeNum(s.grade), kind: 'seminar' });
  for (const a of state.assessments) if (a.subjectId === subjectId && gradeNum(a.result)) g.push({ date: a.date, v: gradeNum(a.result), kind: a.type });
  return g;
}
export function subjectAverage(subjectId) {
  const g = gradeList(subjectId);
  return g.length ? { avg: g.reduce((s, x) => s + x.v, 0) / g.length, count: g.length } : { avg: null, count: 0 };
}
export function journalStats(subject) {
  const slots = state.seminars.filter((s) => s.subjectId === subject.id);
  const today = todayISO();
  const held = slots.filter((s) => s.grade || s.absent || (s.date && s.date <= today)).length;
  return { planned: slots.length, held, remaining: slots.length - held, ...subjectAverage(subject.id) };
}
export const fmtAvg = (a) => (a == null ? '—' : a.toFixed(2).replace('.', ','));

// ---------- Файлы ----------
export async function addFileRecord(file, extra = {}) {
  const meta = { id: uid(), name: file.name || 'файл', type: file.type || 'application/octet-stream', size: file.size, ...extra };
  await commit([['put', 'files', meta], ['put', 'blobs', { id: meta.id, blob: file }]], { silent: true });
  return state.files.find((f) => f.id === meta.id);
}
export async function getBlob(id) { return (await getOne(db, 'blobs', id))?.blob || null; }
export const removeFileOps = (ids) => ids.flatMap((id) => [['del', 'files', id], ['del', 'blobs', id]]);
export async function removeFiles(ids) { await commit(removeFileOps(ids)); }

// ---------- Серии и события ----------
export const semesterEnd = (semId) => by('semesters', semId)?.endDate || '';
export async function ensureHorizon(untilISO) {
  const ops = [];
  for (const s of state.series) {
    const sem = by('semesters', s.semesterId);
    if (!sem || sem.status === 'archived') continue;
    const open = isOpen(s, sem.endDate);
    const cap = open ? addDays(s.firstDate, 400) : null;
    const until = open ? (untilISO > cap ? cap : untilISO) : untilISO;
    const existing = state.events.filter((e) => e.seriesId === s.id);
    const fresh = newSeriesEvents(s, existing, { until, semesterEnd: sem.endDate || null, makeId: uid });
    for (const e of fresh) ops.push(['put', 'events', e]);
  }
  if (ops.length) await commit(ops, { silent: true });
  return ops.length;
}
export async function createSeries(def,editId) {
  const s = { id: uid(), source: 'manual', ...(editId?by('series',editId):{}), ...def };
  const sem = by('semesters', s.semesterId);
  const evs = newSeriesEvents(s, [], { until: addDays(todayISO(), 120), semesterEnd: sem?.endDate || null, makeId: uid });
  const remove=editId?state.events.filter(e=>e.seriesId===editId).map(e=>['del','events',e.id]):[];
  await commit([...remove,['put', 'series', s], ...evs.map((e) => ['put', 'events', e])]);
  return { series: s, count: evs.length };
}
export async function deleteSeries(seriesId) {
  const ops = [['del', 'series', seriesId]];
  for (const e of state.events.filter((e) => e.seriesId === seriesId)) ops.push(['del', 'events', e.id]);
  await commit(ops);
}
export const eventsOn = (date, semId = activeSemester()?.id) => state.events.filter((e) => e.date === date && e.semesterId === semId).sort((a, b) => a.start.localeCompare(b.start));
export const eventsBetween = (from, to, semId = activeSemester()?.id) => state.events.filter((e) => e.date >= from && e.date <= to && e.semesterId === semId).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
