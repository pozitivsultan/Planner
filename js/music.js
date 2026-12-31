import {audioLevel} from './scene.js';
import {act} from './core.js';
import {sheet,toast,confirmDialog,icon} from './ui.js';
import {esc} from './util.js';

const tags=['Дисциплина','ЭстетикаВрача','Соперничество','НочнойФокус','Романтика','Спокойствие'];
const catalog=`HELLBLADE|discipline|02
The Living Tombstone|My Ordinary Life|20
Hardtekk|Give Me Everything (Tonight) · The Dark Triad Song|02
Øfdream|Thelema|31
MARINA|Oh No!|20
MARINA|Are You Satisfied?|12
The Neighbourhood|Softcore|34
Crystal Castles|Kerosene|30
Crystal Castles|Transgender|32
Mr.Kitty|After Dark|34
Pastel Ghost|Dark Beach|35
Mareux|The Perfect Girl|34
Lady Gaga|Bloody Mary (Slowed)|21
Billie Eilish|you should see me in a crown|20
NEONI|DARKSIDE|02
Unlike Pluto & Mike Taylor|Everything Black|30
Imagine Dragons|Whatever It Takes|01
Ludovico Einaudi|Experience|15
DNCE|Cake By The Ocean|42
MKTO|Classic|42
IU|Love wins all|45
Jung Kook|Seven|41
Arctic Monkeys|I Wanna Be Yours|43
Stephen Sanchez|Until I Found You|45
Lana Del Rey|Young and Beautiful|41
The Neighbourhood|Sweater Weather|43
d4vd|Here With Me|45
TV Girl|Lovers Rock|45
Cigarettes After Sex|Apocalypse|35
BØRNS|Past Lives|15
DVRST|Close Eyes|03
INTERWORLD|METAMORPHOSIS|02
LXST CXNTURY|ODIUM|30
Kordhell|Murder In My Mind|20
M83|Solitude (Felsmann + Tiley Reinterpretation)|35
Hans Zimmer|Cornfield Chase|13
Hans Zimmer|Time|15
VØJ & Narvent|Memory Reboot|31
Narvent|Fainted|35
HOME|Resonance|53`.split('\n').map((row,i)=>{
  const [artist,title,codes]=row.split('|');
  return {id:String(i+1),artist,title,tags:[...codes].map(k=>'#'+tags[k])};
});

let db, saved=new Set(), selected, queue=[], follow=false, running=false, session=false;
const audio=new Audio();
audio.volume=audioLevel();
window.addEventListener('planner-volume',e=>audio.volume=e.detail);
function storage(method,...args){
  db??=new Promise((resolve,reject)=>{
    const req=indexedDB.open('planner-focus-audio',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('tracks');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  return db.then(database=>new Promise((resolve,reject)=>{
    const tx=database.transaction('tracks',method.startsWith('get')?'readonly':'readwrite');
    const req=tx.objectStore('tracks')[method](...args);
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error);
  }));
}
function paint(){
  const el=document.querySelector('[data-music]');
  if(!el)return;
  el.querySelector('strong').textContent=selected?.title||'Музыка для фокуса';
  el.querySelector('small').textContent=selected?selected.artist+' · '+(!audio.paused?'Играет':follow?'С таймером':'Пауза'):'40 треков · Выбрать по настроению';
  el.querySelector('[data-act=musicPlay]').hidden=!selected;
  el.querySelector('[data-act=musicPlay]').innerHTML=audio.paused?icon('play'):'Ⅱ';
  el.querySelector('[data-act=musicPlay]').setAttribute('aria-label',audio.paused?'Слушать':'Приостановить');
  el.querySelector('[data-act=musicNext]').hidden=queue.length<2;
  el.querySelector('input').hidden=!selected;
  el.querySelector('input').value=audio.duration?audio.currentTime/audio.duration*1000:0;
}
export function musicCard(){
  return `<section class="card focus-music" data-music>
    <button data-act="musicList" class="music-open"><span>♫</span><div><strong>Музыка для фокуса</strong><small></small></div></button>
    <button hidden class="btn" data-act="musicPlay"></button>
    <button hidden class="btn" data-act="musicNext" aria-label="Следующий трек">❯</button>
    <input hidden type="range" min="0" max="1000" aria-label="Перемотка">
  </section>`;
}
export function mountMusic(){
  const slider=document.querySelector('[data-music] input');
  if(slider)slider.oninput=()=>{if(audio.duration)audio.currentTime=audio.duration*slider.value/1000;};
  paint();
}
audio.ontimeupdate=()=>{
  const slider=document.querySelector('[data-music] input');
  if(slider&&audio.duration&&!slider.matches(':active'))slider.value=audio.currentTime/audio.duration*1000;
};
audio.onplay=audio.onpause=paint;
function play(){
  follow=true;
  const src=audio.src;
  audio.play().catch(e=>{
    if(e.name==='AbortError'||audio.src!==src)return;
    follow=false;paint();
    toast(e.name==='NotAllowedError'?'Нажмите ▶ для запуска музыки':'Не удалось проиграть файл. Выберите другой формат.',true);
  });
}
function clear(){
  follow=false;audio.pause();
  if(audio.src)URL.revokeObjectURL(audio.src);
  audio.removeAttribute('src');audio.load();selected=null;queue=[];paint();
}
function choose(track,file,items){
  clear();selected=track;queue=items;
  audio.src=URL.createObjectURL(file);
  if(!session||running)play();else follow=true;
  paint();
}
export function syncMusic(active,working){
  session=active;running=working;
  if(!active){audio.pause();follow=false;audio.currentTime=0;}
  else if(follow){if(working)play();else audio.pause();}
  paint();
}
act.musicPlay=()=>{
  if(audio.paused)play();else {follow=false;audio.pause();}
  paint();
};
act.musicNext=async()=>{
  const before=selected;
  if(!before||!queue.length)return;
  const next=queue[(queue.indexOf(before)+1)%queue.length];
  const file=await storage('get',next.id);
  if(selected===before&&file)choose(next,file,queue);
};
audio.onended=()=>{if(follow)act.musicNext().catch(()=>toast('Не удалось открыть следующий трек',true));};

function localTracks(){
  for(let i=catalog.length-1;i>=0;i--)if(catalog[i].local)catalog.splice(i,1);
  for(const id of saved)if(id.startsWith('local:')){
    const name=decodeURIComponent(id.slice(6));
    catalog.push({id,title:name.replace(/\.[^.]+$/,''),artist:'Моя музыка',tags:[],local:true});
  }
}
act.musicList=async()=>{
  try{saved=new Set(await storage('getAllKeys'));localTracks();}
  catch{return toast('Хранилище аудио недоступно в этом браузере',true);}
  const dialog=sheet({title:'Музыка для фокуса',hideSubmit:true,onSubmit:()=>false,body:`
    <input type="search" placeholder="Трек, исполнитель или хэштег" aria-label="Поиск музыки">
    <div class="music-tags"></div>
    <p class="small muted">Нажмите «＋» у песни и выберите свой аудиофайл. Он останется в этом браузере. В очередь попадут доступные треки из выбранного списка.</p>
    <input type="file" hidden accept="audio/*,.mp3,.m4a,.flac,.ogg,.wav">
    <label class="btn block">Добавить несколько треков<input hidden multiple type="file" accept="audio/*,.mp3,.m4a,.flac,.ogg,.wav"></label>
    <div class="tracks"></div>`});
  const f=dialog.form, picker=f.querySelector('[type=file]'), search=f.querySelector('[type=search]');
  let tag='',pending,visible=[];
  function render(){
    const filters=['','На устройстве',...tags.map(t=>'#'+t)];
    f.querySelector('.music-tags').innerHTML=filters.map((t,i)=>`<button type="button" class="btn" aria-pressed="${tag===t}" data-filter="${i}">${t||'Все'}${i===1?' · '+saved.size:''}</button>`).join('');
    visible=catalog.filter(t=>(!tag||(tag===filters[1]?saved.has(t.id):t.tags.includes(tag)))&&[t.artist,t.title,...t.tags].join(' ').toLowerCase().includes(search.value.toLowerCase().trim()));
    f.querySelector('.tracks').innerHTML=visible.map(t=>`<div class="track-row">
      <button type="button" class="item" data-song="${esc(t.id)}">
      <span>${saved.has(t.id)?'▶':'＋'}</span><div class="grow"><div class="t">${esc(t.title)}</div><div class="s">${esc(t.artist)}</div><small>${t.tags.join(' ')}</small></div></button>
      ${saved.has(t.id)?`<button type="button" class="icon-btn" data-drop="${esc(t.id)}" aria-label="Убрать файл ${esc(t.title)}">×</button>`:''}</div>`).join('')||'<p>Здесь пока нет треков. Выберите «Все» или измените поиск.</p>';
    f.querySelector('.music-tags').onclick=e=>{
      const i=e.target.closest('[data-filter]')?.dataset.filter;
      if(i!=null){tag=filters[i];render();}
    };
  }
  search.oninput=render;f.onsubmit=e=>e.preventDefault();
  function start(t,file){choose(t,file,visible.filter(x=>saved.has(x.id)));dialog.close();}
  f.onclick=async e=>{
    const b=e.target.closest('button');if(!b)return;
    const {song,drop}=b.dataset;
    try{
      if(drop){
        if(!await confirmDialog('Убрать локальную копию из планера? Исходный файл останется на телефоне.',{okText:'Убрать'}))return;
        await storage('delete',drop);saved.delete(drop);localTracks();
        if(selected?.id===drop)clear();else queue=queue.filter(x=>x.id!==drop);
        paint();render();
      }else if(song){
        pending=catalog.find(t=>t.id===song);
        if(!saved.has(song)){picker.value='';picker.click();return;}
        const track=pending,file=await storage('get',song);
        if(file)start(track,file);else {saved.delete(song);render();}
      }
    }catch{dialog.error('Не удалось открыть хранилище музыки.');}
  };
  const batch=f.querySelector('[multiple]');
  batch.onchange=async()=>{
    let added=0,skipped=0;batch.disabled=true;
    try{
      for(const file of batch.files){
        const id='local:'+encodeURIComponent(file.name);
        if(!file.size||saved.has(id)||(!file.type.startsWith('audio/')&&!/\.(mp3|m4a|flac|ogg|wav)$/i.test(file.name))){skipped++;continue}
        await storage('put',file,id);saved.add(id);added++;
      }
      toast('Добавлено треков — '+added+(skipped?' · пропущено — '+skipped:''));
    }catch{dialog.error('Удалось добавить '+added+'. Проверьте свободное место.')}
    finally{batch.disabled=false;batch.value='';localTracks();search.value='';tag='На устройстве';render()}
  };
  picker.onchange=async()=>{
    const file=picker.files[0],track=pending;if(!file)return;
    try{
      await storage('put',file,track.id);saved.add(track.id);
      if(f.isConnected)start(track,file);
    }catch{dialog.error('Не удалось сохранить файл. Проверьте свободное место.');}
  };
  render();
};
