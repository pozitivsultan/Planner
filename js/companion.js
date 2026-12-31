import {greeting,pulse} from './scene.js';
import {speak,silence,toggleSpeech} from './voice.js';
import {act,rerender} from './core.js';
import {sheet,toast,confirmDialog} from './ui.js';
import {state,eventsOn} from './store.js';
import {activeTasks,focusSeconds} from './calc.js';
import {todayISO,isoDate,dayOfYear,nowHM} from './util.js';

const forms={moon:'Пожиратель Луны',earth:'Освободитель Пустошей'};
const current=()=>state.settings.form==='earth'?'earth':'moon';
let db,view,epoch=0,revision=0,stopWaiting;
export const portraitKey=()=>current()+':'+revision;
async function local(id,value){
  db??=new Promise((resolve,reject)=>{
    const req=indexedDB.open('planner-local-portraits',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('forms');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  const database=await db;
  return new Promise((resolve,reject)=>{
    const tx=database.transaction('forms',value===undefined?'readonly':'readwrite');
    const s=tx.objectStore('forms');
    const req=value===undefined?s.get(id):value===null?s.delete(id):s.put(value,id);
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error);
  });
}
const thoughts={
 moon:['Когда в голове шумно, запиши одну мысль. Остальные подождут.','Попробуй объяснить тему мне. Где запнёшься, там и начнём.','Не нужно помнить всё. Оставь себе одну хорошую подсказку.','Сделай вдох. Мы можем идти в твоём темпе.','Загляни в старые записи. Заметишь, как далеко ты продвинулся.','Перед новой главой вспомни одну вещь из предыдущей.','Если устал, посмотри в окно. Я подожду здесь.','Иногда лучший вопрос на сегодня — что стало понятнее?'],
 earth:['Выбери одно дело, которое сделает завтра легче.','Сложную задачу можно начать с черновика. Пусть он будет неровным.','Пять минут на первый шаг. Потом решишь, продолжать ли.','Открой конспект и найди самый трудный пример. Разберём его вместе.','Не сравнивай свой темп с чужим. Вспомни, откуда ты начал.','Сначала отметь то, что уже сделал. Это тоже часть пути.','Если застрял, смени подход. Попробуй нарисовать схему.','Отдохни без чувства вины. Силы понадобятся и завтра.']
};
const pos={moon:0,earth:0};
let preceding='';
function options(){
  const today=todayISO(),tasks=activeTasks(),hour=new Date().getHours(),list=[];
  const done=tasks.filter(t=>t.completed&&t.completedAt&&isoDate(new Date(t.completedAt))===today).length;
  const due=tasks.find(t=>!t.completed&&t.dueDate===today);
  const minutes=Math.floor(focusSeconds(today,today)/60);
  const now=nowHM(),up=eventsOn(today).find(e=>e.status!=='cancelled'&&e.end>now);
  const mins=x=>Number(x.slice(0,2))*60+Number(x.slice(3));
  if(up&&up.start>now&&mins(up.start)-mins(now)===30)list.push('До пары полчаса. Успеем повторить одну тему?');
  else if(up&&up.start>now&&mins(up.start)-mins(now)<=10)list.push('Скоро пара. Всё с собой?');
  if(hour>=22||hour<5)list.push('Уже поздно. Запиши первый шаг на завтра и дай себе выспаться.');
  if(done)list.push('Сегодня выполнено задач — '+done+'. Давай на минуту остановимся и заметим этот успех.');
  if(minutes>=25)list.push('Сегодня уже '+minutes+' мин сосредоточенной работы. Как насчёт разминки?');
  if(due)list.push('На сегодня есть «'+due.title.slice(0,34)+(due.title.length>34?'…':'')+'». С чего начнём?');
  if(hour>=5&&hour<12)list.push('Что хочется успеть до обеда? Давай оставим место для самого важного.');
  const earned=state.settings.earned||[];
  if(earned.includes('clear'))list.push('Ты уже закрывал все долги. Сегодня можно оставить время и для себя.');
  if(earned.includes('paper'))list.push('Помнишь свою первую публикацию? С какого вопроса начнётся следующая?');
  if(earned.includes('month'))list.push('Ты был здесь тридцать дней подряд. Один выходной этого не отменит.');
  const id=current(),a=thoughts[id],i=dayOfYear(today)%a.length;
  return list.concat(a.slice(i),a.slice(0,i));
}
export function line(){
  const list=options();return (pos[current()]?'':greeting()+' ')+list[pos[current()]%list.length];
}
act.sound=button=>{
  if(toggleSpeech(button))act.phrase();
  else toast('Озвучка выключена',false,1200);
};
act.phrase=e=>{
  const label=document.querySelector('.voice span');if(!label)return;
  label.parentElement.dataset.touched='1';
  if(!speak(label)){
    const list=options(),id=current();
    preceding=label.textContent;
    do{label.textContent=list[++pos[id]%list.length]}while(label.textContent===preceding);
  }
  view?.nod(e?.zone);
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
    label.animate([{opacity:.1,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:280});
};
function touch(e){
  const box=document.querySelector('.portrait');
  const bounds=box?.getBoundingClientRect();
  const x=e&&bounds?(e.clientX-bounds.left)/bounds.width:.67;
  const y=e&&bounds?(e.clientY-bounds.top)/bounds.height:.4;
  const zone=y<.27||Math.abs(x-.67)>.23?'hair':y>.58?'shoulder':'face';
  act.phrase({zone});pulse();
  if(!box||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const r=box.getBoundingClientRect();
  for(let i=0;i<8;i++){
    const dot=document.createElement('i');dot.className='spark';dot.textContent='✦';
    dot.style.left=(e?e.clientX-r.left:r.width/2)+'px';dot.style.top=(e?e.clientY-r.top:r.height*.4)+'px';
    box.append(dot);
    const a=i*Math.PI/4;
    dot.animate([{opacity:1},{opacity:0,transform:'translate('+Math.cos(a)*52+'px,'+Math.sin(a)*52+'px) scale(.25)'}],{duration:650}).onfinish=()=>dot.remove();
  }
}
export function unmount(){
  stopWaiting?.();stopWaiting=null;
  silence();epoch++;view?.dispose();view=null;
}
let moonFile;
const moonOff=()=>localStorage.getItem('planner-moon-portrait')==='1';
async function builtInMoon(){
  moonFile??=fetch(new URL('../assets/moon.glb',import.meta.url)).then(r=>{
    if(!r.ok)throw Error('Модель не загружена');
    return r.blob();
  }).catch(err=>{moonFile=null;throw err;});
  return moonFile;
}
export function mount(){
  const canvas=document.querySelector('.portrait canvas'),id=current(),token=epoch;
  if(!canvas)return;
  const box=canvas.parentElement;
  box.querySelector('.still').onclick=touch;
  // Defer texture decoding while onboarding or quickly navigating away.
  const overlays=document.getElementById('sheet-root');
  let timer;
  const observer=new MutationObserver(prepare);
  observer.observe(overlays,{childList:true});
  stopWaiting=()=>{clearTimeout(timer);observer.disconnect()};
  function prepare(){
    clearTimeout(timer);
    if(!overlays.childElementCount)timer=setTimeout(()=>{
      stopWaiting?.();stopWaiting=null;
      if(token===epoch&&canvas.isConnected)loadModel(canvas,id,token);
    },280);
  }
  prepare();
}
async function loadModel(canvas,id,token){
  const box=canvas.parentElement;
  try{
    if(id==='moon'&&moonOff())return;
    const file=await local(id) || (id==='moon'?await builtInMoon():null);
    if(!file||token!==epoch)return;
    const engine=await import('./view3d.js');
    if(token!==epoch)return;
    const root=await engine.decode(file);
    if(token!==epoch){engine.release(root);return}
    box.classList.add('live');
    view=engine.display(canvas,root,touch,false);
    view.mood?.(activeTasks().some(t=>t.completedAt&&isoDate(new Date(t.completedAt))===todayISO()));
    box.querySelector('.zoom3').onclick=e=>{const far=view.zoom();box.classList.toggle('far',far);e.currentTarget.setAttribute('aria-label',far?'Вернуть портрет':'Показать в полный рост')};
  }catch(err){
    if(token!==epoch)return;
    box.classList.remove('live');toast('3D недоступно. Проверьте WebGL и файл модели.',true);
  }
}
// Download directly from the publisher, never relay an archive via Planner.
const source='https://i0.hdslb.com/bfs/activity-plat/static/20250922/c5a22796cbc31f5e9b4f05b38ba40c0c/WzmqppcTIx.zip';
const terraHash='b1cfa287d90c4266c38c72953a18c3499a11a00005d7a35f1e43c7ac522096be';
async function fromPublisher(signal){
  const res=await fetch(source,{credentials:'omit',referrerPolicy:'no-referrer',signal});
  if(!res.ok||Number(res.headers.get('content-length'))>13326592)throw Error('Размер архива изменился');
  const bytes=await res.arrayBuffer();
  if(bytes.byteLength!==13326592)throw Error('Архив не получен');
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  if(Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')!==terraHash)
    throw Error('Источник изменился');
  return new Blob([bytes],{type:'application/zip'});
}
act.models=async()=>{
  const keys=['earth','moon'],files=await Promise.all(keys.map(id=>local(id)));
  const cards=keys.map((id,i)=>{
    const saved=files[i],earth=id==='earth';
    return `<section class="card">
      <h3>${forms[id]}</h3>
      <p class="small">${saved?'На устройстве · '+(saved.size/1048576).toFixed(1)+' МБ':earth?'Архив Bilibili · 12,7 МБ':'Встроенная 3D-модель · 11,9 МБ'}</p>
      ${earth&&!saved?`<button type="button" class="btn primary block" data-terra>Подключить 3D с Bilibili</button>
      <p class="small muted">Если ZIP уже скачан, выберите WzmqppcTIx.zip без распаковки.</p>`:''}
      ${earth?'':`<button type="button" class="btn primary block" data-moon>${moonOff()||current()!=='moon'?'Показать Пожирателя Луны в 3D':'Перейти к портрету'}</button>
      <p class="small muted">Встроенная модель · <a href="https://sketchfab.com/3d-models/star-rail-dan-heng-imbibitor-lunae-f886fed61987429eb5195bfaed4ecd50" target="_blank" rel="noopener">X9_YT</a> · MMD migusama · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY</a> · адаптация GLB</p>`}
      <p role="status"  data-status="${id}" class="small"></p>
      <button type="button" class="btn ${!earth&&!saved?'primary':''}" data-pick="${id}">${saved?'Заменить':earth?'Выбрать ZIP':'Выбрать файл'}</button>
      <input hidden type="file" accept=".glb,.zip,application/zip,application/x-zip-compressed,model/gltf-binary" data-model="${id}">
      ${saved?'<button type="button" class="btn" data-remove="'+id+'">Удалить</button>':''}
    </section>`;
  }).join('');
  const dialog=sheet({title:'Модели на устройстве',hideSubmit:true,body:cards+
    '<p class="muted small">Поддерживаются GLB и ZIP с PMX и текстурами до 48 МБ. Модели остаются в этом браузере. Очистка данных сайта удалит их.</p>'});
  const form=dialog.form,controller=new AbortController();
  const observer=new MutationObserver(()=>{
    if(!form.isConnected){controller.abort();observer.disconnect()}
  });
  observer.observe(dialog.el.parentNode,{childList:true});
  async function install(id,file){
    const status=form.querySelector('[data-status="'+id+'"]');
    const lock=value=>form.querySelectorAll('input,button').forEach(el=>el.disabled=value);
    lock(true);
    try{
      if(!file){
        status.textContent='Загружаю архив с Bilibili…';
        const timer=setTimeout(()=>controller.abort(),30000);
        try{file=await fromPublisher(controller.signal)}
        catch{
          status.textContent='Прямая загрузка недоступна. Нажмите «Выбрать ZIP» и откройте WzmqppcTIx.zip из загрузок.';
          form.querySelector('[data-terra]').hidden=true;
          form.querySelector('[data-terra]').style.display='none';
          return;
        }finally{clearTimeout(timer)}
      }
      status.textContent='Проверяю модель…';
      const engine=await import('./view3d.js');await engine.validate(file);
      if(!form.isConnected)return;
      await local(id,file);revision++;
      if(id==='moon')localStorage.removeItem('planner-moon-portrait');
      dialog.close();
      if(id!==current())await (await import('./store.js')).saveSettings({form:id});
      rerender();toast('Модель сохранена на устройстве');
    }catch(err){
      status.textContent='Не удалось добавить модель. '+err.message.slice(0,120);
    }finally{lock(false)}
  }
  form.onchange=e=>{
    const file=e.target.files?.[0];if(!file)return;
    e.target.value='';return install(e.target.dataset.model,file);
  };
  form.onclick=async e=>{
    if(e.target.matches('[data-moon]')){
      const hide=current()==='moon'&&!moonOff();
      localStorage.setItem('planner-moon-portrait',hide?'1':'0');revision++;
      dialog.close();
      if(current()!=='moon')await (await import('./store.js')).saveSettings({form:'moon'});
      rerender();return;
    }
    if(e.target.matches('[data-terra]'))return install('earth');
    if(e.target.dataset.pick)return form.querySelector('[data-model="'+e.target.dataset.pick+'"]').click();
    const id=e.target.dataset.remove;
    if(id&&await confirmDialog(id==='moon'?'Удалить свою модель и вернуть встроенную?':'Для этого облика снова будет показан портрет.', {title:'Удалить модель?',okText:'Удалить',danger:true})){
      await local(id,null);revision++;if(id==='moon')localStorage.removeItem('planner-moon-portrait');dialog.close();rerender();
    }
  };
};

export function celebrate(){view?.mood?.(true);view?.nod('proud')}
