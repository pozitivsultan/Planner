import {toast} from './ui.js';

const key='planner-moon-speech';
const lines=[
  'Доброе утро. Давай по одной странице за раз.',
  'Сделай вдох. Я побуду рядом.',
  'Если застрял, попробуй объяснить это мне.',
  'Ты не сдался. Я заметил.',
  'Уже поздно. Давай закончим завтра.',
  'Отдохни немного. На сегодня ты сделал достаточно.'
];
let enabled=true, last=-1, player;
try { enabled=localStorage.getItem(key)!=='off'; } catch {}

export function soundButton(){
  return `<button class="sound" data-act="sound" aria-label="Озвучка" aria-pressed="${enabled}">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 9h4l5-4v14l-5-4H3Z"/>
      <path class="waves" d="M16 8q3 4 0 8m3-11q5 7 0 14"/>
      <path class="mute" d="m16 10 5 5m0-5-5 5"/>
    </svg></button>`;
}

export function silence(){
  player?.pause();
  player=null;
}
document.addEventListener('visibilitychange',()=>{ if(document.hidden)silence(); });
export function toggleSpeech(button){
  enabled=!enabled;
  button.setAttribute('aria-pressed',String(enabled));
  if(!enabled)silence();
  try { localStorage.setItem(key,enabled?'on':'off'); } catch {}
  return enabled;
}

export function speak(label){
  if(!enabled)return false;
  const h=new Date().getHours();
  const order=h>=22||h<5?[4,5,1,2,3]:h<12?[0,1,2,3]:[1,2,3];
  last=order[(order.indexOf(last)+1)%order.length];
  label.textContent=lines[last];
  silence();
  const clip=player=new Audio(new URL('../assets/voice/'+last+'.mp3',import.meta.url));
  clip.play().catch(()=>{
    if(player===clip)toast('Не удалось воспроизвести голос. Реплика доступна в тексте.',true);
  });
  return true;
}
