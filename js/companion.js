import {act,rerender} from './core.js';
import {sheet,toast,confirmDialog} from './ui.js';
import {state} from './store.js';
import {activeTasks,focusSeconds} from './calc.js';
import {todayISO,dayOfYear} from './util.js';

const forms={moon:'Пожиратель Луны',earth:'Освободитель Пустошей'};
const current=()=>state.settings.form==='earth'?'earth':'moon';
let db,view,epoch=0;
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
  const done=tasks.filter(t=>t.completed&&t.completedAt?.slice(0,10)===today).length;
  const due=tasks.find(t=>!t.completed&&t.dueDate===today);
  const minutes=Math.floor(focusSeconds(today,today)/60);
  if(hour>=22||hour<5)list.push('Уже поздно. Запиши первый шаг на завтра и дай себе выспаться.');
  if(done)list.push('Сегодня выполнено задач — '+done+'. Давай на минуту остановимся и заметим этот успех.');
  if(minutes>=25)list.push('Сегодня уже '+minutes+' мин сосредоточенной работы. Как насчёт разминки?');
  if(due)list.push('На сегодня есть «'+due.title.slice(0,34)+(due.title.length>34?'…':'')+'». С чего начнём?');
  if(hour>=5&&hour<12)list.push('Что хочется успеть до обеда? Давай оставим место для самого важного.');
  const id=current(),a=thoughts[id],i=dayOfYear(today)%a.length;
  return list.concat(a.slice(i),a.slice(0,i));
}
export function line(){
  const list=options();return list[pos[current()]%list.length];
}
act.phrase=e=>{
  const label=document.querySelector('.voice span');if(!label)return;
  const list=options(),id=current();
  preceding=label.textContent;
  do{label.textContent=list[++pos[id]%list.length]}while(label.textContent===preceding);
  view?.nod();
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
    label.animate([{opacity:.1,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:280});
};
function touch(e){
  act.phrase();
  const box=document.querySelector('.portrait');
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
  epoch++;view?.dispose();view=null;
}
export async function mount(){
  const canvas=document.querySelector('.portrait canvas'),id=current(),token=epoch;
  if(!canvas)return;
  const box=canvas.parentElement;
  box.querySelector('.still').onclick=touch;
  try{
    const file=await local(id);if(!file||token!==epoch)return;
    const engine=await import('./view3d.js');
    if(token!==epoch)return;
    const root=await engine.decode(file);
    if(token!==epoch){engine.release(root);return}
    box.classList.add('live');
    view=engine.display(canvas,root,touch,false);
    box.querySelector('.zoom3').onclick=e=>{const far=view.zoom();box.classList.toggle('far',far);e.currentTarget.setAttribute('aria-label',far?'Вернуть портрет':'Показать в полный рост')};
  }catch(err){
    if(token!==epoch)return;
    box.classList.remove('live');toast('3D недоступно. Проверьте WebGL и файл модели.',true);
  }
}
act.models=async()=>{
  const keys=Object.keys(forms),files=await Promise.all(keys.map(id=>local(id)));
  const dialog=sheet({title:'Модели на устройстве',hideSubmit:true,body:
    '<p class="muted">Выберите GLB со встроенными текстурами или ZIP с моделью PMX и текстурами. До 48 МБ. Используйте файлы из надёжных источников.</p>'+
    keys.map((id,i)=>'<section class="card"><h3>'+forms[id]+'</h3><p class="small">'+(files[i]?'3D · '+(files[i].size/1048576).toFixed(1)+' МБ':'Портрет')+'</p><label class="btn primary">'+(files[i]?'Заменить':'Добавить')+'<input hidden type="file" accept=".glb,.zip" data-model="'+id+'"></label> '+(files[i]?'<button type="button" class="btn" data-remove="'+id+'">Удалить</button>':'')+'</section>').join('')+
    '<p role="status"></p><p class="muted small">Коснитесь персонажа для новой реплики. Проведите в сторону, чтобы повернуть его. Модели остаются в этом браузере, без синхронизации и резервного копирования. Очистка данных сайта удалит их.</p>'});
  const form=dialog.form;
  form.onchange=async e=>{
    const file=e.target.files?.[0],id=e.target.dataset.model;if(!file)return;
    form.querySelectorAll('input,button').forEach(el=>el.disabled=true);
    const status=form.querySelector('[role=status]');status.textContent='Проверяю модель…';
    try{
      const engine=await import('./view3d.js');await engine.validate(file);
      if(!form.isConnected)return;
      await local(id,file);
      dialog.close();if(id!==current())await (await import('./store.js')).saveSettings({form:id});
      rerender();toast('Модель сохранена на устройстве');
    }catch(err){
      status.textContent='Не удалось добавить модель. '+err.message.slice(0,120);
      e.target.value='';form.querySelectorAll('input,button').forEach(el=>el.disabled=false);
    }
  };
  form.onclick=async e=>{
    const id=e.target.dataset.remove;
    if(id&&await confirmDialog('Для этого облика снова будет показан портрет.', {title:'Удалить модель?',okText:'Удалить',danger:true})){
      await local(id,null);dialog.close();rerender();
    }
  };
};
