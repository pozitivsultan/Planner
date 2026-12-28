import {saveSettings} from '../store.js';
import { routes, act, href, theme, go } from '../core.js';
import { state, activeSemester, eventsOn, eventsBetween, semSubjects, subjectColor, subjectName, by } from '../store.js';
import { esc, todayISO, addDays, nowHM, fmtDate, WEEKDAYS, dayOfYear, fmtDuration, parseISO, MONTHS_GEN, kindLabel } from '../util.js';
import { icon, mark, emptyState, sheet, toast } from '../ui.js';
import { weekRange, focusSeconds, upcomingExams, activeTasks } from '../calc.js';
import { QUOTES } from '../quotes.js';
import { loadInbox, dismissInbox, clearInbox } from '../reminders.js';
import { toggleTask, taskSheet, toggleGoal } from './shared.js';
import { activeFocusInfo } from './focus.js';

let unread = 0;
export const setUnread = (n) => { unread = n; };

const evRow = (e, showDate = false) => {
  const subj = by('subjects', e.subjectId);
  return `<button class="item" data-act="event" data-id="${e.id}" style="${e.status === 'cancelled' ? 'opacity:.6' : ''}">${mark(subjectColor(e.subjectId))}<div class="grow"><div class="t" ${e.status === 'cancelled' ? 'style="text-decoration:line-through"' : ''}>${esc(subj?.name || 'Без дисциплины')}</div>
  <div class="s">${showDate ? esc(fmtDate(e.date, 'wd')) + ' · ' : ''}${e.start}–${e.end} · ${esc(kindLabel(e.kind))}${e.room ? ' · ' + esc(e.room) : ''}${e.status === 'cancelled' ? ' · отменено' : ''}</div></div></button>`;
};

routes.home = () => {
  const sem = activeSemester();
  const today = todayISO(), d = parseISO(today), hr = new Date().getHours();
  const greet = hr < 5 ? 'Доброй ночи' : hr < 12 ? 'Доброе утро' : hr < 18 ? 'Добрый день' : 'Добрый вечер';
  const th = theme();
  const earth=state.settings.form==='earth';
  const lines=['Начни с одной задачи. Я побуду рядом.', 'Тебе не нужно знать всё сразу. Давай разберёмся вместе.', 'Оставь время на отдых. Я напомню о следующем шаге.', 'Путь становится яснее, когда делаешь первый шаг.', 'Я вижу, сколько сил ты вкладываешь. Продолжай.', 'Давай сверимся с планом и выберем главное.'];
  const line=lines[(dayOfYear(today)+phrase+(earth?3:0))%lines.length];
  const hero=`<section class="portrait"><div class="sky"><button class="swap" data-act="swap" aria-label="Сменить облик Дань Хэна">✦ &nbsp; ${earth?'Освободитель Пустошей':'Пожиратель Луны'} ⇄</button><button class="icon-btn gear" data-act="inbox" aria-label="Напоминания">${icon('bell')}${unread?'<b class="badge bad">'+unread+'</b>':''}</button></div>
  <button class="voice" data-act="phrase" aria-label="Другая реплика Дань Хэна"><small>ДАНЬ ХЭН &nbsp; ◇</small><strong>${greet}!</strong><span>${line}›</span></button></section>
  <div class="dateline">${WEEKDAYS[(d.getDay()+6)%7]}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]} <small>${sem?'Семестр '+sem.number:''}</small></div>`;
  if (!sem) return { title: 'Главная', tab: 'home', html: hero + `<div class="card"><h2>Начните с семестра</h2><p class="muted">Создайте семестр — дальше появятся дисциплины, расписание и журнал.</p><button class="btn primary" data-act="new-semester">Создать семестр</button></div>` };

  const tile = (img, label, to) => `<a class="tile" href="${to}">${icon(img==='study'?'library':img)}${label}</a>`;
  const tiles = `<div class="tiles">${tile('study', 'Журнал', href(['study', 'journal']))}${tile('tasks', 'Задачи', href(['study', 'tasks']))}${tile('stats', 'Статистика', href(['stats']))}${tile('timer', 'Фокус', href(['focus']))}</div>`;

  // 2. сегодня
  const todayEv = eventsOn(today);
  const anyEvents = state.events.some((e) => e.semesterId === sem.id) || state.series.some((s) => s.semesterId === sem.id);
  const sched = `<section class="card"><div class="hd"><h2>Сегодня</h2><a class="more" href="${href(['plan'])}">Календарь</a></div>${todayEv.length ? todayEv.map((e) => evRow(e)).join('') : emptyState(anyEvents ? 'Сегодня занятий нет — свободный день.' : '<b>Расписание пока пустое.</b> Добавьте занятия вручную в разделе «План» или импортируйте файл: «Настройки → Импорт расписания».')}</section>`;

  // 3. задачи на сегодня
  const tt = activeTasks().filter((t) => t.dueDate === today || (!t.completed && t.dueDate && t.dueDate < today));
  const tasks = `<section class="card"><div class="hd"><h2>Мои задачи</h2><button class="more" data-act="task-new">+ Добавить</button></div>${tt.length ? tt.map((t) => `<div class="item ${t.completed ? 'done' : ''}"><label class="check" style="min-height:44px"><input type="checkbox" data-act="task-toggle" data-id="${t.id}" ${t.completed ? 'checked' : ''} aria-label="Выполнено"></label><button class="grow t" style="text-align:left;background:none;border:0;padding:0;font-weight:600;cursor:pointer" data-act="task-edit" data-id="${t.id}"><span class="t">${t.dueDate<today?`<span class="badge bad">Просрочено · ${fmtDate(t.dueDate,"short")}</span> `:""}${esc(t.title)}</span>${t.subjectId ? `<div class="s">${esc(subjectName(t.subjectId))}</div>` : ''}</button></div>`).join('') : emptyState('На сегодня задач нет.')}</section>`;

  // 4. ближайшие занятия
  const now = nowHM();
  const up = eventsBetween(today, addDays(today, 14)).filter((e) => e.status !== 'cancelled' && e.date > today).slice(0, 4);
  const live=todayEv.filter(e=>e.status!=='cancelled'&&e.end>now).slice(0,2);
  const mins=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
  const pulse=live.length?`<section class="card pulse">${live.map((e,i)=>{const on=e.start<=now;return `<b>${on?'Сейчас · до конца':i?'Следующая пара через':'До пары'} ${mins(on?e.end:e.start)-mins(now)} мин</b>${evRow(e)}`}).join('')}</section>`:'';
  const nextCls = `<section class="card"><div class="hd"><h2>Занятия с завтрашнего дня</h2></div>${up.length ? up.map((e) => evRow(e, true)).join('') : emptyState('На следующие 14 дней занятий нет.')}</section>`;

  // 5. дедлайны
  const dl = [];
  for (const t of activeTasks()) if (!t.completed && t.dueDate && t.dueDate > today && t.dueDate <= addDays(today, 21)) dl.push({ date: t.dueDate, title: t.title, sub: t.subjectId ? subjectName(t.subjectId) : 'Задача', id: t.id, kind: 'task' });
  for (const e of upcomingExams(today)) if (e.date <= addDays(today, 60)) dl.push({ date: e.date, title: e.title, sub: 'Зачёт / экзамен', kind: 'exam', subjectId: e.subjectId });
  dl.sort((a, b) => a.date.localeCompare(b.date));
  const deadlines = `<section class="card"><div class="hd"><h2>Ближайшие дедлайны</h2></div>${dl.length ? dl.slice(0, 6).map((x) => `<div class="item"><div class="grow"><div class="t">${esc(x.title)}</div><div class="s">${esc(x.sub)}</div></div><span class="badge ${x.kind === 'exam' ? 'bad' : ''}">${esc(fmtDate(x.date, 'wd'))}</span></div>`).join('') : emptyState('Дедлайнов нет. Задачи со сроком и даты зачётов появятся здесь.')}</section>`;

  // 6. цели на неделю
  const [wf, wt] = weekRange(today);
  const gw = state.goals.filter((g) => g.dueDate && ((g.dueDate >= wf && g.dueDate <= wt) || (!g.completed && g.dueDate < wf)));
  const goals = `<section class="card"><div class="hd"><h2>Цели на неделю</h2><a class="more" href="${href(['goals'])}">Все цели</a></div>${gw.length ? gw.map((g) => `<div class="item ${g.completed ? 'done' : ''}"><label class="check"><input type="checkbox" data-act="goal-toggle" data-id="${g.id}" ${g.completed ? 'checked' : ''} aria-label="Выполнено"></label><div class="grow"><div class="t">${esc(g.title)}</div><div class="s">${esc(g.category)} · до ${esc(fmtDate(g.dueDate, 'short'))}${!g.completed && g.dueDate < wf ? ' · просрочено' : ''}</div></div></div>`).join('') : emptyState('Нет целей со сроком на этой неделе. <a href="' + href(['goals']) + '">Добавить цель</a>')}</section>`;

  // 7. прогресс за неделю
  const tw = activeTasks().filter((t) => (t.dueDate >= wf && t.dueDate <= wt) || (t.completedAt && t.completedAt.slice(0, 10) >= wf && t.completedAt.slice(0, 10) <= wt));
  const twDone = tw.filter((t) => t.completed).length;
  const gwAll = state.goals.filter((g) => g.dueDate >= wf && g.dueDate <= wt), gwDone = gwAll.filter((g) => g.completed).length;
  const bar = (a, b) => `<div class="bar" role="progressbar" aria-valuenow="${a}" aria-valuemin="0" aria-valuemax="${b}"><i style="width:${b ? Math.round((a / b) * 100) : 0}%"></i></div>`;
  const progress = `<section class="card"><h2>Прогресс за неделю</h2>${tw.length || gwAll.length ? `<div class="stack">${tw.length ? `<div><div class="row sp small"><span>Задачи</span><b class="num">${twDone} из ${tw.length}</b></div>${bar(twDone, tw.length)}</div>` : ''}${gwAll.length ? `<div><div class="row sp small"><span>Цели</span><b class="num">${gwDone} из ${gwAll.length}</b></div>${bar(gwDone, gwAll.length)}</div>` : ''}</div>` : emptyState('На этой неделе нет задач и целей со сроком — прогресс считать не из чего.')}</section>`;

  // 8. время работы
  const fToday = focusSeconds(today, today), fWeek = focusSeconds(wf, wt), act_ = activeFocusInfo();
  const focus = `<section class="card"><div class="hd"><h2>Интеллектуальная работа</h2></div><div class="row sp"><div class="stat"><b class="num">${esc(fmtDuration(fToday))}</b><span class="muted small">сегодня</span></div><div class="stat"><b class="num">${esc(fmtDuration(fWeek))}</b><span class="muted small">за неделю</span></div></div>
    <a class="btn primary block" style="margin-top:10px" href="${href(['focus'])}">${act_ ? 'Идёт сессия — открыть' : 'Начать сессию'}</a></section>`;

  // 9. дисциплины
  const subs = semSubjects();
  const quick = `<section class="card"><div class="hd"><h2>Дисциплины</h2><a class="more" href="${href(['study'])}">Все</a></div>${subs.length ? `<div class="pills">${subs.map((s) => `<a class="pill" href="${href(['study', 'subject', s.id])}">${mark(s.color)}${esc(s.name)}</a>`).join('')}</div>` : emptyState('Дисциплин пока нет. Добавьте их в «Учёбе» или импортируйте расписание.')}</section>`;

  // 10. цитата
  const q = QUOTES[dayOfYear(today) % QUOTES.length];
  const quote = `<section class="card"><p class="quote">«${esc(q[0])}»</p><cite class="quote" style="font-size:13px;color:var(--ink2);font-family:var(--sans);font-style:normal">${esc(q[1])}</cite></section>`;
  return { title: 'Главная', tab: 'home', html: `<div class="dashboard"><div>${hero+tiles+pulse+tasks+progress+focus}</div><div>${sched+deadlines+nextCls+goals+quick}</div></div>` };
};

act['task-toggle'] = (el) => toggleTask(el.dataset.id);
act['goal-toggle'] = (el) => toggleGoal(el.dataset.id);
act['task-new'] = () => taskSheet();
act['task-edit'] = (el) => taskSheet(el.dataset.id);
act.inbox = async () => {
  const items = await loadInbox();
  const paint = (list) => list.length ? list.map((r) => `<div class="item"><div class="grow"><div class="t">${esc(r.title)}</div><div class="s">${esc(r.body)}</div></div><button type="button" class="icon-btn" data-dismiss="${esc(r.key)}" aria-label="Убрать">${icon('close')}</button></div>`).join('') : emptyState('Новых напоминаний нет. Здесь появляются напоминания о дедлайнах, целях, зачётах и экзаменах, а также о резервной копии.');
  const r = sheet({ title: 'Напоминания', body: `<div id="inbox">${paint(items)}</div>${items.length ? '<button type="button" class="btn block" data-clear style="margin-top:8px">Очистить все</button>' : ''}`, hideSubmit: true, onMount: (el) => {
    el.addEventListener('click', async (e) => {
      const d = e.target.closest('[data-dismiss]'); if (d) { const l = await dismissInbox(d.dataset.dismiss); el.querySelector('#inbox').innerHTML = paint(l); setUnread(l.length); window.dispatchEvent(new Event('ap-render')); }
      if (e.target.closest('[data-clear]')) { await clearInbox(); el.querySelector('#inbox').innerHTML = paint([]); setUnread(0); window.dispatchEvent(new Event('ap-render')); }
    });
  } });
};

let phrase=0;
act.swap=()=>saveSettings({form:state.settings.form==='earth'?'moon':'earth'});
act.phrase=()=>{phrase++;window.dispatchEvent(new Event('ap-render'))};
