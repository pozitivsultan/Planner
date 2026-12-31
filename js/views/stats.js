import { routes, act, href, parseHash, go } from '../core.js';
import { state, by, activeSemester, semSubjects, gradeList, subjectAverage, fmtAvg, put } from '../store.js';
import { esc, todayISO, addDays, fmtDuration, fmtDate, WD_SHORT, weekdayIdx, sortBy } from '../util.js';
import { emptyState, sheet, fld, inp, selectHtml, toast, mark } from '../ui.js';
import { weekRange, focusSeconds, semFocusSeconds, activeTasks } from '../calc.js';

function lineChart(points) {
  const W = 320, H = 150, pl = 26, pr = 8, pt = 10, pb = 22;
  const y = (v) => pt + (H - pt - pb) * (1 - (v - 2) / 3);
  const x = (i) => pl + (points.length === 1 ? 0 : (W - pl - pr) * (i / (points.length - 1)));
  const grid = [2, 3, 4, 5].map((v) => `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-dasharray="3 3"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.avg).toFixed(1)}`).join(' ');
  const dots = points.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.avg).toFixed(1)}" r="3.5" fill="var(--accent)"><title>${fmtDate(p.date, 'dmy')}: ${p.avg.toFixed(2)}</title></circle>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Динамика среднего балла">${grid}<path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linejoin="round"/>${dots}<text x="${pl}" y="${H - 4}">${fmtDate(points[0].date, 'dm')}</text><text x="${W - pr}" y="${H - 4}" text-anchor="end">${fmtDate(points[points.length - 1].date, 'dm')}</text></svg>`;
}
function barChart(days) {
  const W = 320, H = 130, pb = 22, max = Math.max(60, ...days.map((d) => d.sec)) ;
  const bw = 30, gap = (W - bw * 7) / 8;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Время работы за 7 дней">${days.map((d, i) => { const h = (H - pb - 16) * (d.sec / max); const x = gap + i * (bw + gap); return `<rect x="${x}" y="${H - pb - h}" width="${bw}" height="${Math.max(h, d.sec ? 2 : 0)}" rx="4" fill="var(--accent)" opacity="${d.today ? 1 : .65}"><title>${fmtDuration(d.sec)}</title></rect><text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${d.label}</text>${d.sec ? `<text x="${x + bw / 2}" y="${H - pb - h - 4}" text-anchor="middle">${Math.round(d.sec / 60)}м</text>` : ''}`; }).join('')}</svg>`;
}

routes.stats = () => {
  const sem = activeSemester();
  if (!sem) return { title: 'Статистика', tab: 'study', back: href(['study']), html: emptyState('Сначала создайте семестр.') };
  const { query } = parseHash();
  const subs = semSubjects();
  const sel = subs.find((s) => s.id === query.s) || null;
  // успеваемость
  const all = (sel ? [sel] : subs).flatMap((s) => gradeList(s.id));
  const dated = sortBy(all.filter((g) => g.date), 'date');
  let run = 0; const pts = dated.map((g, i) => { run += g.v; return { date: g.date, avg: run / (i + 1) }; });
  const overall = all.length ? all.reduce((a, g) => a + g.v, 0) / all.length : null;
  const perSubj = subs.map((s) => ({ s, ...subjectAverage(s.id) })).filter((x) => x.count);
  const grades = `<section class="card"><div class="hd"><h2>Успеваемость</h2><select data-onchange="stats-subject" aria-label="Дисциплина" style="width:auto;min-height:40px">${selectHtml('x', [['', 'Все дисциплины'], ...subs.map((s) => [s.id, s.name])], sel?.id || '').replace(/^<select[^>]*>|<\/select>$/g, '')}</select></div>
    <div class="row sp"><div><div class="muted small">Средний балл</div><div class="avg">${fmtAvg(overall)}</div></div><div class="muted small" style="text-align:right">оценок: ${all.length}</div></div>
    <div style="margin-top:10px">${pts.length >= 2 ? lineChart(pts) : emptyState(all.length ? 'Для графика нужно минимум две оценки с указанной датой.' : 'Оценок пока нет. Они появятся из журнала дисциплин.')}</div>
    ${!sel && perSubj.length ? `<div style="margin-top:10px">${perSubj.map((x) => `<div class="item">${mark(x.s.color)}<div class="grow t">${esc(x.s.name)}</div><span class="badge">${x.count}</span><b class="num" style="min-width:44px;text-align:right">${fmtAvg(x.avg)}</b></div>`).join('')}</div>` : ''}</section>`;
  // задачи
  const tasks = activeTasks(), done = tasks.filter((t) => t.completed).length, goal = sem.taskGoal || 0;
  const tasksCard = `<section class="card"><div class="hd"><h2>Учебные задачи</h2><button class="more" data-act="task-goal">${goal ? 'Изменить цель' : 'Задать цель'}</button></div>
    <div class="stat"><b class="num">${done}</b><span class="muted">выполнено${goal ? ` из ${goal} запланированных на семестр` : ''}</span></div>
    ${goal ? `<div class="bar" style="margin-top:8px" role="progressbar" aria-valuenow="${done}" aria-valuemax="${goal}"><i style="width:${Math.min(100, Math.round((done / goal) * 100))}%"></i></div>` : '<p class="muted small" style="margin-top:6px">Укажите, сколько задач вы хотите выполнить за семестр, — появится шкала прогресса.</p>'}<p class="muted small" style="margin:8px 0 0">Открытых задач: ${tasks.length - done}</p></section>`;
  // время
  const today = todayISO(), [wf, wt] = weekRange(today);
  const days = Array.from({ length: 7 }, (_, i) => { const d = addDays(today, i - 6); return { sec: focusSeconds(d, d), label: WD_SHORT[weekdayIdx(d)], today: d === today }; });
  const focus = `<section class="card"><h2>Интеллектуальная работа</h2><div class="metrics"><div><b style="font-size:19px">${esc(fmtDuration(focusSeconds(today, today)))}</b><span>сегодня</span></div><div><b style="font-size:19px">${esc(fmtDuration(focusSeconds(wf, wt)))}</b><span>неделя</span></div><div><b style="font-size:19px">${esc(fmtDuration(semFocusSeconds()))}</b><span>семестр</span></div></div><div style="margin-top:10px">${barChart(days)}</div></section>`;
  return { title: 'Статистика', tab: 'study', back: href(['study']), html: yearReport() + grades + analytics(sel,all) + tasksCard + focus };
};
act['stats-subject'] = (el) => go(['stats'], el.value ? { s: el.value } : {});
act['task-goal'] = () => {
  const sem = activeSemester();
  sheet({ title: 'Цель по задачам', body: fld('Сколько учебных задач выполнить за семестр', inp('goal', sem.taskGoal || '', 'type="number" min="0" max="9999" inputmode="numeric"'), '0 или пусто — цель не задана.'),
    onSubmit: async (f, d) => { const n = Number(d.goal || 0); if (!Number.isInteger(n) || n < 0 || n > 9999) throw new Error('Введите целое число от 0 до 9999.'); await put('semesters', { ...sem, taskGoal: n }); toast('Цель сохранена'); } });
};

import {isoDate,monthStart,addMonths,weekStart} from '../util.js';
const sumTime=arr=>arr.reduce((a,b)=>a+(b.workSeconds||0),0);
const local=stamp=>stamp?isoDate(new Date(stamp)):'';
const avg=gs=>fmtAvg(gs.length?gs.reduce((a,g)=>a+g.v,0)/gs.length:null);
function analytics(sel,grades){
 const id=activeSemester().id,subjects=semSubjects(),today=todayISO();
 const sessions=state.sessions.filter(s=>s.semesterId===id);
 const done=activeTasks().filter(t=>t.completedAt);
 const slots=state.seminars.filter(s=>(sel?s.subjectId===sel.id:subjects.some(x=>x.id===s.subjectId))&&(s.grade||s.absent||s.date&&s.date<=today));
 const missed=slots.filter(s=>s.absent).length;
 const row=(name,value)=>`<div class="item"><div class="grow">${esc(name)}</div><b>${esc(value)}</b></div>`;
 const byDay=(a,b)=>sessions.filter(s=>local(s.startedAt)>=a&&local(s.startedAt)<b);
 const productivity=(a,b)=>fmtDuration(sumTime(byDay(a,b)))+' · '+done.filter(t=>local(t.completedAt)>=a&&local(t.completedAt)<b).length;
 const week=weekStart(today),month=monthStart(today);
 const first=addDays(week,-77);
 const cells=Array.from({length:84},(_,i)=>{
   const d=addDays(first,i),seconds=sumTime(byDay(d,addDays(d,1))),n=done.filter(t=>local(t.completedAt)===d).length;
   const label=fmtDate(d,'dmy')+' · '+fmtDuration(seconds)+' · задач '+n;
   return `<button data-act="heat" aria-label="${label}" title="${label}" style="${seconds||n?'background:var(--accent);opacity:'+Math.min(1,.35+seconds/7200+n*.12):d>today?'visibility:hidden':''}"></button>`;
 }).join('');
 const total=grades.reduce((a,g)=>a+g.v,0);
 return `<section class="card"><h2>Посещаемость · ${esc(sel?.name||'Все предметы')}</h2>
 <h1>${slots.length?Math.round(100*(slots.length-missed)/slots.length)+'%':'—'}</h1>
 <p class="small">Пропусков ${missed} из ${slots.length}. Прошедшие семинары без отметки о пропуске считаются посещёнными.</p>
 <h2>Сколько нужно пятёрок?</h2>
 <label class="fld">Целевой средний балл<input id="target" type="number" step="0.01" min="2" max="5" value="4.5"></label>
 <button class="btn" data-act="forecast" data-count="${grades.length}" data-total="${total}">Рассчитать</button> <output id="forecast"></output></section>
 <section class="card"><h2>Активность за 12 недель</h2><p class="small">Все предметы семестра · насыщенность зависит от времени фокуса и выполненных задач.</p><div class="heat">${cells}</div><div id="heatlabel" class="small">Нажми на день для подробностей</div></section>
 <section class="card"><h2>Продуктивность</h2><p class="small">Время фокуса · закрытые задачи</p>
 ${row('Эта неделя',productivity(week,addDays(week,7)))+row('Прошлая неделя',productivity(addDays(week,-7),week))+row('Этот месяц',productivity(month,addMonths(month,1)))+row('Прошлый месяц',productivity(addMonths(month,-1),month))}</section>
 <section class="card"><h2>Подготовка по предметам</h2>${[...subjects,{name:'Без предмета',id:''}].map(s=>row(s.name,fmtDuration(sumTime(sessions.filter(x=>(x.subjectId||'')===s.id))))).join('')}</section>
 <section class="card"><h2>Семестры</h2><p class="small">Средний балл · фокус · закрытые задачи</p>${state.semesters.map(s=>row('Семестр '+s.number,avg(semSubjects(s.id).flatMap(x=>gradeList(x.id)))+' · '+fmtDuration(sumTime(state.sessions.filter(x=>x.semesterId===s.id)))+' · '+state.tasks.filter(x=>x.semesterId===s.id&&x.completed).length)).join('')}</section>`;
}
act.heat=el=>document.getElementById('heatlabel').textContent=el.title;
act.forecast=el=>{
 const target=Number(document.getElementById('target').value),n=Number(el.dataset.count),gap=target*n-Number(el.dataset.total);
 document.getElementById('forecast').textContent=target<2||target>5?'Введи от 2 до 5':!n?'Пока нет оценок':gap<=0?'Цель достигнута':target===5?'Точное 5 недостижимо':'Нужно пятёрок: '+Math.ceil(gap/(5-target)-1e-8);
};

function yearReport(){
 const today=todayISO(),week=weekStart(today),days=new Map(),hours=Array(24).fill(0);
 const day=d=>{if(!days.has(d))days.set(d,{time:0,n:0});return days.get(d)};
 for(const s of state.sessions){
   const d=local(s.startedAt);
   day(d).time+=s.workSeconds||0;
   if(d>=addDays(today,-29)&&d<=today)hours[new Date(s.startedAt).getHours()]+=s.workSeconds||0;
 }
 for(const t of state.tasks)if(t.completed&&t.completedAt)day(local(t.completedAt)).n++;
 const first=addDays(today,-364),peak=Math.max(...hours),best=hours.indexOf(peak);
 const cells=Array.from({length:365},(_,i)=>{
   const d=addDays(first,i),{time,n}=day(d),label=fmtDate(d,'dmy')+' · '+fmtDuration(time)+' · задач '+n;
   return `<button data-act="yearDay" aria-label="${label}" title="${label}" style="${i===0?'grid-row:'+(weekdayIdx(d)+1)+';':''}${time||n?'background:var(--accent);opacity:'+Math.min(1,.32+time/8400+n*.14):''}"></button>`;
 }).join('');
 const total=start=>Array.from({length:weekdayIdx(today)+1},(_,i)=>day(addDays(start,i))).reduce((v,x)=>({time:v.time+x.time,n:v.n+x.n}),{time:0,n:0});
 const now=total(week),prev=total(addDays(week,-7)),diff=now.time-prev.time;
 const tasks=activeTasks(),completed=tasks.filter(t=>t.completed).length;
 return `<section class="card"><div class="hd"><h2>Итоги недели</h2><span class="badge">${fmtDate(week,'dm')} – ${fmtDate(today,'dm')}</span></div>
 <div class="metrics"><div><b>${fmtDuration(now.time)}</b><span>фокус</span></div><div><b>${now.n}</b><span>задач закрыто</span></div></div>
 <p class="small">За те же дни прошлой недели — ${fmtDuration(prev.time)} и ${prev.n} задач.${diff?' Разница во времени '+(diff>0?'+':'−')+fmtDuration(Math.abs(diff))+'.':''}</p>
 <div class="s">В этом семестре выполнено ${tasks.length?Math.round(completed/tasks.length*100)+'% задач':'0 задач'}.</div>
 <a class="item" href="#/campus/awards">Мои достижения ${'›'}</a></section>
 <section class="card"><h2>Время фокуса по часам</h2><div class="hours">${hours.map((sec,h)=>`<button data-act="hourInfo" title="${h}:00 · ${fmtDuration(sec)}" aria-label="${h}:00 · ${fmtDuration(sec)}" style="height:${peak&&sec?Math.max(7,sec/peak*100):4}%"></button>`).join('')}</div>
 <div class="row sp small muted"><span>0</span><span>6</span><span>12</span><span>18</span><span>23</span></div>
 <p class="small" id="hourInfo">${peak?'Больше всего времени в сессиях с началом в '+best+':00–'+best+':59.':'Начните первую сессию.'}</p><div class="s">За 30 дней · по часу начала занятия</div></section>
 <section class="card"><h2>Последние 365 дней</h2><p class="s">Все семестры · ярче в дни с фокусом или выполненными задачами</p><div class="yearmap">${cells}</div><p id="yearInfo" class="small" aria-live="polite">Нажмите на день, чтобы увидеть результат.</p></section>`;
}
act.yearDay=el=>document.getElementById('yearInfo').textContent=el.title;
act.hourInfo=el=>document.getElementById('hourInfo').textContent=el.title;
