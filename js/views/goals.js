import {routes,act} from '../core.js';
import {state} from '../store.js';
import {esc,fmtDate,isoDate,todayISO,sortBy} from '../util.js';
import {icon,emptyState} from '../ui.js';
import {goalSheet} from './shared.js';

function row(g){
  const done=g.completed;
  const due=g.dueDate?' · до '+fmtDate(g.dueDate,'wd')+(g.dueDate<todayISO()?' · просрочено':''):'';
  const date=done?(g.completedAt?' · '+fmtDate(isoDate(new Date(g.completedAt)),'wd'):''):due;
  return `<div class="item goal-row">
    <label class="check"><input type="checkbox" data-act="goal-toggle" data-id="${esc(g.id)}" ${done?'checked':''} aria-label="${done?'Вернуть в активные':'Выполнить'} · ${esc(g.title)}"></label>
    <button class="grow" data-act="goal-edit" data-id="${esc(g.id)}">
      <div class="t">${esc(g.title)}</div><div class="s">${esc(g.category)}${esc(date)}</div>
    </button>
  </div>`;
}
routes.goals=parts=>{
  const history=parts[1]==='history';
  const open=sortBy(state.goals.filter(g=>!g.completed),g=>g.dueDate||'9999');
  const done=state.goals.filter(g=>g.completed).sort((a,b)=>(b.completedAt||'').localeCompare(a.completedAt||''));
  const cats=[...new Set(open.map(g=>g.category))];
  const tabs=`<nav class="seg goal-tabs" aria-label="Список целей">
    <a class="${history?'':'on'}" href="#/goals">Активные · ${open.length}</a>
    <a class="${history?'on':''}" href="#/goals/history">История · ${done.length}</a>
  </nav>`;
  const content=history
    ?(done.length?`<section class="card"><h2>Достигнутые цели</h2><p class="muted small">Снимите отметку, чтобы вернуть цель.</p>${done.map(row).join('')}</section>`:emptyState('Здесь появятся выполненные цели.'))
    :(open.length?cats.map(c=>`<section class="card"><h2>${esc(c)}</h2>${open.filter(g=>g.category===c).map(row).join('')}</section>`).join('')
      :emptyState(done.length?'Все цели достигнуты.':'Добавьте первую цель. Срок и напоминание можно указать позже.'));
  const add=`<div class="fab-row"><button class="btn primary" data-act="goal-new">${icon('plus','sm')} Новая цель</button></div>`;
  return {title:'Цели',tab:'goals',back:history?'#/goals':'#/home',html:tabs+content+(history?'':add)};
};
act['goal-new']=()=>goalSheet();
act['goal-edit']=el=>goalSheet(el.dataset.id);
