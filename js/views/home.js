import {widgets} from "../layout.js";
import {soundButton} from '../voice.js';
import {line,mount} from '../companion.js';
import {saveSettings} from '../store.js';
import { routes, act, href } from '../core.js';
import { state, activeSemester, eventsOn, eventsBetween, semSubjects, subjectColor, subjectName, by } from '../store.js';
import { esc, todayISO, isoDate, addDays, nowHM, fmtDate, WEEKDAYS, parseISO, MONTHS_GEN, kindLabel } from '../util.js';
import { icon, mark, emptyState, sheet, toast } from '../ui.js';
import { weekRange, upcomingExams, activeTasks } from '../calc.js';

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
  const today = todayISO(), d = parseISO(today);
  const hero=`<section class="portrait">
    <button class="still" aria-label="Коснуться персонажа"></button>
    <canvas tabindex="0" role="button" aria-label="Коснитесь для реплики, стрелки для поворота"></canvas>
    <div class="date-hero"><span>${WEEKDAYS[(d.getDay()+6)%7]}</span><b>${d.getDate()} ${MONTHS_GEN[d.getMonth()]}</b></div>
    <div class="sky"><button class="icon-btn gear" data-act="inbox" aria-label="Напоминания">${icon('bell')}${unread?'<b class="badge bad">'+unread+'</b>':''}</button><a class="icon-btn" href="#/settings" aria-label="Настройки">${icon('settings')}</a></div>
    <button class="zoom3" aria-label="Показать в полный рост">${icon('expand')}${icon('collapse')}</button>
    <div class="scene-controls"><button class="model3" data-act="models" aria-label="Модели 3D">${icon('cube')}</button>
    ${soundButton()}</div>
    <div class="dialogue">
      <button class="swap" data-act="swap" aria-label="Сменить облик Дань Хэна"><b>Дань Хэн</b><i>${icon('switchForm')}</i></button>
      <button class="voice" data-act="phrase" aria-label="Новая реплика"><span aria-live="polite">${esc(line())}</span></button>
    </div></section>`;
  if(!sem)return {title:'Сегодня',tab:'home',after:mount,html:hero+`<section class="card"><h2>Первый семестр в Planner</h2><p>Добавьте семестр, чтобы составить расписание и вести журнал.</p><button class="btn primary" data-act="new-semester">Создать семестр</button></section>`};
  const todayEv=eventsOn(today),now=nowHM();
  const live=todayEv.filter(e=>e.status!=='cancelled'&&e.end>now).sort((a,b)=>a.start.localeCompare(b.start));
  const up=eventsBetween(today,addDays(today,14)).filter(e=>e.status!=='cancelled'&&e.date>today).slice(0,4);
  const event=live[0]||up[0],second=live[1],current=live.length&&event.start<=now;
  const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
  const gap=live.length?minutes(current?event.end:event.start)-minutes(now):0;
  const when=event?.date!==today?(event?fmtDate(event.date,'wd'):''):(current?'Ещё ':'Через ')+(gap<60?gap+' мин':Math.floor(gap/60)+' ч'+(gap%60?' '+gap%60+' мин':''));
  const room=e=>e.room?(/^(ауд|корп|зал|каб)/iu.test(e.room)?e.room:'Ауд. '+e.room):kindLabel(e.kind);
  const completionDay=t=>t.completedAt?isoDate(new Date(t.completedAt)):'';
  const tt=activeTasks().filter(t=>t.dueDate===today||
    (t.dueDate&&t.dueDate<today&&(!t.completed||completionDay(t)===today)));
  const pending=tt.filter(t=>!t.completed).sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||
    (a.dueTime||'24:00').localeCompare(b.dueTime||'24:00'));
  const done=tt.length-pending.length;
  const next=event?`<button class="class-now" data-act="event" data-id="${event.id}"><span class="when">${icon('clock')}${esc(when)}</span><strong>${esc(subjectName(event.subjectId))}</strong><span>${event.start} – ${event.end}</span><span class="room">${icon('location')}${esc(room(event))}</span></button>`:
    `<a class="class-now" href="#/plan"><span class="when">${icon('plan')} Расписание</span><strong>${todayEv.length?'Пары закончились':'Нет занятий'}</strong><span>Открыть план →</span></a>`;
  const ring=`<a class="score" href="#/study/tasks" aria-label="Выполнено задач ${done} из ${tt.length}"><span class="orbit" style="--pct:${tt.length?done/tt.length*100:0}%"><b>${done}${tt.length?'<small>/'+tt.length+'</small>':''}</b></span><span>Задачи дня</span></a>`;
  const after=second?`<button class="later" data-act="event" data-id="${second.id}"><span class="lesson">${icon('book')}</span><span class="grow"><b>${esc(subjectName(second.subjectId))}</b><small>${esc(kindLabel(second.kind))}${second.room?' · '+esc(room(second)):''}</small></span><span class="later-time">${second.start}</span>${icon('next')}</button>`:'';
  const tasks=`<div class="day-heading"><h2>Мои задачи</h2><a href="#/study/tasks">Все задачи ${icon('next')}</a></div><section class="day-tasks">${pending.length?pending.slice(0,4).map(t=>`<div class="day-task"><label><input type="checkbox" data-act="task-toggle" data-id="${t.id}" aria-label="Выполнено · ${esc(t.title)}">${icon('check')}</label><button data-act="task-edit" data-id="${t.id}"><span>${esc(t.title)}</span>${t.dueDate<today?'<em>Просрочено</em>':t.dueTime?'<em>'+esc(t.dueTime)+'</em>':''}</button></div>`).join(''):'<button class="day-empty" data-act="quick-task">'+icon('plus')+'Добавить дело на сегодня</button>'}${pending.length>4?`<a class="day-empty" href="#/study/tasks">Ещё ${pending.length-4} →</a>`:''}</section>`;
  const running=activeFocusInfo();
  const focus=`<div class="fast-focus"><a href="#/focus">${icon('timer')}<b>Фокус</b><span>${running?'Идёт сессия':state.settings.focus.work+' мин'}</span></a><button aria-label="${running?'Вернуться к сессии':'Начать фокус'}" data-act="quick-focus">${icon(running?'next':'play')}</button></div>`;
  const sched=`<details class="card"><summary>Расписание на сегодня · ${todayEv.length}</summary>${todayEv.map(e=>evRow(e)).join('')}<a class="btn block" href="#/plan">Весь план</a></details>`;
  const nextCls=up.length?`<details class="card"><summary>Ближайшие дни</summary>${up.map(e=>evRow(e,true)).join('')}</details>`:'';
  // 5. дедлайны
  const dl = [];
  for (const t of activeTasks()) if (!t.completed && t.dueDate && t.dueDate > today && t.dueDate <= addDays(today, 21)) dl.push({ date: t.dueDate, title: t.title, sub: t.subjectId ? subjectName(t.subjectId) : 'Задача', id: t.id, kind: 'task' });
  for (const e of upcomingExams(today)) if (e.date <= addDays(today, 60)) dl.push({ date: e.date, title: e.title, sub: 'Зачёт / экзамен', kind: 'exam', subjectId: e.subjectId });
  dl.sort((a, b) => a.date.localeCompare(b.date));
  const deadlines = `<section class="card"><div class="hd"><h2>Ближайшие дедлайны</h2></div>${dl.length ? dl.slice(0, 6).map((x) => `<div class="item"><div class="grow"><div class="t">${esc(x.title)}</div><div class="s">${esc(x.sub)}</div></div><span class="badge ${x.kind === 'exam' ? 'bad' : ''}">${esc(fmtDate(x.date, 'wd'))}</span></div>`).join('') : emptyState('Дедлайнов нет. Задачи со сроком и даты зачётов появятся здесь.')}</section>`;

  // 6. цели на неделю
  const [wf, wt] = weekRange(today);
  const gw = state.goals.filter((g) => !g.completed && g.dueDate && g.dueDate <= wt);
  const goals = `<section class="card"><div class="hd"><h2>Цели на неделю</h2><a class="more" href="${href(['goals'])}">Все цели</a></div>${gw.length ? gw.map((g) => `<div class="item goal-row"><label class="check"><input type="checkbox" data-act="goal-toggle" data-id="${g.id}" aria-label="Выполнить · ${esc(g.title)}"></label><div class="grow"><div class="t">${esc(g.title)}</div><div class="s">${esc(g.category)} · до ${esc(fmtDate(g.dueDate, 'short'))}${g.dueDate < today ? ' · просрочено' : ''}</div></div></div>`).join('') : emptyState('Нет целей со сроком на этой неделе. <a href="' + href(['goals']) + '">Добавить цель</a>')}</section>`;

  // 7. прогресс за неделю
  const tw = activeTasks().filter((t) => (t.dueDate >= wf && t.dueDate <= wt) || (t.completedAt && completionDay(t) >= wf && completionDay(t) <= wt));
  const twDone = tw.filter((t) => t.completed).length;
  const gwAll = state.goals.filter((g) => g.dueDate >= wf && g.dueDate <= wt), gwDone = gwAll.filter((g) => g.completed).length;
  const bar = (a, b) => `<div class="bar" role="progressbar" aria-valuenow="${a}" aria-valuemin="0" aria-valuemax="${b}"><i style="width:${b ? Math.round((a / b) * 100) : 0}%"></i></div>`;
  const progress = `<section class="card"><h2>Прогресс за неделю</h2>${tw.length || gwAll.length ? `<div class="stack">${tw.length ? `<div><div class="row sp small"><span>Задачи</span><b class="num">${twDone} из ${tw.length}</b></div>${bar(twDone, tw.length)}</div>` : ''}${gwAll.length ? `<div><div class="row sp small"><span>Цели</span><b class="num">${gwDone} из ${gwAll.length}</b></div>${bar(gwDone, gwAll.length)}</div>` : ''}</div>` : emptyState('На этой неделе нет задач и целей со сроком — прогресс считать не из чего.')}</section>`;

  // 9. дисциплины
  const subs = semSubjects();
  const quick = `<section class="card"><div class="hd"><h2>Дисциплины</h2><a class="more" href="${href(['study'])}">Все</a></div>${subs.length ? `<div class="pills">${subs.map((s) => `<a class="pill" href="${href(['study', 'subject', s.id])}">${mark(s.color)}${esc(s.name)}</a>`).join('')}</div>` : emptyState('Дисциплин пока нет. Добавьте их в «Учёбе» или импортируйте расписание.')}</section>`;

  const glance=`<div class="glance">${next+ring}</div>`;
  const links=`<div class="shortcuts"><a href="#/study/journal">${icon('library')}Журнал</a><a href="#/stats">${icon('stats')}Статистика</a><a href="#/goals">${icon('goals')}Цели</a><a href="#/library">${icon('folder')}Файлы</a></div>`;
  return {title:'Сегодня',tab:'home',after:mount,html:`<div class="dashboard"><div>${hero+widgets({today:glance+after,tasks,focus,sched,nextCls,deadlines,progress,goals,quick},links)}</div></div>`};
};
act['quick-task']=()=>activeSemester()?taskSheet(null,false,todayISO()):act['new-semester']();
act['task-toggle'] = (el) => toggleTask(el.dataset.id);
act['goal-toggle'] = async el => {
  const done=el.checked;
  el.disabled=true;
  try {
    await toggleGoal(el.dataset.id);
    toast(done?'Цель выполнена и перенесена в историю':'Цель снова в активных',false,2200);
  } catch(e) { el.checked=!done; el.disabled=false; throw e; }
};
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


act.swap=()=>saveSettings({form:state.settings.form==='earth'?'moon':'earth'});
