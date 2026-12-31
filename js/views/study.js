import {campusLink} from "../campus.js";
import { routes, act, href, rerender, parseHash, theme } from '../core.js';
import { state, by, activeSemester, semSubjects, subjectById, put, del, commit, saveSubject, deleteSubject, journalStats, subjectAverage, fmtAvg, removeFileOps, planSeminarSlots } from '../store.js';
import { esc, todayISO, fmtDate, sortBy, uid, validISO, normName } from '../util.js';
import { icon, mark, emptyState, sheet, fld, inp, selectHtml, chips, swatches, confirmDialog, toast, mountAttach, attachHtml, finalizeAttach, fileLinks, subjectOptions } from '../ui.js';
import { taskSheet, toggleTask } from './shared.js';
import { seriesSheet } from './plan.js';
import { activeTasks } from '../calc.js';

export const TYPE_LABEL = { seminar: 'Семинар', colloquium: 'Коллоквиум', control: 'Контрольная', test: 'Тест', credit: 'Зачёт', exam: 'Экзамен' };
const TEST_TYPES = ['colloquium', 'control', 'test'], EXAM_TYPES = ['credit', 'exam'];
const STATUS = { notStarted: 'Не начато', inProgress: 'В процессе', studied: 'Изучено' };
const NEXT = { notStarted: 'inProgress', inProgress: 'studied', studied: 'notStarted' };
const SUBTABS = [['overview', 'Обзор'], ['topics', 'Темы'], ['lectures', 'Лекции'], ['seminars', 'Семинары'], ['tests', 'Тесты и контрольные'], ['exams', 'Зачёты и экзамены'], ['journal', 'Журнал']];
const GRADES = [['', '—'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']];

export const gradeEl = (v, absent = false) => v ? `<span class="grade ${v === '2' ? 'g2' : ''} ${/^\d$/.test(v) ? '' : 'w'}">${esc(v)}</span>${absent ? ' <span class="badge">н</span>' : ''}` : absent ? '<span class="grade n" title="Пропуск">н</span>' : '<span class="muted">—</span>';
const noSem = (title) => ({ title, tab: 'study', html: emptyState('Сначала создайте семестр на главной странице.') });

routes.study = (parts) => {
  const sem = activeSemester();
  if (!sem) return noSem('Учёба');
  const [, sub, id, tab] = ['study', ...parts.slice(1)];
  if (!sub) return studyHome();
  if (sub === 'journal') return id ? subjectScreen(id, 'journal', true) : journalOverview();
  if (sub === 'tasks') return tasksScreen();
  if (sub === 'subject') return subjectScreen(id, tab || 'overview', false);
  return studyHome();
};

function studyHome() {
  const subs = semSubjects();
  const th = theme();
  const tile = (img, label, to) => `<a class="tile" href="${to}">${icon(img)}${label}</a>`;
  return { title: 'Учёба', tab: 'study', html: `<div class="tiles campus">${tile('study', 'Журнал', href(['study', 'journal']))}${tile('folder','Файлы',href(['library']))}${tile('goals','Цели',href(['goals']))}${tile('stats', 'Статистика', href(['stats']))}${tile('timer', 'Фокус', href(['focus']))}</div>
    ${campusLink()}<section class="card"><div class="hd"><h2>Дисциплины</h2><button class="more" data-act="subject-new">+ Добавить</button></div>${subs.length ? subs.map((s) => { const a = subjectAverage(s.id); return `<a class="item" href="${href(['study', 'subject', s.id])}">${mark(s.color, true)}<div class="grow"><div class="t">${esc(s.name)}</div><div class="s">${esc(s.teacher || 'преподаватель не указан')}${s.examDate ? ' · зачёт/экзамен ' + esc(fmtDate(s.examDate, 'short')) : ''}</div></div>${a.avg != null ? `<span class="badge">ср. ${fmtAvg(a.avg)}</span>` : ''}</a>`; }).join('') : emptyState('<b>Дисциплин пока нет.</b> Добавьте первую кнопкой выше или импортируйте расписание: «Настройки → Импорт расписания».')}</section>` };
}

// ---------- журнал: обзор ----------
function journalOverview() {
  const subs = semSubjects();
  return { title: 'Журнал', back: href(['study']), tab: 'study', html: `<p class="muted small">Выберите дисциплину, чтобы открыть её журнал.</p><section class="card">${subs.length ? subs.map((s) => { const st = journalStats(s); return `<a class="item" href="${href(['study', 'journal', s.id])}">${mark(s.color, true)}<div class="grow"><div class="t">${esc(s.name)}</div><div class="s">Занятий: ${st.planned} · проведено ${st.held} · осталось ${st.remaining}</div></div><span class="badge">ср. ${fmtAvg(st.avg)}</span></a>`; }).join('') : emptyState('Нет дисциплин. Добавьте их в «Учёбе».')}</section>` };
}

// ---------- карточка дисциплины ----------
function subjectScreen(id, tab, fromJournal) {
  const s = subjectById(id);
  if (!s) return { title: 'Учёба', back: href(['study']), tab: 'study', html: emptyState('Дисциплина не найдена — возможно, она удалена.') };
  const link = (t) => (fromJournal ? href(['study', 'journal', id]) : href(['study', 'subject', id, t]));
  const tabs = fromJournal ? '' : `<nav class="tabs" aria-label="Разделы дисциплины">${SUBTABS.map(([t, l]) => `<a href="${link(t)}" ${t === tab ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
  const head = `<div class="row" style="margin-bottom:12px">${mark(s.color, true)}<div class="grow"><h2>${esc(s.name)}</h2><div class="muted small">${esc(s.teacher || 'Преподаватель не указан')}</div></div></div>`;
  const body = { overview, topics, lectures, seminars, tests, exams, journal }[tab]?.(s) ?? '';
  return { title: fromJournal ? 'Журнал' : 'Дисциплина', back: fromJournal ? href(['study', 'journal']) : href(['study']), tab: 'study', html: head + tabs + body };
}
const addBtn = (a, label, extra = '') => `<div class="fab-row"><button class="btn primary" data-act="${a}" ${extra}>${icon('plus', 'sm')} ${label}</button></div>`;

function overview(s) {
  const st = journalStats(s), lec = state.lectures.filter((l) => l.subjectId === s.id).length;
  const topics = state.topics.filter((t) => t.subjectId === s.id);
  return `<div class="card"><div class="metrics"><div><b>${lec}${s.plannedLectureCount ? `<small style="font-size:14px">/${s.plannedLectureCount}</small>` : ''}</b><span>лекций записано</span></div><div><b>${st.held}<small style="font-size:14px">/${st.planned}</small></b><span>семинаров проведено</span></div><div><b>${fmtAvg(st.avg)}</b><span>средний балл</span></div></div></div>
  <div class="card"><div class="stack"><div class="small"><span class="muted">Зачёт или экзамен:</span> ${s.examDate ? esc(fmtDate(s.examDate, 'long')) : 'дата не указана'}</div>
  <div class="small"><span class="muted">План для календаря:</span> лекций — ${s.plannedLectureCount || 0}, семинаров — ${s.plannedSeminarCount || 0}</div>
  <div class="small"><span class="muted">Тем:</span> ${topics.length} (изучено ${topics.filter((t) => t.status === 'studied').length})</div></div></div>
  <div class="btns"><button class="btn" data-act="subject-edit" data-id="${s.id}">${icon('edit', 'sm')} Изменить</button><button class="btn" data-act="series-new" data-subject="${s.id}" data-kind="Лекция">Цикл лекций</button><button class="btn" data-act="series-new" data-subject="${s.id}" data-kind="Семинар">Цикл семинаров</button><a class="btn" href="${href(['study', 'journal', s.id])}">Открыть журнал</a></div>`;
}

// ---------- темы ----------
function topics(s) {
  const list = state.topics.filter((t) => t.subjectId === s.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return `${list.length ? `<div class="card">${list.map((t) => `<div class="item"><button class="grow" style="text-align:left;background:none;border:0;padding:0;cursor:pointer" data-act="topic-edit" data-id="${t.id}"><span class="t">${esc(t.title)}</span></button><button class="topic-status ${t.status === 'inProgress' ? 's1' : t.status === 'studied' ? 's2' : ''}" data-act="topic-cycle" data-id="${t.id}" aria-label="Статус темы: ${STATUS[t.status]}">${STATUS[t.status]}</button></div>`).join('')}</div>` : emptyState('Тем пока нет. Добавьте список тем — у каждой три статуса: не начато, в процессе, изучено.')}${addBtn('topic-add', 'Добавить темы', `data-subject="${s.id}"`)}`;
}
act['topic-cycle'] = async (el) => { const t = by('topics', el.dataset.id); await put('topics', { ...t, status: NEXT[t.status] }); };
act['topic-add'] = (el) => sheet({ title: 'Новые темы', body: fld('Темы — каждая с новой строки', '<textarea name="titles" rows="6" required placeholder="Строение клетки\nТкани"></textarea>'), submitText: 'Добавить',
  onSubmit: async (f, d) => { const lines = d.titles.split('\n').map((x) => x.trim()).filter(Boolean); if (!lines.length) throw new Error('Введите хотя бы одну тему.'); const base = state.topics.filter((t) => t.subjectId === el.dataset.subject).length; await commit(lines.map((title, i) => ['put', 'topics', { id: uid(), subjectId: el.dataset.subject, title, status: 'notStarted', order: base + i }])); toast(`Добавлено тем: ${lines.length}`); } });
act['topic-edit'] = (el) => { const t = by('topics', el.dataset.id); sheet({ title: 'Тема', body: `${fld('Название', inp('title', t.title, 'type="text" required maxlength="300"'))}<div class="fld"><span>Статус</span><div class="status">${Object.entries(STATUS).map(([k, v]) => `<label><input type="radio" name="status" value="${k}" ${t.status === k ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div></div><button type="button" class="btn danger block" data-del>Удалить тему</button>`,
  onMount: (e, r) => e.querySelector('[data-del]').addEventListener('click', async () => { if (await confirmDialog('Удалить тему?', { danger: true, okText: 'Удалить' })) { await del('topics', t.id); r.close(); } }),
  onSubmit: async (f, d) => { if (!d.title.trim()) throw new Error('Введите название.'); await put('topics', { ...t, title: d.title.trim(), status: d.status }); } }); };

// ---------- лекции ----------
function lectures(s) {
  const list = sortBy(state.lectures.filter((l) => l.subjectId === s.id), (l) => l.date || '9999', (l) => l.title);
  return `${s.plannedLectureCount ? `<p class="muted small">Записано ${list.length} из ${s.plannedLectureCount} запланированных.</p>` : ''}${list.length ? `<div class="card">${list.map((l) => `<div class="item"><button class="grow" style="text-align:left;background:none;border:0;padding:0;cursor:pointer" data-act="lecture-edit" data-id="${l.id}"><div class="t">${esc(l.title)}</div><div class="s">${l.date ? esc(fmtDate(l.date, 'dmy')) : 'дата не указана'}${l.fileIds.length ? ` · файлов: ${l.fileIds.length}` : ''}</div></button></div>${l.fileIds.length ? `<div style="padding:0 0 6px">${fileLinks(l.fileIds)}</div>` : ''}`).join('')}</div>` : emptyState('Лекций пока нет. Добавьте название, дату и при необходимости файл лекции.')}${addBtn('lecture-add', 'Добавить лекцию', `data-subject="${s.id}"`)}`;
}
act['lecture-add'] = (el) => lectureSheet(null, el.dataset.subject);
act['lecture-edit'] = (el) => lectureSheet(el.dataset.id);
function lectureSheet(id, subjectId) {
  const l = id ? by('lectures', id) : null; let ctl;
  sheet({ title: l ? 'Лекция' : 'Новая лекция', body: `${fld('Название лекции', inp('title', l?.title || '', 'type="text" required maxlength="300"'))}${fld('Дата проведения', inp('date', l?.date || '', 'type="date"'))}${attachHtml()}${l ? '<button type="button" class="btn danger block" data-del>Удалить лекцию</button>' : ''}`,
    onMount: (el, r) => { ctl = mountAttach(el, l?.fileIds || []); el.querySelector('[data-del]')?.addEventListener('click', async () => { if (await confirmDialog('Удалить лекцию вместе с прикреплёнными файлами?', { danger: true, okText: 'Удалить' })) { await commit([['del', 'lectures', l.id], ...removeFileOps(l.fileIds)]); r.close(); toast('Лекция удалена'); } }); },
    onSubmit: async (f, d) => { if (!d.title.trim()) throw new Error('Введите название лекции.'); if (d.date && !validISO(d.date)) throw new Error('Некорректная дата.'); const a = await finalizeAttach(ctl); await commit([['put', 'lectures', { ...(l || { id: uid(), subjectId }), title: d.title.trim(), date: d.date || '', fileIds: a.ids }], ...a.removeOps]); toast('Лекция сохранена'); } });
}

// ---------- семинары ----------
function seminars(s) {
  const list = state.seminars.filter((x) => x.subjectId === s.id).sort((a, b) => a.number - b.number);
  return `${list.length ? `<div class="card">${list.map((x) => `<div class="item"><button class="grow" style="text-align:left;background:none;border:0;padding:0;cursor:pointer" data-act="seminar" data-id="${x.id}"><div class="t">№${x.number}${x.title ? ' · ' + esc(x.title) : ''}</div><div class="s">${x.date ? esc(fmtDate(x.date, 'dmy')) : 'дата не указана'}${x.teacher ? ' · ' + esc(x.teacher) : ''}${x.fileIds.length ? ` · файлов: ${x.fileIds.length}` : ''}</div></button>${gradeEl(x.grade, x.absent)}</div>${x.fileIds.length ? `<div style="padding:0 0 6px">${fileLinks(x.fileIds)}</div>` : ''}`).join('')}</div>` : emptyState('Семинаров нет. Укажите их число в карточке дисциплины или в журнале — появятся пронумерованные строки.')}<div class="btns"><button class="btn" data-act="seminar-count" data-subject="${s.id}">Изменить число семинаров</button></div>`;
}
act.seminar = (el) => seminarSheet(el.dataset.id);
function seminarSheet(id) {
  const x = by('seminars', id), s = subjectById(x.subjectId); let ctl;
  sheet({ title: `${s.name}: семинар №${x.number}`, body: `${fld('Название семинара (необязательно)', inp('title', x.title, 'type="text" maxlength="300"'))}${fld('Дата проведения', inp('date', x.date, 'type="date"'))}${fld('Преподаватель', inp('teacher', x.teacher || s.teacher || '', 'type="text" maxlength="120"'))}<div class="fld"><span>Оценка</span>${chips('grade', GRADES, x.grade)}</div><label class="check"><input type="checkbox" name="absent" ${x.absent ? 'checked' : ''}> Пропуск (неявка) — оценка не заменяется</label>${attachHtml()}`,
    onMount: (el) => { ctl = mountAttach(el, x.fileIds); },
    onSubmit: async (f, d) => { if (d.date && !validISO(d.date)) throw new Error('Некорректная дата.'); const a = await finalizeAttach(ctl); await commit([['put', 'seminars', { ...x, title: d.title.trim(), date: d.date || '', teacher: d.teacher.trim(), grade: d.grade || '', absent: !!d.absent, fileIds: a.ids }], ...a.removeOps]); toast('Сохранено'); } });
}
act['seminar-count'] = (el) => {
  const s = subjectById(el.dataset.subject);
  sheet({ title: 'Число семинаров', body: `<p class="muted small">Число задаётся отдельно для каждой дисциплины. Уже заполненные строки не удаляются.</p>${fld(`«${esc(s.name)}» — семинаров`, inp('n', s.plannedSeminarCount || 0, 'type="number" min="0" max="999" inputmode="numeric" required'))}`,
    onSubmit: async (f, d) => { const n = Number(d.n); if (!Number.isInteger(n) || n < 0 || n > 999) throw new Error('Введите целое число от 0 до 999.'); const { subject, plan } = await saveSubject({ ...s, plannedSeminarCount: n }); toast(plan.blocked.length ? `Оставлено ${subject.plannedSeminarCount}: строки №${plan.blocked.map((b) => b.number).join(', ')} уже заполнены` : `Семинаров в журнале: ${subject.plannedSeminarCount}`, plan.blocked.length > 0); } });
};

// ---------- контрольные / зачёты ----------
function assessList(s, types, empty, addLabel) {
  const list = sortBy(state.assessments.filter((a) => a.subjectId === s.id && types.includes(a.type)), (a) => a.date || '9999');
  return `${list.length ? `<div class="card">${list.map((a) => `<div class="item"><button class="grow" style="text-align:left;background:none;border:0;padding:0;cursor:pointer" data-act="assess-edit" data-id="${a.id}"><div class="t">${esc(a.title || TYPE_LABEL[a.type])}</div><div class="s">${TYPE_LABEL[a.type]} · ${a.date ? esc(fmtDate(a.date, 'dmy')) : 'дата не указана'}${a.fileIds.length ? ` · файлов: ${a.fileIds.length}` : ''}</div></button>${gradeEl(a.result)}</div>${a.fileIds.length ? `<div style="padding:0 0 6px">${fileLinks(a.fileIds)}</div>` : ''}`).join('')}</div>` : emptyState(empty)}${addBtn('assess-add', addLabel, `data-subject="${s.id}" data-types="${types.join(',')}"`)}`;
}
const tests = (s) => assessList(s, TEST_TYPES, 'Записей нет. Добавьте тест, контрольную или коллоквиум: темы, дату и оценку.', 'Добавить работу');
const exams = (s) => assessList(s, EXAM_TYPES, 'Зачётов и экзаменов пока нет. Добавьте запись с датой — приложение напомнит о ней.', 'Добавить зачёт или экзамен');
act['assess-add'] = (el) => assessSheet(null, el.dataset.subject, el.dataset.types.split(','));
act['assess-edit'] = (el) => { const a = by('assessments', el.dataset.id); assessSheet(a.id, a.subjectId, TEST_TYPES.includes(a.type) ? TEST_TYPES : EXAM_TYPES); };
function resultOptions(type) { return [['', '—'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ...(EXAM_TYPES.includes(type) ? [['зачёт', 'зачёт'], ['незачёт', 'незачёт']] : [])]; }
function assessSheet(id, subjectId, types) {
  const a = id ? by('assessments', id) : null; let ctl;
  const type = a?.type || types[0];
  sheet({ title: a ? TYPE_LABEL[a.type] : 'Новая запись', body: `${types.length > 1 ? `<div class="fld"><span>Вид</span>${chips('type', types.map((t) => [t, TYPE_LABEL[t]]), type)}</div>` : `<input type="hidden" name="type" value="${type}">`}${fld(types === EXAM_TYPES || EXAM_TYPES.includes(type) ? 'Название (необязательно)' : 'Тема или темы работы', inp('title', a?.title || '', 'type="text" maxlength="400"'))}${fld('Дата проведения', inp('date', a?.date || '', 'type="date"'))}<div class="fld"><span>Результат</span>${chips('result', resultOptions(type), a?.result || '')}</div>${attachHtml()}<div class="hint" style="margin:-6px 0 10px">Файл с заданием — по желанию.</div>${a ? '<button type="button" class="btn danger block" data-del>Удалить запись</button>' : ''}`,
    onMount: (el, r) => { ctl = mountAttach(el, a?.fileIds || []); el.querySelector('[data-del]')?.addEventListener('click', async () => { if (await confirmDialog('Удалить запись вместе с файлами?', { danger: true, okText: 'Удалить' })) { await commit([['del', 'assessments', a.id], ...removeFileOps(a.fileIds)]); r.close(); toast('Запись удалена'); } }); },
    onSubmit: async (f, d) => { if (d.date && !validISO(d.date)) throw new Error('Некорректная дата.'); const t = d.type || type; if (!TEST_TYPES.includes(t) && !EXAM_TYPES.includes(t)) throw new Error('Выберите вид.'); if (!TEST_TYPES.includes(t) && !['', '2', '3', '4', '5', 'зачёт', 'незачёт'].includes(d.result || '')) throw new Error('Некорректный результат.'); if (TEST_TYPES.includes(t) && !(d.title || '').trim()) throw new Error('Укажите тему или темы работы.'); const fa = await finalizeAttach(ctl); await commit([['put', 'assessments', { ...(a || { id: uid(), subjectId }), type: t, title: d.title.trim(), date: d.date || '', result: d.result || '', fileIds: fa.ids }], ...fa.removeOps]); toast('Запись сохранена'); } });
}

// ---------- журнал ----------
function journal(s) {
  const st = journalStats(s);
  const slots = state.seminars.filter((x) => x.subjectId === s.id).sort((a, b) => a.number - b.number);
  const ass = sortBy(state.assessments.filter((a) => a.subjectId === s.id), (a) => a.date || '9999');
  return `<section class="card"><div class="row sp"><div><div class="muted small">Средний балл</div><div class="avg">${fmtAvg(st.avg)}</div><div class="muted tiny">по ${st.count} оценк${st.count % 10 === 1 && st.count !== 11 ? 'е' : 'ам'}</div></div>
    <div class="metrics" style="grid-template-columns:repeat(3,70px)"><div><b>${st.planned}</b><span>всего</span></div><div><b>${st.held}</b><span>проведено</span></div><div><b>${st.remaining}</b><span>осталось</span></div></div></div></section>
  <div class="btns" style="margin-bottom:12px"><button class="btn primary" data-act="journal-add" data-subject="${s.id}">${icon('plus', 'sm')} Добавить запись</button><button class="btn" data-act="seminar-count" data-subject="${s.id}">Число занятий: ${st.planned}</button><button class="btn" data-act="journal-dates" data-subject="${s.id}">Даты из календаря</button></div>
  <section class="card"><h2>Семинарские занятия</h2>${slots.length ? `<div class="table-wrap"><table class="reg"><thead><tr><th>№</th><th>Дата</th><th style="text-align:center">Оценка</th></tr></thead><tbody>${slots.map((x) => `<tr class="rowbtn" data-act="seminar" data-id="${x.id}"><td class="no">${x.number}</td><td class="dt">${x.date ? esc(fmtDate(x.date, 'dmy')) : '<span class="muted">дата не указана</span>'}${x.title ? `<div class="s muted tiny">${esc(x.title)}</div>` : ''}</td><td class="gr">${gradeEl(x.grade, x.absent)}</td></tr>`).join('')}</tbody></table></div>` : emptyState('Строк пока нет. Нажмите «Число занятий» и укажите, сколько семинаров у этой дисциплины.')}</section>
  <section class="card"><h2>Коллоквиумы, контрольные, тесты, зачёты и экзамены</h2>${ass.length ? `<div class="table-wrap"><table class="reg"><thead><tr><th>Вид</th><th>Дата</th><th style="text-align:center">Результат</th></tr></thead><tbody>${ass.map((a) => `<tr class="rowbtn" data-act="assess-edit" data-id="${a.id}"><td class="dt" style="padding-right:6px"><b>${TYPE_LABEL[a.type]}</b>${a.title ? `<div class="s muted tiny">${esc(a.title)}</div>` : ''}</td><td class="dt">${a.date ? esc(fmtDate(a.date, 'dmy')) : '—'}</td><td class="gr">${gradeEl(a.result)}</td></tr>`).join('')}</tbody></table></div>` : emptyState('Записей нет. Добавьте коллоквиум, контрольную, тест, зачёт или экзамен.')}</section>`;
}
act['journal-add'] = (el) => {
  const s = subjectById(el.dataset.subject);
  const slots = state.seminars.filter((x) => x.subjectId === s.id).sort((a, b) => a.number - b.number);
  const firstEmpty = slots.find((x) => !x.grade && !x.absent) || null;
  let ctl;
  sheet({ title: `Журнал: ${s.name}`, body: `<div class="fld"><span>Тип записи</span>${chips('type', Object.entries(TYPE_LABEL), 'seminar')}</div>
    <div data-for="seminar">${fld('Номер семинара', selectHtml('number', [...slots.map((x) => [x.number, `№${x.number}${x.grade || x.absent ? ' · заполнен' : ''}${x.date ? ' · ' + fmtDate(x.date, 'dm') : ''}`]), ['new', `+ новый №${slots.length + 1}`]], firstEmpty ? firstEmpty.number : 'new'))}<label class="check"><input type="checkbox" name="absent"> Пропуск (неявка)</label></div>
    <div data-for="other" class="hidden">${fld('Тема или название', inp('title', '', 'type="text" maxlength="400"'))}</div>
    ${fld('Дата', inp('date', todayISO(), 'type="date"'))}<div class="fld"><span>Оценка</span><div data-res></div></div>${attachHtml()}`,
    onMount: (el) => { ctl = mountAttach(el, []); const typeEls = el.querySelectorAll('[name=type]'); const resBox = el.querySelector('[data-res]');
      const upd = () => { const t = el.querySelector('[name=type]:checked').value; el.querySelector('[data-for=seminar]').classList.toggle('hidden', t !== 'seminar'); el.querySelector('[data-for=other]').classList.toggle('hidden', t === 'seminar'); resBox.innerHTML = chips('result', resultOptions(t), ''); };
      typeEls.forEach((e) => e.addEventListener('change', upd)); upd(); },
    onSubmit: async (f, d) => {
      if (d.date && !validISO(d.date)) throw new Error('Некорректная дата.');
      if (d.type !== 'seminar' && TEST_TYPES.includes(d.type) && !(d.title || '').trim()) throw new Error('Укажите тему или темы работы.');
      const fa = await finalizeAttach(ctl);
      if (d.type === 'seminar') {
        const ops = [];
        let rec;
        if (d.number === 'new') { rec = { id: uid(), subjectId: s.id, number: slots.length + 1, title: '', date: '', teacher: '', fileIds: [], grade: '', absent: false }; ops.push(['put', 'subjects', { ...s, plannedSeminarCount: Math.max(s.plannedSeminarCount || 0, rec.number) }]); }
        else rec = slots.find((x) => String(x.number) === d.number);
        ops.push(['put', 'seminars', { ...rec, date: d.date || rec.date, grade: d.result || rec.grade, absent: !!d.absent, fileIds: [...rec.fileIds, ...fa.ids] }]);
        await commit(ops);
      } else {
        if (TEST_TYPES.includes(d.type) && !(d.title || '').trim()) throw new Error('Укажите тему или темы работы.');
        await commit([['put', 'assessments', { id: uid(), subjectId: s.id, type: d.type, title: (d.title || '').trim(), date: d.date || '', result: d.result || '', fileIds: fa.ids }]]);
      }
      toast('Запись добавлена в журнал');
    } });
};
act['journal-dates'] = async (el) => {
  const s = subjectById(el.dataset.subject);
  const used = new Set(state.seminars.filter((x) => x.subjectId === s.id && x.date).map((x) => x.date));
  const evs = sortBy(state.events.filter((e) => e.subjectId === s.id && e.status !== 'cancelled' && /семинар/i.test(e.kind) && !used.has(e.date)), 'date');
  const empty = state.seminars.filter((x) => x.subjectId === s.id && !x.date).sort((a, b) => a.number - b.number);
  if (!evs.length) return toast('В календаре нет занятий типа «Семинар», даты которых можно подставить.', true);
  const n = Math.min(evs.length, empty.length);
  if (!n) return toast('Нет строк без даты.', true);
  await commit(empty.slice(0, n).map((x, i) => ['put', 'seminars', { ...x, date: evs[i].date }]));
  toast(`Подставлено дат: ${n}. Оценки не затронуты.`);
};

// ---------- дисциплины ----------
act['subject-new'] = () => subjectSheet();
act['subject-edit'] = (el) => subjectSheet(el.dataset.id);
function subjectSheet(id) {
  const s = id ? subjectById(id) : null;
  sheet({ title: s ? 'Дисциплина' : 'Новая дисциплина', body: `${fld('Название', inp('name', s?.name || '', 'type="text" required maxlength="200"'))}${fld('Преподаватель', inp('teacher', s?.teacher || '', 'type="text" maxlength="120"'))}<div class="fld"><span>Цвет дисциплины</span>${swatches('color', s?.color)}</div>${fld('Дата зачёта или экзамена (необязательно)', inp('examDate', s?.examDate || '', 'type="date"'))}
    <div class="two">${fld('Лекций по плану', inp('plannedLectureCount', s?.plannedLectureCount || 0, 'type="number" min="0" max="999" inputmode="numeric"'))}${fld('Семинаров по плану', inp('plannedSeminarCount', s?.plannedSeminarCount || 0, 'type="number" min="0" max="999" inputmode="numeric"'))}</div><div class="hint" style="margin:-6px 0 10px">Числа задаются отдельно для каждой дисциплины. Семинаров столько же строк в журнале; заполненные строки не удаляются при уменьшении.</div>${s ? '<button type="button" class="btn danger block" data-del>Удалить дисциплину</button>' : ''}`,
    onMount: (el, r) => el.querySelector('[data-del]')?.addEventListener('click', async () => { if (await confirmDialog(`Удалить «${esc(s.name)}» вместе с темами, лекциями, оценками, занятиями в календаре и файлами? Это нельзя отменить (кроме восстановления из резервной копии).`, { danger: true, okText: 'Удалить всё' })) { await deleteSubject(s.id); r.close(); toast('Дисциплина удалена'); location.hash = href(['study']); } }),
    onSubmit: async (f, d) => { if (d.examDate && !validISO(d.examDate)) throw new Error('Некорректная дата.'); const { plan, subject } = await saveSubject({ ...(s || {}), ...d }); toast(plan.blocked.length ? `Сохранено. Семинаров оставлено ${subject.plannedSeminarCount}: строки №${plan.blocked.map((b) => b.number).join(', ')} заполнены` : 'Дисциплина сохранена', plan.blocked.length > 0); } });
}

// ---------- задачи ----------
function tasksScreen() {
  const all = activeTasks();
  const open = sortBy(all.filter((t) => !t.completed), (t) => t.dueDate || '9999'), done = all.filter((t) => t.completed).sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
  const row = (t) => `<div class="item ${t.completed ? 'done' : ''}"><label class="check"><input type="checkbox" data-act="task-toggle" data-id="${t.id}" ${t.completed ? 'checked' : ''} aria-label="Выполнено"></label><button class="grow" style="text-align:left;background:none;border:0;padding:0;cursor:pointer" data-act="task-edit" data-id="${t.id}"><div class="t">${esc(t.title)}</div><div class="s">${t.subjectId ? esc(by('subjects', t.subjectId)?.name || '') + ' · ' : ''}${t.dueDate ? 'до ' + esc(fmtDate(t.dueDate, 'wd')) + (t.dueTime?' · '+esc(t.dueTime):'') + (!t.completed && t.dueDate < todayISO() ? ' · просрочено' : '') : 'без срока'}</div></button></div>`;
  return { title: 'Задачи', back: href(['study']), tab: 'study', html: `<section class="card">${open.length ? open.map(row).join('') : emptyState('Открытых задач нет. Добавьте учебную задачу со сроком — она появится на главной и в календаре.')}</section>${done.length ? `<details class="card"><summary>Выполнено: ${done.length}</summary>${done.map(row).join('')}</details>` : ''}${addBtn('task-new', 'Новая задача')}` };
}
