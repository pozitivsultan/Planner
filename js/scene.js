import {act} from './core.js';
import {sheet,toast,icon} from './ui.js';
import {state,saveSettings} from './store.js';
import {esc} from './util.js';
import {soundButton} from './voice.js';

const key='planner-moon-atmosphere';
let prefs={weather:'rain',background:'study',rain:false,level:.4,music:.78,time:'auto',haptic:true};
try{Object.assign(prefs,JSON.parse(localStorage.getItem(key)))}catch{}
const drops=new Audio();
drops.preload='none';
drops.loop=true;
drops.src=new URL('../assets/rain.mp3',import.meta.url);
let active=false,working=false,duck=false,preview=false;
function volume(){
  drops.volume=prefs.level*(duck?.22:1);
  window.dispatchEvent(new CustomEvent('planner-volume',{detail:prefs.music*(duck?.32:1)}));
}
export function audioLevel(){return prefs.music}
function save(){try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}}
function rain(){
  volume();
  if(prefs.rain&&(active?working:preview&&document.documentElement.dataset.page==='focus')){
    if(drops.paused)drops.play().catch(e=>{if(e.name!=='AbortError')toast('Нажмите «Дождь», чтобы разрешить звук')});
  }else drops.pause();
  document.querySelectorAll('[data-act=rain]').forEach(b=>b.setAttribute('aria-pressed',String(prefs.rain)));
}
export function ambience(on,work){active=on;working=work;preview=false;if(!on)drops.pause();else rain()}
export function leaveScene(){preview=false;if(!active)drops.pause();document.body.classList.remove('immersive')}
window.addEventListener('planner-voice',e=>{duck=e.detail;volume()});
export function pulse(){if(prefs.haptic)navigator.vibrate?.(16)}
act.rain=()=>{prefs.rain=!prefs.rain;preview=prefs.rain;save();rain();pulse()};
export function getPeriod(){
  if(prefs.time!=='auto')return prefs.time;
  const h=new Date().getHours();
  return h<5||h>=22?'night':h<10?'dawn':h<17?'day':'dusk';
}
export function effects(){
  const el=document.querySelector('.portrait');if(!el)return;
  el.dataset.greet=state.settings.earned?.includes('seven')?'yes':'no';
  const focus=el.classList.contains('chamber');
  el.dataset.hour=getPeriod();el.dataset.eco=prefs.eco?'on':'off';
  el.dataset.weather=focus||prefs.weather!=='rain'||prefs.homeRain?prefs.weather:'clear';
  el.dataset.place=focus?prefs.background:'lake';
  if(!el.querySelector('.motes')){
    const fx=document.createElement('div');fx.className='motes';fx.setAttribute('aria-hidden','true');
    for(let i=0;i<42;i++){
      const n=document.createElement('i');
      n.style.cssText='left:'+((i*37)%101)+'%;--n:'+(i%7)+';--delay:-'+(i*.83)+'s';
      fx.append(n);
    }
    el.prepend(fx);
  }
  if(focus)rain();
}
act.atmosphere=()=>{
  const opts=(k,o)=>'<select name="'+k+'">'+Object.entries(o).map(([v,n])=>'<option value="'+v+'" '+(prefs[k]===v?'selected':'')+'>'+n+'</option>').join('')+'</select>';
  const range=(k,title)=>`<label class="fld">${title}<input type="range" min="0" max="1" step=".01" name="${k}" value="${prefs[k]}"></label>`;
  const r=sheet({title:'Атмосфера',hideSubmit:true,body:`<label class="fld">Фон фокуса${opts('background',{study:'Лунный кабинет',lake:'Озеро в горах',twilight:'Янтарный вечер',...(state.settings.earned?.includes('ten')?{aurora:'Полярное сияние'}:{}),...(state.settings.earned?.includes('hundred')?{violet:'Аметистовая ночь'}:{})})}</label>
    <label class="fld">Свет${opts('time',{auto:'По времени устройства',dawn:'Рассвет',day:'День',dusk:'Закат',night:'Ночь'})}</label>
    <label class="fld">Пейзаж${opts('weather',{clear:'Светлячки',rain:'Дождь',snow:'Снег',leaves:'Листопад',fog:'Туман',none:'Без эффектов'})}</label>
    <label class="check"><input type="checkbox" name="homeRain" ${prefs.homeRain?'checked':''}>Показывать дождь и на главной</label>
    <button class="btn" type="button" data-act="rain" aria-pressed="${prefs.rain}">Звук дождя</button>
    ${range('level','Громкость дождя')}${range('music','Громкость музыки')}
    <label class="check"><input type="checkbox" name="haptic" ${prefs.haptic?'checked':''}>Вибрация при касании</label>
    <label class="check"><input type="checkbox" name="eco" ${prefs.eco?'checked':''}>Экономия заряда · меньше частиц и кадров</label>
    <p class="muted small">Настройки сохраняются на этом устройстве. Во время реплик фон становится тише.</p>
    <button class="btn primary block" type="button" data-close>Готово</button>`});
  r.form.oninput=e=>{
    const f=e.target;if(!f.name)return;
    prefs[f.name]=f.type==='range'?Number(f.value):f.type==='checkbox'?f.checked:f.value;
    save();volume();effects();
  };
};
act.immerse=()=>{
  const on=document.body.classList.toggle('immersive');
  if(on)window.scrollTo(0,0);
  document.querySelector('.chamber canvas')?.dispatchEvent(new Event('refit'));
  document.querySelector('[data-act=immerse]')?.setAttribute('aria-label',on?'Вернуть управление':'Скрыть управление');
};
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&document.body.classList.contains('immersive'))act.immerse();
});
setInterval(()=>{
 const el=document.querySelector('.portrait');
 if(el&&!document.hidden&&el.dataset.hour!==getPeriod())el.dataset.hour=getPeriod();
},60000);
export function chamber(){
  return `<section class="portrait chamber">
    <button class="still" aria-label="Коснуться персонажа"></button>
    <canvas tabindex="0" role="button" aria-label="Коснитесь для реплики"></canvas>
    <div class="scene-controls">${soundButton()}<button class="model3" data-act="atmosphere" aria-label="Атмосфера">${icon('settings')}</button></div>
    <button class="zoom3" aria-label="В полный рост">${icon('cube')}${icon('collapse')}</button>
    <div class="dialogue"><button class="swap" data-act="swap" aria-label="Сменить облик"><b>Дань Хэн</b><i>${icon('switchForm')}</i></button>
    <button class="voice" data-act="phrase"><span aria-live="polite">Начнём с одной страницы. Я рядом.</span></button></div>
  </section>`;
}
export function ring(clock,label,subject){
  return `<div class="orbital"><div class="moon-clock">
    <div class="phase" id="phase">${esc(label)}</div>
    <div id="clock" role="timer" aria-live="off">${clock}</div>
    <div class="subject">${esc(subject||'Фокус')}</div>
  </div></div>`;
}
export function greeting(){
  const h=new Date().getHours(),name=state.settings.nickname?.trim();
  return (h<5?'Доброй ночи':h<12?'Доброе утро':h<18?'Добрый день':'Добрый вечер')+(name?', '+name:'')+'.';
}
