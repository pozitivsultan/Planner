import { routes, act, href, go, rerender, parseHash } from '../core.js';
import * as S from '../store.js';
import { state, by, activeSemester, eventsOn, eventsBetween, semSubjects, subjectColor, subjectName, put, del, commit, ensureHorizon, createSeries, deleteSeries } from '../store.js';
import { esc, SLOTS, WEEKDAYS, WD_SHORT, KINDS, todayISO, addDays, weekStart, weekdayIdx, parseISO, fmtDate, addMonths, monthStart, daysInMonth, MONTHS, slotOfStart, validISO, validTime, uid, kindLabel, isoDate, nextWeekdayOnOrAfter, pad } from '../util.js';
import { icon, mark, emptyState, sheet, fld, inp, selectHtml, confirmDialog, toast, needSubjects } from '../ui.js';
import { examDatesSet, upcomingExams, activeTasks } from '../calc.js';

const slotOpts = [...SLOTS.map((s) => [s.n, `${s.n} пара · ${s.start}–${s.end}`]), ['custom', 'Другое время']];

function dayItems(date) {
  const events = eventsOn(date);
  const tasks = activeTasks().filter((t) => t.dueDate === date && !t.completed);
  const exams = examDatesSet().get(date) || [];
  return { events, tasks, exams };
}
const evBtn = (e) => {
  const subj = by('subjects', e.subjectId);
  return `<button class="ev ${e.status === 'cancelled' ? 'x' : ''} ${e.moved ? 'mv' : ''}" data-act="event" data-id="${e.id}">${mark(subjectColor(e.subjectId))}<span class="grow"><span class="t">${esc(subj?.name || 'Без дисциплины')}</span><span class="s" style="display:block;font-size:13px;color:var(--ink2)">${esc(kindLabel(e.kind))}${e.room ? ' · ' + esc(e.room) : ''}${e.status === 'cancelled' ? ' · отменено' : ''}</span></span></button>`;
};

routes.plan = () => {
  const { query } = parseHash();
  const sem = activeSemester();
  const view = ['week', 'month', 'list'].includes(query.v) ? query.v : state.settings.calView || 'week';
  const anchor = validISO(query.d) ? query.d : todayISO();
  const q = (o) => ({ v: view, d: anchor, ...o });
  if (!sem) return { title: 'План', tab: 'plan', html: emptyState('Сначала создайте семестр на главной.') };
  const seg = `<div class="seg" role="tablist" style="margin-bottom:10px">${[['week', 'Неделя'], ['month', 'Месяц'], ['list', 'Список']].map(([v, t]) => `<a href="${href(['plan'], q({ v }))}" ${v === view ? 'aria-current="page" class="on"' : ''}>${t}</a>`).join('')}</div>`;
  const tools = `<div class="btns" style="margin-bottom:10px"><button class="btn sm primary" data-act="event-add" data-date="${anchor}">${icon('plus', 'sm')} Занятие</button><button class="btn sm" data-act="series-new">Цикл занятий</button><button class="btn sm" data-act="series-list">Серии</button></div>`;
  let body = '', range;
  if (view === 'week') {
    const ws = weekStart(anchor);
    range = [ws, addDays(ws, 6)];
    const today = todayISO();
    const nav = `<div class="row sp" style="margin-bottom:10px"><a class="icon-btn gear" href="${href(['plan'], q({ d: addDays(ws, -7) }))}" aria-label="Предыдущая неделя">${icon('back')}</a><div style="text-align:center"><b style="font-family:var(--serif)">${fmtDate(ws, 'long')} – ${fmtDate(addDays(ws, 6), 'long')}</b><div><a class="more small" href="${href(['plan'], q({ d: today }))}">Сегодня</a></div></div><a class="icon-btn gear" href="${href(['plan'], q({ d: addDays(ws, 7) }))}" aria-label="Следующая неделя">${icon('next')}</a></div>`;
    const days = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(ws, i), it = dayItems(date);
      if (i === 6 && !it.events.length && !it.tasks.length && !it.exams.length) continue;
      const bySlot = new Map(), other = [];
      for (const e of it.events) { const n = e.slot || slotOfStart(e.start); if (n) (bySlot.get(n) || bySlot.set(n, []).get(n)).push(e); else other.push(e); }
      const flags = `${it.exams.length ? '<span class="badge bad">зачёт/экзамен</span> ' : ''}${it.tasks.length ? `<span class="badge">дедлайн: ${it.tasks.length}</span>` : ''}`;
      days.push(`<section class="card daycard ${date === today ? 'today' : ''}"><div class="dh"><b>${WD_SHORT[i]}, ${fmtDate(date, 'long')}</b><span>${flags}</span></div>
        ${SLOTS.map((s) => { const l = bySlot.get(s.n); return `<div class="slot ${l ? '' : 'free'}"><div class="n"><b>${s.n} пара</b><span>${s.start}–${s.end}</span></div><div class="c">${l ? l.map(evBtn).join('') : `<button class="ev" style="color:var(--ink2);align-items:center;min-height:44px" data-act="event-add" data-date="${date}" data-slot="${s.n}">окно · добавить</button>`}</div></div>`; }).join('')}
        ${other.length ? `<div class="slot"><div class="n"><b>Другое</b>время</div><div class="c">${other.map((e) => `<div class="s muted">${e.start}–${e.end}</div>${evBtn(e)}`).join('')}</div></div>` : ''}
        ${it.exams.map(x=>`<p>${esc(x.title)}</p>`).join("")}${it.tasks.map((t) => `<div class="slot"><div class="n"><b>Срок</b>задача</div><div class="c" style="padding:12px 0">${esc(t.title)}</div></div>`).join('')}</section>`);
    }
    body = nav + `<div class="small" style="text-align:center;margin:10px">${parity(anchor)} · <button class="btn sm" data-act="baseweek">Настроить</button></div>` + days.join('');
  } else if (view === 'month') {
    const first = monthStart(anchor);
    const gs = weekStart(first);
    range = [gs, addDays(gs, 41)];
    const today = todayISO(), curMonth = first.slice(0, 7);
    const exams = examDatesSet();
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const date = addDays(gs, i);
      const evs = eventsOn(date).filter((e) => e.status !== 'cancelled');
      const colors = [...new Set(evs.map((e) => subjectColor(e.subjectId)))].slice(0, 4);
      const hasTask = activeTasks().some((t) => t.dueDate === date && !t.completed);
      cells.push(`<a class="mcell ${date.slice(0, 7) !== curMonth ? 'out' : ''} ${date === today ? 'today' : ''} ${date === anchor ? 'sel' : ''}" href="${href(['plan'], q({ d: date }))}" aria-label="${fmtDate(date, 'full')}"><span class="d">${parseISO(date).getDate()}</span><span class="dots">${colors.map((c) => `<i style="--c:${c}"></i>`).join('')}${hasTask ? '<i class="sq" style="--c:var(--ink2)"></i>' : ''}${exams.has(date) ? '<i class="ring"></i>' : ''}</span></a>`);
    }
    const d = parseISO(first);
    const sel = dayItems(anchor);
    body = `<div class="row sp" style="margin-bottom:10px"><a class="icon-btn gear" href="${href(['plan'], q({ d: addMonths(first, -1) }))}" aria-label="Предыдущий месяц">${icon('back')}</a><div style="text-align:center"><b style="font-family:var(--serif);font-size:18px">${MONTHS[d.getMonth()][0].toUpperCase() + MONTHS[d.getMonth()].slice(1)} ${d.getFullYear()}</b><div><a class="more small" href="${href(['plan'], q({ d: today }))}">Сегодня</a></div></div><a class="icon-btn gear" href="${href(['plan'], q({ d: addMonths(first, 1) }))}" aria-label="Следующий месяц">${icon('next')}</a></div>
      <div class="card"><div class="mgrid">${WD_SHORT.map((w) => `<div class="wd">${w}</div>`).join('')}${cells.join('')}</div><div class="small muted" style="margin-top:8px">● занятия · ■ срок задачи · ◯ зачёт или экзамен</div></div>
      <section class="card"><div class="hd"><h2>${fmtDate(anchor, 'full')}</h2><button class="more" data-act="event-add" data-date="${anchor}">+ Занятие</button></div>${dayList(sel)}</section>`;
  } else {
    const n = Math.min(Number(query.n) || 21, 365);
    const from = query.d ? anchor : todayISO(), to = addDays(from, n);
    range = [from, to];
    const rows = [];
    for (let i = 0; i <= n; i++) {
      const date = addDays(from, i), it = dayItems(date);
      const shown = it.events.length + it.tasks.length + it.exams.length;
      if (shown) rows.push(`<section class="card"><div class="hd"><h2 style="font-size:16px">${fmtDate(date, 'full')}</h2>${date === todayISO() ? '<span class="badge ok">сегодня</span>' : ''}</div>${dayList(it, true)}</section>`);
    }
    body = (rows.join('') || emptyState('В выбранном диапазоне событий нет. Измените период или добавьте занятия.')) + `<a class="btn block" href="${href(['plan'], { v: 'list', d: from, n: n + 21 })}">Показать ещё 3 недели</a>`;
  }
  // подтянуть повторяющиеся серии без конца на видимый период
  ensureHorizon(range[1]).then((c) => { if (c) rerender(); });
  return { title: 'План', tab: 'plan', html: seg + tools + extra() + body, after:()=>swipe(view,anchor) };
};

function dayList(it, withTime = true) {
  const rows = [
    ...it.events.map((e) => `<button class="item" data-act="event" data-id="${e.id}" style="${e.status === 'cancelled' ? 'opacity:.6' : ''}">${mark(subjectColor(e.subjectId))}<div class="grow"><div class="t" ${e.status === 'cancelled' ? 'style="text-decoration:line-through"' : ''}>${esc(subjectName(e.subjectId))}</div><div class="s">${e.start}–${e.end} · ${esc(kindLabel(e.kind))}${e.room ? ' · ' + esc(e.room) : ''}${e.status === 'cancelled' ? ' · отменено' : ''}${e.moved ? ' · перенесено' : ''}</div></div></button>`),
    ...it.exams.map((x) => `<div class="item"><span class="badge bad">экзамен</span><div class="grow t">${esc(x.title)}</div></div>`),
    ...it.tasks.map((t) => `<div class="item"><span class="badge">срок</span><div class="grow t">${esc(t.title)}</div></div>`),
  ];
  return rows.join('') || emptyState('В этот день ничего не запланировано.');
}

// ---------- событие ----------
act.event = (el) => eventSheet(el.dataset.id);
function eventSheet(id) {
  const e = by('events', id); if (!e) return;
  const subj = by('subjects', e.subjectId);
  const series = e.seriesId ? by('series', e.seriesId) : null;
  const r = sheet({
    title: subj?.name || 'Занятие', hideSubmit: true,
    body: `<div class="row" style="margin-bottom:10px">${mark(subjectColor(e.subjectId), true)}<div><div><b>${esc(fmtDate(e.date, 'full'))}</b></div><div class="muted">${e.start}–${e.end}${e.slot ? ` · ${e.slot} пара` : ''}</div></div></div>
    <p class="small"><span class="muted">Тип:</span> ${esc(kindLabel(e.kind))}<br><span class="muted">Место:</span> ${esc(e.room || 'не указано')}<br><span class="muted">Статус:</span> ${e.status === 'cancelled' ? 'отменено' : e.moved ? `перенесено (было ${esc(fmtDate(e.origDate, 'short'))})` : 'по расписанию'}${series ? `<br><span class="muted">Серия:</span> занятие ${e.seriesIndex ?? '—'}${series.count ? ' из ' + series.count : ''}` : ''}${e.source === 'import' ? '<br><span class="muted">Источник:</span> импорт расписания' : ''}${e.note ? `<br><span class="muted">Примечание:</span> ${esc(e.note)}` : ''}</p>
    ${series ? '<p class="small muted">Изменения затрагивают только это занятие — остальные в серии не меняются.</p>' : ''}
    <div class="btns"><button type="button" class="btn" data-a="move">Перенести</button><button type="button" class="btn" data-a="cancel">${e.status === 'cancelled' ? 'Вернуть' : 'Отменить занятие'}</button><button type="button" class="btn" data-a="edit">Изменить</button>${series ? '' : '<button type="button" class="btn danger" data-a="del">Удалить</button>'}</div>`,
    onMount: (el, rec) => el.addEventListener('click', async (ev) => {
      const a = ev.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'move') { rec.close(); moveSheet(id); }
      if (a === 'edit') { rec.close(); eventForm({ id }); }
      if (a === 'cancel') { const cancelled = e.status !== 'cancelled'; if (cancelled && !(await confirmDialog('Отменить только это занятие? Остальные занятия не изменятся.', { okText: 'Отменить занятие' }))) return; await put('events', { ...e, status: cancelled ? 'cancelled' : 'scheduled' }); rec.close(); toast(cancelled ? 'Занятие отменено' : 'Занятие возвращено'); }
      if (a === 'del') { if (await confirmDialog('Удалить занятие?', { danger: true, okText: 'Удалить' })) { await del('events', id); rec.close(); toast('Занятие удалено'); } }
    }),
  });
}
const timeFields = (start, end) => `<div class="two">${fld('Начало', inp('start', start, 'type="time" required'))}${fld('Конец', inp('end', end, 'type="time" required'))}</div>`;
function wireSlotPrefill(el) {
  const sel = el.querySelector('[name=slotSel]'), st = el.querySelector('[name=start]'), en = el.querySelector('[name=end]');
  sel?.addEventListener('change', () => { const s = SLOTS.find((x) => String(x.n) === sel.value); if (s) { st.value = s.start; en.value = s.end; } });
}
function readTimes(d) {
  if (!validTime(d.start) || !validTime(d.end)) throw new Error('Укажите время начала и окончания.');
  if (d.start >= d.end) throw new Error('Время окончания должно быть позже начала.');
}
function moveSheet(id) {
  const e = by('events', id);
  sheet({
    title: 'Перенести занятие',
    body: `<p class="muted small">Переносится только это занятие. Серия не меняется.</p>${fld('Новая дата', inp('date', e.date, 'type="date" required'))}${fld('Пара', selectHtml('slotSel', slotOpts, e.slot || slotOfStart(e.start) || 'custom'))}${timeFields(e.start, e.end)}${fld('Место', inp('room', e.room || '', 'type="text" maxlength="60"'))}`,
    submitText: 'Перенести', onMount: (el) => wireSlotPrefill(el),
    onSubmit: async (f, d) => {
      if (!validISO(d.date)) throw new Error('Укажите дату.'); readTimes(d);
      const changed = d.date !== e.date || d.start !== e.start || d.end !== e.end;
      await put('events', { ...e, date: d.date, start: d.start, end: d.end, slot: slotOfStart(d.start), room: d.room.trim(), moved: e.moved || changed });
      toast('Занятие перенесено');
    },
  });
}
function eventForm({ id, date, slot } = {}) {
  const e = id ? by('events', id) : null;
  if (!e && !semSubjects().length) { sheet({ title: 'Нет дисциплин', body: needSubjects(), hideSubmit: true }); return; }
  const s0 = slot ? SLOTS.find((s) => s.n === Number(slot)) : null;
  sheet({
    title: e ? 'Изменить занятие' : 'Новое занятие',
    body: `${fld('Дисциплина', selectHtml('subjectId', semSubjects().map((s) => [s.id, s.name]), e?.subjectId || ''))}
      ${fld('Тип занятия', `<input name="kind" list="kinds" value="${esc(e ? e.kind : 'Лекция')}" maxlength="60" placeholder="Лекция, семинар…"><datalist id="kinds">${KINDS.map((k) => `<option value="${k}">`).join('')}</datalist>`, 'Можно ввести свой тип или оставить пустым.')}
      ${e ? '' : fld('Дата', inp('date', date || todayISO(), 'type="date" required'))}
      ${e ? '' : fld('Пара', selectHtml('slotSel', slotOpts, slot || 'custom'))}${e ? '' : timeFields(s0?.start || '', s0?.end || '')}
      ${fld('Аудитория или место', inp('room', e?.room || '', 'type="text" maxlength="60"'))}`,
    onMount: (el) => wireSlotPrefill(el),
    onSubmit: async (f, d) => {
      if (!d.subjectId) throw new Error('Выберите дисциплину.');
      if (e) { await put('events', { ...e, subjectId: d.subjectId, kind: d.kind.trim(), room: d.room.trim() }); toast('Сохранено'); return; }
      if (!validISO(d.date)) throw new Error('Укажите дату.'); readTimes(d);
      await put('events', { semesterId: activeSemester().id, subjectId: d.subjectId, date: d.date, slot: slotOfStart(d.start), start: d.start, end: d.end, kind: d.kind.trim(), room: d.room.trim(), seriesId: null, seriesIndex: null, origDate: d.date, status: 'scheduled', moved: false, source: 'manual' });
      toast('Занятие добавлено');
    },
  });
}
act['event-add'] = (el) => eventForm({ date: el.dataset.date, slot: el.dataset.slot });

// ---------- серии ----------
function mountDateList(el, name, initial = []) {
  const box = el.querySelector(`[data-dl="${name}"]`), input = el.querySelector(`[data-dl-input="${name}"]`);
  const arr = [...initial];
  const paint = () => { box.innerHTML = arr.sort().map((d) => `<span class="badge">${fmtDate(d, 'dmy')} <button type="button" data-rm="${d}" style="border:0;background:none;color:inherit;padding:0 0 0 4px;min-width:24px;min-height:24px;cursor:pointer" aria-label="Убрать дату">×</button></span>`).join(' ') || '<span class="muted small">не выбрано</span>'; };
  el.querySelector(`[data-dl-add="${name}"]`).addEventListener('click', () => { if (validISO(input.value) && !arr.includes(input.value)) { arr.push(input.value); paint(); } input.value = ''; });
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) { arr.splice(arr.indexOf(b.dataset.rm), 1); paint(); } });
  paint();
  return arr;
}
const dateListHtml = (name, label, hint = '') => `<div class="fld"><span>${label}</span><div data-dl="${name}" class="chips" style="margin-bottom:6px"></div><div class="row"><input type="date" data-dl-input="${name}" style="flex:1"><button type="button" class="btn sm" data-dl-add="${name}">Добавить</button></div>${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;

act['series-new'] = (el) => seriesSheet({ subjectId: el?.dataset?.subject, kind: el?.dataset?.kind });
export function seriesSheet(pre = {}) {
  if (!semSubjects().length) { sheet({ title: 'Нет дисциплин', body: needSubjects(), hideSubmit: true }); return; }
  const kindDefault = pre.kind || 'Лекция';
  let lists = {};
  sheet({
    title: 'Цикл занятий',
    body: `<p class="muted small">Лекции и семинары одной дисциплины планируются отдельными циклами — у каждого своя периодичность и число занятий.</p>
      ${fld('Дисциплина', selectHtml('subjectId', semSubjects().map((s) => [s.id, s.name]), pre.subjectId || ''))}
      ${fld('Тип занятий', `<input name="kind" list="kinds2" value="${esc(kindDefault)}" maxlength="60"><datalist id="kinds2">${KINDS.map((k) => `<option value="${k}">`).join('')}</datalist>`)}
      ${fld('Сколько занятий', inp('count', '', 'type="number" min="1" max="200" inputmode="numeric"'), 'Подставляется из настроек дисциплины. Когда занятия закончатся, серия остановится. Пусто — серия без конца (до ручного удаления).')}
      <div class="two">${fld('День недели', selectHtml('weekday', WEEKDAYS.map((w, i) => [i, w]), 0))}${fld('Пара', selectHtml('slotSel', slotOpts, 1))}</div>${timeFields('08:30', '09:50')}
      ${fld('Первая дата', inp('firstDate', '', 'type="date"'))}
      ${fld('Периодичность', selectHtml('repeat', [['weekly', 'Каждую неделю'], ['biweekly', 'Через неделю (чередование)'], ['top','По числителю'],['bottom','По знаменателю'],['dates', 'Выбранные даты']], 'weekly'))}
      <div data-only="dates" class="hidden">${dateListHtml('dates', 'Даты занятий')}</div>
      ${dateListHtml('exclude', 'Пропустить даты (необязательно)', 'Пропущенные даты не считаются в числе занятий — цикл сдвигается дальше.')}
      ${fld('Аудитория или место', inp('room', '', 'type="text" maxlength="60"'))}`,
    submitText: pre.id?'Пересоздать занятия серии':'Создать цикл',
    onMount: (el) => {
      wireSlotPrefill(el);
      const subj = el.querySelector('[name=subjectId]'), kind = el.querySelector('[name=kind]'), cnt = el.querySelector('[name=count]'), fd = el.querySelector('[name=firstDate]'), wd = el.querySelector('[name=weekday]'), rep = el.querySelector('[name=repeat]');
      const fillCount = () => { const s = by('subjects', subj.value); const k = kind.value.toLowerCase(); const n = /лекц/.test(k) ? s?.plannedLectureCount : /семинар/.test(k) ? s?.plannedSeminarCount : 0; cnt.value = n ? n : ''; };
      subj.addEventListener('change', fillCount); kind.addEventListener('input', fillCount); fillCount();
      fd.addEventListener('change', () => { if (validISO(fd.value)) wd.value = String(weekdayIdx(fd.value)); });
      rep.addEventListener('change', () => { el.querySelector('[data-only=dates]').classList.toggle('hidden', rep.value !== 'dates'); cnt.closest('.fld').classList.toggle('hidden', rep.value === 'dates'); });
      lists.dates = mountDateList(el, 'dates',pre.dates||[]); lists.exclude = mountDateList(el, 'exclude',pre.exclude||[]);
      if(pre.id){
        for(const k of ['weekday','firstDate','start','end','room','repeat','count'])el.querySelector('[name="'+k+'"]').value=pre[k]??'';
        el.querySelector('[name=slotSel]').value=pre.slot||'custom';
        rep.dispatchEvent(new Event('change'));
        el.querySelector('p').textContent='Изменится вся серия, включая прошлые занятия. Индивидуальные переносы и отмены будут сброшены.';
      }
    },
    onSubmit: async (f, d) => {
      if (!d.subjectId) throw new Error('Выберите дисциплину.'); readTimes(d);
      const sem = activeSemester();
      const base = { semesterId: sem.id, subjectId: d.subjectId, kind: d.kind.trim(), slot: slotOfStart(d.start), start: d.start, end: d.end, room: d.room.trim(), exclude: [...lists.exclude] };
      let def;
      if (d.repeat === 'dates') {
        if (!lists.dates.length) throw new Error('Добавьте хотя бы одну дату.');
        def = { ...base, weekday: weekdayIdx(lists.dates[0]), firstDate: [...lists.dates].sort()[0], repeat: 'dates', dates: [...lists.dates], count: null, endDate: null };
      } else {
        if (!validISO(d.firstDate)) throw new Error('Укажите дату первого занятия.');
        const count = d.count ? Number(d.count) : null;
        if (count != null && (!Number.isInteger(count) || count < 1 || count > 200)) throw new Error('Число занятий — целое от 1 до 200.');
        const wdn = Number(d.weekday);
        if(['top','bottom'].includes(d.repeat)){
          const start=nextWeekdayOnOrAfter(d.firstDate,wdn);
          d.firstDate=parity(start)===(d.repeat==='top'?'Числитель':'Знаменатель')?start:addDays(start,7);
          d.repeat='biweekly';
        }
        def = { ...base, weekday: wdn, firstDate: nextWeekdayOnOrAfter(d.firstDate, wdn), repeat: d.repeat, dates: [], count, endDate: null };
      }
      const { count } = await createSeries(def,pre.id);
      toast(def.count || def.repeat === 'dates' ? `Создано занятий: ${count}` : `Серия создана; занятия добавлены на ближайшие 4 месяца (${count})`);
    },
  });
}
act['series-list'] = () => {
  const sem = activeSemester();
  const list = state.series.filter((s) => s.semesterId === sem.id);
  const row = (s) => { const evs = state.events.filter((e) => e.seriesId === s.id); return `<div class="item">${mark(subjectColor(s.subjectId))}<div class="grow"><div class="t">${esc(subjectName(s.subjectId))}</div><div class="s">${esc(kindLabel(s.kind))} · ${WD_SHORT[s.weekday]} ${s.start}–${s.end} · ${s.repeat === 'weekly' ? 'каждую неделю' : s.repeat === 'biweekly' ? 'через неделю' : 'выбранные даты'}<br>В календаре: ${evs.length}${s.count ? ` из ${s.count}` : ''}${s.source === 'import' ? ' · импорт' : ''}</div></div><button class="icon-btn" aria-label="Изменить серию" data-series="${s.id}">${icon("edit")}</button><button class="icon-btn" data-del="${s.id}" aria-label="Удалить серию">${icon('trash')}</button></div>`; };
  sheet({ title: 'Серии занятий', hideSubmit: true, body: `<div id="sl">${list.map(row).join('') || emptyState('Серий нет. Создайте цикл занятий кнопкой «Цикл занятий».')}</div><p class="muted small" style="margin-top:8px">Удаление серии убирает все её занятия из календаря. Отдельное занятие можно перенести или отменить, не трогая серию.</p>`,
    onMount: (el, rec) => el.addEventListener('click', async (e) => { const edit=e.target.closest('[data-series]'); if(edit){rec.close();seriesSheet(by('series',edit.dataset.series));return;} const b = e.target.closest('[data-del]'); if (!b) return; if (await confirmDialog('Удалить серию и все её занятия из календаря?', { danger: true, okText: 'Удалить серию' })) { await deleteSeries(b.dataset.del); rec.close(); toast('Серия удалена'); } }) });
};

import './ics.js';
function parity(date){
 const sem=activeSemester(), ref=sem.topWeek||sem.startDate||'2024-01-01';
 return Math.round((Date.parse(weekStart(date))-Date.parse(weekStart(ref)))/604800000)%2?'Знаменатель':'Числитель';
}
act.baseweek=()=>{
 const sem=activeSemester();
 sheet({title:'Чередование недель',body:fld('Любая дата недели числителя',inp('topWeek',sem.topWeek||sem.startDate||todayISO(),'type="date" required'),'Меняет подписи и расчёт новых циклов. Существующие даты сохранятся.'),onSubmit:(_,d)=>put('semesters',{...sem,topWeek:d.topWeek})});
};
function swipe(view,date){
 const root=document.querySelector('#view');
 let x,y;
 root.ontouchstart=e=>{x=e.touches.length===1?e.touches[0].clientX:0;y=e.touches[0].clientY};
 root.ontouchend=e=>{
  if(!location.hash.startsWith('#/plan')||!x||x<32||x>innerWidth-32||view==='list')return;
  const dx=x-e.changedTouches[0].clientX;
  if(Math.abs(dx)>75&&Math.abs(dx)>2*Math.abs(y-e.changedTouches[0].clientY))
    go(['plan'],{v:view,d:view==='week'?addDays(date,7*Math.sign(dx)):addMonths(date,Math.sign(dx))});
 };
}
function extra(){
 const debts=activeTasks().filter(t=>!t.completed&&(t.makeup||t.dueDate&&t.dueDate<todayISO()));
 return `<details class="card" style="margin-top:10px" ${debts.length?'open':''}><summary>Отработки и долги · ${debts.length}</summary>${debts.map(t=>`<button class="item" data-act="task-edit" data-id="${t.id}">${esc(t.title)} · ${t.dueDate||'без срока'}</button>`).join('')}<button class="btn sm" data-act="makeup">+ Отработка</button></details>
 <details class="card"><summary>Календарь ICS</summary><p class="small">Экспорт занятий, экзаменов и открытых задач. Импорт отдельных занятий с временем начала и конца.</p><div class="btns"><label class="btn sm">Импорт<input type="file" hidden accept=".ics,text/calendar" data-onchange="ics-in"></label><button class="btn sm" data-act="ics-out">Экспорт</button></div></details>`;
}
