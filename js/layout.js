import {state,saveSettings} from './store.js';
import {sheet,fld,inp,icon} from './ui.js';
import {act} from './core.js';

const labels={today:'Ближайшая пара и задачи',tasks:'Мои задачи',focus:'Быстрый фокус',sched:'Расписание',nextCls:'Ближайшие дни',deadlines:'Дедлайны',progress:'Прогресс',goals:'Цели',quick:'Дисциплины'};
const order=()=>[...new Set([...(Array.isArray(state.settings.widgets)?state.settings.widgets:[]),...Object.keys(labels)])].filter(k=>Object.hasOwn(labels,k));
const enabled=k=>!state.settings.hiddenWidgets?.includes(k);
export function widgets(values,links){
 const shown=order().filter(enabled),n=Math.min(3,Math.max(1,Math.ceil(shown.length/2)));
 return shown.slice(0,n).map(k=>values[k]).join('')+links+'</div><div class="extras">'+shown.slice(n).map(k=>values[k]).join('');
}
act.layout=()=>{
 const rows=order().map(k=>`<div class="item" data-widget="${k}"><label class="check grow"><input type="checkbox" name="${k}" ${enabled(k)?'checked':''}>${labels[k]}</label><button type="button" class="icon-btn" data-dir="-1" aria-label="Поднять">↑</button><button type="button" class="icon-btn" data-dir="1" aria-label="Опустить">↓</button></div>`).join('');
 const r=sheet({title:'Главный экран',body:fld('Как к вам обращаться',inp('nickname',state.settings.nickname,'maxlength="32" placeholder="Имя для приветствия"'))+
 '<p class="small muted">Выберите виджеты и задайте их порядок стрелками. Первые виджеты на планшете будут рядом с портретом.</p><div>'+rows+'</div>',
 onSubmit:(f,d)=>{const widgets=[...f.querySelectorAll('[data-widget]')].map(e=>e.dataset.widget);
 return saveSettings({nickname:d.nickname.trim(),widgets,hiddenWidgets:widgets.filter(k=>!d[k])})}});
 r.form.addEventListener('click',e=>{
 const b=e.target.closest('[data-dir]');if(!b)return;
 const row=b.closest('[data-widget]'),sibling=b.dataset.dir==='1'?row.nextElementSibling:row.previousElementSibling;
 if(!sibling)return;
 if(b.dataset.dir==='1')sibling.after(row);else sibling.before(row);
 b.focus();
 });
};
let prompt;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e});
window.addEventListener('appinstalled',()=>{prompt=null});
act.deviceInstall=async()=>{
 if(prompt){const p=prompt;prompt=null;await p.prompt();return}
 sheet({title:'Установка',hideSubmit:true,body:matchMedia('(display-mode: standalone)').matches||navigator.standalone?'<p>Планер уже открыт как приложение.</p>':'<h3>Android</h3><p>Откройте планер в Chrome. В меню ⋮ выберите «Добавить на главный экран» и «Установить».</p><h3>iPhone и iPad</h3><p>В Safari откройте «Поделиться» и выберите «На экран Домой».</p><p class="small muted">Перед сменой устройства или браузера сохраните копию в настройках. Восстановите её в установленном приложении, если оно открылось пустым.</p>'});
};
export function preferences(){
 return `<section class="card"><h2>Оформление и установка</h2><button class="item" data-act="layout">${icon('home')}Главный экран и имя</button><button class="item" data-act="atmosphere">${icon('settings')}Атмосфера и звук</button>
 <button class="item" data-act="deviceInstall">${icon('download')}Установить на устройство</button></section>`;
}
