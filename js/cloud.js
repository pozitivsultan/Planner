import {checkpoint} from './safety.js';
import {act} from './core.js';
import {sheet,toast,confirmDialog} from './ui.js';
import {createBackup,inspectBackup,restoreBackup,downloadBlob} from './backup.js';
import {state} from './store.js';
const key="dh-cloud-v2";
let cfg=JSON.parse(localStorage.getItem(key)||'null'),auth='',busy=false,timer,changes=0;
const save=()=>localStorage.setItem(key,JSON.stringify(cfg));
function status(message){
 const box=document.getElementById('cloud-status');
 if(box)box.textContent=message;
}
export function cloudPanel(){
 return `<section class="card"><h2>Личное облако</h2><p class="small" id="cloud-status">${auth?'Подключено':cfg?'Введи пароль для продолжения':'Подключи свой сервер из комплекта Planner'}</p>
 <div class="btns"><button class="btn sm" data-act="connect">${auth?'Отключить':'Подключить'}</button>${auth?'<button class="btn sm" data-act="sync">Сверить</button><button class="btn sm" data-act="pull">Взять из облака</button><button class="btn sm" data-act="push">Заменить облако</button>':''}</div>
 <p class="small muted">Весь архив с вложениями до 128 МБ. Автоматический обмен во время работы приложения до перезагрузки. Пароль остаётся в памяти вкладки.</p></section>`;
}
async function request(method,body,version){
 const headers={Authorization:auth};
 if(version)headers['X-Version']=version;
 const res=await fetch(cfg.url,{method,headers,body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(60000)});
 const v=res.headers.get('X-Version');
 if(!res.ok||!v)throw Error(res.status===409?'Версия изменилась. Сверь копии.':res.status===413?'Архив больше 128 МБ':'Проверь сервер, пароль и сеть.');
 return {v,res};
}
async function sync(mode='auto'){
 if(!auth||busy||!navigator.onLine||mode==='auto'&&document.querySelector('.sheet'))return;
 busy=true;
 let mark=changes;
 try{
  const {v}=await request('HEAD');
  const conflict=v!==cfg.version&&(cfg.dirty||!cfg.version)&&v!=='empty';
  if(conflict&&!['push','pull'].includes(mode)){
   if(!cfg.conflict)toast('Две версии данных. Выбери копию в настройках.',true);
   cfg.conflict=true;save();status('Конфликт. Выбери, какую версию оставить.');return;
  }
  if(mode==='push'||v==='empty'&&mode!=='pull'||mode!=='pull'&&cfg.dirty){
   if(mode==='push'&&v!=='empty'&&!await confirmDialog('Заменить облачные данные этим устройством?'))return;
   const {blob}=await createBackup();
   if(changes!==mark)return;
   cfg.version=(await request('PUT',blob,v)).v;
  }else if(mode==='pull'||v!==cfg.version){
   if(v==='empty')throw Error('Облако пусто');
   if(mode==='pull'&&!await confirmDialog('Заменить данные устройства облачными? Сначала скачается местная копия.'))return;
   const remote=await request('GET');
   const info=await inspectBackup(await remote.res.blob());
   if(!info.ok||remote.v!==v)throw Error('Архив повреждён или изменился');
   if(mode==='pull'){const b=await createBackup();downloadBlob(b.blob,b.filename)}
   if(state.settings.autoCopies!==false&&mark===changes&&!await checkpoint(true))return;
   if(mark!==changes||document.querySelector('.sheet')||document.activeElement.matches('input,textarea'))return;
   await restoreBackup(info);mark++;cfg.version=v;
  }
  cfg.dirty=changes!==mark;cfg.conflict=false;save();
  status('Сверено в '+new Date().toLocaleTimeString());
 }catch(e){status(e.message);if(mode!=='auto')toast(e.message,true)}
 finally{busy=false}
}
function repaint(){window.dispatchEvent(new Event('ap-render'))}
act.connect=()=>{
 if(busy)return;
 if(auth){auth='';repaint();return}
 sheet({title:'Подключить облако',body:`<label class="fld">Адрес сервера<input name="url" type="url" required placeholder="https://cloud.example.org/sync"></label><label class="fld">Пароль аккаунта planner<input type="password" name="password" required></label><p class="small">Если облако пусто, весь планер загрузится автоматически.</p>`,
 onMount:el=>el.querySelector('[name=url]').value=cfg?.url||'',
 onSubmit:async(f,d)=>{
 const url=new URL(d.url);
 if(url.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(url.hostname))throw Error('Нужен HTTPS');
 if(cfg?.url!==url.href)cfg={url:url.href,dirty:true};
 auth='Basic '+btoa(String.fromCharCode(...new TextEncoder().encode('planner:'+d.password)));
 try{await request('HEAD')}catch(e){auth='';throw e}
 save();repaint();setTimeout(()=>sync('manual'),400);
 }});
};
for(const m of ['sync','push','pull'])act[m]=()=>sync(m);
window.addEventListener('planner-change',()=>{
 changes++;
 if(!cfg)return;
 cfg.dirty=true;save();clearTimeout(timer);timer=setTimeout(()=>sync(),3000);
});
setInterval(()=>{if(!document.hidden)sync()},30000);
window.addEventListener('online',()=>sync());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
export function disconnectCloud(){
 if(busy)throw Error('Дождись завершения синхронизации.');
 auth='';cfg=null;localStorage.removeItem(key);
}
