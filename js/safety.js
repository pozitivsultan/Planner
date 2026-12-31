import {state,getMeta,setMeta,saveSettings,by,commit} from './store.js';
import {createBackup,inspectBackup,restoreBackup,downloadBlob} from './backup.js';
import {act,rerender} from './core.js';
import {sheet,toast,confirmDialog,icon} from './ui.js';
import {esc,fmtBytes,uid} from './util.js';
import {rewards} from './rewards.js';

let revision=0,timer,pending=Promise.resolve();
const date=t=>new Date(t).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
const getCopies=async()=>await getMeta('checkpoints')||[];
const history=async()=>await getMeta('changes')||[];
export function cancelCopies(){clearTimeout(timer);revision++}
export function checkpoint(force=false){
 const version=revision;
 const run=async()=>{
  if(version!==revision||!force&&state.settings.autoCopies===false)return;
  const list=await getCopies();
  const {blob}=await createBackup();
  if(version!==revision)return;
  // Replace only the newest slot for rapid edits, retain earlier recovery points.
  if(!force&&list[0]&&!list[0].manual&&Date.now()-list[0].start<600000){
    const first=list.shift();list.unshift({...first,time:Date.now(),blob});
  }else list.unshift({id:uid(),time:Date.now(),start:Date.now(),manual:force,blob});
  await setMeta('checkpoints',list.slice(0,3));
  return true;
 };
 pending=pending.catch(()=>{}).then(run);
 return pending;
}
export function safetyBoot(){
 const update=()=>{
  cancelCopies();
  timer=setTimeout(async()=>{
   try{
    const earned=rewards().filter(a=>a.earned).map(a=>a.key);
    const fresh=earned.filter(k=>!state.settings.earned?.includes(k));
    if(fresh.length){await saveSettings({earned});toast('Новое достижение · '+rewards().find(a=>a.key===fresh[0]).title);return}
    if(state.semesters.length)await checkpoint();
   }catch{toast('Не удалось создать автокопию. Проверьте свободное место.',true)}
  },2200);
 };
 window.addEventListener('planner-change',update);
 getCopies().then(list=>{if(!list.length&&state.semesters.length)update()});
}
export function safetyPanel(){
 return `<section class="card"><h2>Защита данных</h2>
 <label class="check"><input type="checkbox" data-onchange="autoCopies" ${state.settings.autoCopies===false?'':'checked'}>Локальные автокопии</label>
 <p class="muted small">Три последних архива на этом устройстве. За 10 минут изменения объединяются. Очистка данных браузера удалит и эти архивы. Храните отдельную копию вне планера.</p>
 <div class="btns"><button class="btn" data-act="copies">Копии</button><button class="btn" data-act="changes">${icon('trash')} Корзина и история</button></div></section>`;
}
act.autoCopies=el=>saveSettings({autoCopies:el.checked});
act.copies=async()=>{
 const copies=await getCopies();
 const r=sheet({title:'Локальные копии',hideSubmit:true,body:`<button class="btn primary block" type="button" data-now>Сохранить сейчас</button>
 <p class="muted small">Включены учебные данные, журнал и вложения. Аудиотека и загруженные 3D-модели хранятся отдельно.</p>
 ${copies.map((c,i)=>`<div class="item"><div class="grow">${date(c.time)}<div class="s">${fmtBytes(c.blob.size)}</div></div><button type="button" class="icon-btn" data-save="${i}" aria-label="Скачать">${icon('download')}</button><button class="btn sm" type="button" data-restore="${i}">Вернуть</button></div>`).join('')||'<p>Копий пока нет.</p>'}`});
 r.form.onclick=async e=>{
  const b=e.target.closest('button');if(!b)return;
  b.disabled=true;
  try{
   if(b.hasAttribute('data-now')){
    if(!await checkpoint(true))throw Error('Данные изменились во время сохранения. Повторите ещё раз.');
    r.close();return act.copies();
   }
   if(b.dataset.save!=null){const c=copies[b.dataset.save];downloadBlob(c.blob,'planner-'+c.time+'.zip');return}
   if(b.dataset.restore!=null){
    const c=copies[b.dataset.restore],info=await inspectBackup(c.blob);
    if(!info.ok)throw Error(info.problems.join(' '));
    if(!await confirmDialog('Заменить текущие данные копией от '+date(c.time)+'? Перед заменой сохраним текущее состояние.',{okText:'Вернуть'}))return;
    if(!await checkpoint(true))throw Error('Данные изменились. Повторите восстановление.');
    await restoreBackup(info);r.close();toast('Данные восстановлены');location.hash='#/home';
   }
  }catch(err){r.error(err.message)}finally{b.disabled=false}
 };
};
const names={tasks:'Задачи',goals:'Цели',subjects:'Дисциплины',materials:'Материалы',topics:'Темы',lectures:'Лекции',events:'Расписание',semesters:'Семестры',seminars:'Семинары',assessments:'Работы',sessions:'Фокус',series:'Серии',files:'Файлы',importLog:'Импорт'};
act.changes=async()=>{
 const rows=await history();
 const r=sheet({title:'Корзина и история',hideSubmit:true,body:'<p class="small muted">Последние 50 изменений. Удалённые записи можно вернуть вместе с вложениями. Восстановление всего архива начинает новую историю.</p>'+
 rows.map((row,i)=>`<div class="item"><div class="grow"><div class="t">${esc(row.label||names[row.store]||'Запись')}</div><div class="s">${date(row.time)} · ${row.deleted.length?'Удалено':row.new?'Создано':'Изменено'} · ${names[row.store]||''}</div></div>${row.deleted.length?`<button class="btn sm" type="button" data-revive="${i}">Вернуть</button>`:''}</div>`).join('')+(rows.length?'<button type="button" class="btn danger block" data-clear>Очистить историю</button>':'Пока нет изменений.')});
 r.form.onclick=async e=>{
  const b=e.target.closest('button');if(!b)return;
  try{
   if(b.hasAttribute('data-clear')){
    if(await confirmDialog('Очистить корзину и историю? Локальные копии сохранятся.',{danger:true})){await setMeta('changes',[]);r.close()}
    return;
   }
   const row=rows[b.dataset.revive];if(!row)return;
   b.disabled=true;
   const current=await history();
   if(!current.some(x=>x.id===row.id))throw Error('Откройте историю заново.');
   const exists=(store,id)=>!id||by(store,id)||row.deleted.some(([s,o])=>s===store&&o.id===id);
   const ops=[];
   for(const [s,o] of row.deleted){
    if(s!=='blobs'&&by(s,o.id))throw Error('Такая запись уже существует. Текущие данные сохранены.');
    if(!exists('subjects',o.subjectId)||!exists('semesters',o.semesterId)||!exists('series',o.seriesId))throw Error('Сначала верните исходную дисциплину или серию занятий.');
    if(s==='subjects'&&state.subjects.some(x=>x.semesterId===o.semesterId&&x.name.toLowerCase()===o.name.toLowerCase()))throw Error('Дисциплина с таким названием уже есть.');
    ops.push(['put',s,o]);
   }
   for(const [s,id,subjectId,stamp] of row.links||[]){
    const o=by(s,id);if(o&&!o.subjectId&&o.updatedAt===stamp)ops.push(['put',s,{...o,subjectId}]);
   }
   ops.push(['put','meta',{id:'changes',value:current.filter(x=>x.id!==row.id)}]);
   await commit(ops,{history:false});r.close();toast('Возвращено из корзины');
  }catch(err){r.error(err.message)}finally{b.disabled=false}
 };
};
