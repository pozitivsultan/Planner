import {state} from './store.js';
import {isoDate,addDays,todayISO} from './util.js';
import {sessionDate,activeTasks} from './calc.js';

export function rewards(){
 const dates=new Set(),tasks=activeTasks(),today=todayISO();
 let seconds=0,last='',run=0,best=0;
 for(const s of state.sessions)if(s.workSeconds>0){seconds+=s.workSeconds;dates.add(sessionDate(s))}
 for(const t of state.tasks)if(t.completed&&t.completedAt)dates.add(isoDate(new Date(t.completedAt)));
 for(const d of [...dates].sort()){run=last&&addDays(last,1)===d?run+1:1;best=Math.max(run,best);last=d}
 const cleared=tasks.some(t=>t.makeup&&t.completed)&&!tasks.some(t=>!t.completed&&(t.makeup||t.dueDate&&t.dueDate<today));
 const published=state.materials.some(m=>m.campus==='paper'&&m.done);
 return [
 ['ten','Первые 10 часов',seconds/3600,10,'Фон «Полярное сияние»'],
 ['seven','Неделя в ритме',best,7,'Новый жест приветствия'],
 ['clear','Закрыть все долги',+cleared,1,'Реплика об отдыхе'],
 ['paper','Первая публикация',+published,1,'Реплика о науке'],
 ['hundred','100 часов фокуса',seconds/3600,100,'Фон «Аметистовая ночь»'],
 ['month','30 дней подряд',best,30,'Реплика о постоянстве']
 ].map(([key,title,value,max,reward])=>({key,title,value,max,reward,earned:value>=max||state.settings.earned?.includes(key)}));
}
export function badges(){
 const list=rewards();
 return `<section class="card"><h2>Достижения · ${list.filter(a=>a.earned).length} из ${list.length}</h2><p class="small muted">В серию засчитывается каждый день с фокусом или выполненной задачей. Для закрытия долгов нужна хотя бы одна сданная отработка и ни одной просрочки.</p>${list.map(a=>`<div class="item"><span class="medal ${a.earned?'win':''}">${a.earned?'✦':'✧'}</span><div class="grow"><div class="t">${a.title}</div><div class="s">${a.reward}</div>${a.earned?'':`<progress class="bar" value="${a.value}" max="${a.max}"></progress>`}</div><b class="small">${a.earned?'✓':Math.floor(a.value)+'/'+a.max}</b></div>`).join('')}</section>`;
}
