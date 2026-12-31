import {safetyBoot} from './safety.js';
import {effects,leaveScene,pulse} from './scene.js';
import {unmount,portraitKey,celebrate} from "./companion.js";
import * as S from './store.js';
import { act, routes, parseHash, href, rerender } from './core.js';
import './views/home.js'; import './views/plan.js'; import './views/study.js'; import './views/library.js';
import './views/goals.js'; import './views/stats.js'; import './views/settings.js';
import { bootFocus } from './views/focus.js';
import { setUnread } from './views/home.js';
import { icon, toast, closeAllSheets, openFile } from './ui.js';
import { checkReminders, loadInbox } from './reminders.js';
import { todayISO, addDays, esc } from './util.js';

const TABS = [['home','Сегодня'],['plan','План'],['add','Добавить'],['tasks','Задачи'],['study','Учёба']];
const $ = (id) => document.getElementById(id);
let prevHash = '#/home', lastKey = '', raf = 0;

function applyTheme() {
  const t = S.state.settings?.theme || 'light';
  document.documentElement.dataset.theme = t;
  document.documentElement.dataset.form=S.state.settings.form==='earth'?'earth':'moon';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());
}
function shell() {
  $('tabbar').innerHTML = `<div class="in">${TABS.map(([k, l]) => k==='add'?`<button data-act="quick-task" class="tab new-day" aria-label="Новая задача на сегодня"><span>${icon('plus')}</span></button>`:`<a class="tab" data-tab="${k}" href="${href(k==='tasks'?['study','tasks']:[k])}">${icon(k === 'study' ? 'study' : k)}<span>${l}</span></a>`).join('')}</div>`;
}
function render() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(doRender);
}
function doRender() {
  const page=parseHash().parts[0]||'home';
  if(page!=='focus')leaveScene();
  const previous=document.querySelector('#view .portrait');
  const reuse=previous && previous.dataset.key===portraitKey() && previous.classList.contains('chamber')===(page==='focus') && ['home','focus'].includes(page);
  if(!reuse)unmount();
  applyTheme();
  const { parts, query } = parseHash();
  const key = parts[0] || 'home';
  document.documentElement.dataset.page=key;
  let r;
  try { r = (routes[key] || routes.home)(parts, query); }
  catch (e) { console.error(e); r = { title: 'Ошибка', html: `<div class="notice bad">Не удалось показать экран: ${esc(e.message)}</div><a class="btn" href="#/home">На главную</a>` }; }
  const back = r.back === 'back' ? (prevHash && !prevHash.includes('settings') ? prevHash : href(['home'])) : r.back;
  $('top').innerHTML = `<div class="left">${back ? `<a class="icon-btn" href="${back}" aria-label="Назад">${icon('back')}</a>` : ''}<h1>${esc(r.title)}</h1></div><a class="icon-btn gear" href="${href(['settings'])}" aria-label="Настройки">${icon('settings')}</a>`;
  const y = window.scrollY, hash = location.hash;
  $('view').innerHTML = r.html;
  document.title = `${r.title} — Planner Moon`;
  const cur = key==='study'&&parts[1]==='tasks'?'tasks':r.tab||key;
  document.querySelectorAll('.tab').forEach((t) => (t.dataset.tab === cur ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current')));
  if (hash !== lastKey) window.scrollTo(0, 0); else window.scrollTo(0, y);
  lastKey = hash;
  const portrait=document.querySelector('#view .portrait');
  if(reuse && portrait){
    // Retain camera angle, running idle action and playing line during dashboard refreshes.
    for(const selector of (page==='home'?['.sky','.date-hero']:[]))
      previous.querySelector(selector).replaceWith(portrait.querySelector(selector));
    if(!previous.querySelector('.voice').dataset.touched)
      previous.querySelector('.voice span').textContent=portrait.querySelector('.voice span').textContent;
    portrait.replaceWith(previous);
    if(page==='focus')r.after?.(true);
  }else{
    if(reuse)unmount();
    if(portrait)portrait.dataset.key=portraitKey();
    r.after?.();
  }
  effects();
}

document.addEventListener('click', (e) => {
  const o = e.target.closest('[data-open]');
  if (o) { e.preventDefault(); openFile(o.dataset.open).catch((er) => toast(er.message, true)); return; }
  const el = e.target.closest('[data-act]');
  if (!el || !act[el.dataset.act]) return;
  if(['goal-toggle','task-toggle'].includes(el.dataset.act)&&el.checked)celebrate();
  if(['goal-toggle','task-toggle','focus-start','focus-finish','swap','quick-focus'].includes(el.dataset.act))pulse();
  if (el.tagName === 'A') e.preventDefault();
  Promise.resolve(act[el.dataset.act](el, e)).catch((er) => { console.error(er); toast(er.message || String(er), true); });
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-onchange]');
  if (el && act[el.dataset.onchange]) Promise.resolve(act[el.dataset.onchange](el, e)).catch((er) => { console.error(er); toast(er.message || String(er), true); });
});
window.addEventListener('hashchange', (e) => { prevHash = e.oldURL ? '#' + e.oldURL.split('#')[1] : prevHash; closeAllSheets(); render(); });
window.addEventListener('ap-render', render);
window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); toast(e.reason?.message || 'Произошла ошибка', true); });

let lastUnread=0,lastMinute='';
async function runReminders() {
  const minute=Math.floor(Date.now()/60000);
  if(lastMinute!==minute && ['home','plan','stats'].includes(parseHash().parts[0]) && !document.querySelector('.sheet') && !document.activeElement.matches('select,input')){
    render();lastMinute=minute;
  }
  try {
    const fresh = await checkReminders();
    const inbox = await loadInbox();
    setUnread(inbox.length);
    if (fresh.length) { toast(`Напоминание: ${fresh[0].title}`); }
    if (location.hash.startsWith('#/home') && inbox.length!==lastUnread) rerender();
    lastUnread=inbox.length;
  } catch (e) { console.warn('reminders', e); }
}

async function boot() {
  shell();
  try { await S.init(); }
  catch (e) { $('view').innerHTML = `<div class="notice bad"><b>Не удалось открыть хранилище данных.</b><br>${esc(e.message)}<br><br>Если вы открыли приложение в приватном режиме или браузер запрещает хранение данных сайта, включите хранение и обновите страницу.</div>`; return; }
  S.onChange(render);safetyBoot();
  applyTheme();
  await bootFocus();
  await S.ensureHorizon(addDays(todayISO(), 120));
  if (!location.hash) history.replaceState(null, '', href(['home']));
  doRender();
  if (!S.activeSemester()) act['new-semester']();
  runReminders();
  setInterval(runReminders, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) runReminders(); });
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Доступна новая версия. Закройте и откройте приложение, чтобы обновиться.', false, 9000); }); });
    }).catch((e) => console.warn('SW', e));
  }
}
boot();
window.__ap = { S, act, render }; // для автоматических тестов
