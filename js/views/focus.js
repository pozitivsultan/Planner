import {chamber,ring,ambience} from '../scene.js';
import {mount,celebrate} from '../companion.js';
import {praise} from '../voice.js';
import {mountMusic,musicCard,syncMusic} from '../music.js';
import { routes, act, href, rerender } from '../core.js';
import { state, by, semSubjects, activeSemester, getMeta, setMeta, put, del, saveSettings, subjectName } from '../store.js';
import { esc, uid, nowISO, fmtClock, fmtDuration, fmtDate, isoDate, todayISO, sortBy } from '../util.js';
import { icon, mark, emptyState, sheet, fld, inp, selectHtml, toast, confirmDialog, chips } from '../ui.js';
import { focusSeconds, weekRange, semFocusSeconds, sessionDate } from '../calc.js';

// Сессия считает время по меткам Date.now(): сворачивание вкладки и перезагрузка не сбивают отсчёт.
let A = null, ticker = null, wake = null;
function syncSound(active,work){syncMusic(active,work);ambience(active,work)}
const MODES = { pomodoro: 'Помодоро', countdown: 'Отсчёт', stopwatch: 'Секундомер' };
const persist = () => setMeta('activeFocus', A);
export const activeFocusInfo = () => (A ? { clock: clockText(), mode: A.mode } : null);

export async function bootFocus() {
  A = (await getMeta('activeFocus')) || null;
  if (A) { syncSound(true,A.running&&A.phase==='work'); tick(); if(A)startTicker(); }
}
function target() { return A.mode === 'pomodoro' ? (A.phase === 'work' ? A.cfg.work : A.cfg.brk) * 60 : A.mode === 'countdown' ? A.cfg.countdown * 60 : null; }
function beep() { try { const c = new (window.AudioContext || window.webkitAudioContext)(); const o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 660; g.gain.value = 0.15; o.start(); o.stop(c.currentTime + 0.35); navigator.vibrate?.([200, 100, 200]); } catch {} }
/** Начисляет прошедшее время; на границах фаз помодоро переключает фазу. Возвращает true при автозавершении отсчёта. */
export function tickState(a, nowMs) {
  let finished = false;
  if (!a.running) return finished;
  let dt = Math.max(0, (nowMs - a.lastTick) / 1000);
  a.lastTick = nowMs;
  for (let guard = 0; dt > 0 && guard < 500; guard++) {
    const tgt = a.mode === 'pomodoro' ? (a.phase === 'work' ? a.cfg.work : a.cfg.brk) * 60 : a.mode === 'countdown' ? a.cfg.countdown * 60 : Infinity;
    const room = tgt - a.phaseSec, use = Math.min(dt, room);
    a.phaseSec += use; a[a.phase === 'work' ? 'workSec' : 'breakSec'] += use; dt -= use;
    if (a.phaseSec >= tgt - 1e-6) {
      if (a.mode === 'pomodoro') { a.phase = a.phase === 'work' ? 'break' : 'work'; a.phaseSec = 0; a.switched = true; if (a.phase === 'work') a.cycles++; }
      else { finished = true; a.running = false; break; }
    }
  }
  return finished;
}
function tick() {
  if (!A) return;

  const fin = tickState(A, Date.now());
  if (A.switched) { syncSound(true,A.phase==='work'); A.switched = false; beep(); toast(A.phase === 'break' ? 'Время отдыха' : 'Возвращаемся к работе'); persist(); }
  if (fin) { beep(); toast('Время вышло'); persist(); finish(true); return; }
  paint();
}
document.addEventListener('planner-scene-ready',()=>{
  if(A?.running&&Date.now()-A.lastTick>200)tick();
},true);
function startTicker() { if (!ticker) ticker = setInterval(tick, 250); }
function stopTicker() { clearInterval(ticker); ticker = null; }
function clockText() { const t = target(); return fmtClock(t != null ? Math.max(0, t - A.phaseSec) : A.phaseSec); }
function paint() {
  const ringEl=document.querySelector('.orbital');
  if(A&&ringEl){
    const t=target();
    ringEl.style.setProperty('--sweep', (t?Math.max(0,1-A.phaseSec/t):A.phaseSec%60/60)*360+'deg');
    ringEl.classList.toggle('rest',A.phase==='break');
  }
 const el = document.getElementById('clock'); if (el && A) { el.textContent = clockText();el.classList.toggle('long',el.textContent.length>5); const ph = document.getElementById('phase'); if (ph) ph.textContent = phaseLabel(); } const w = document.getElementById('work-acc'); if (w && A) w.textContent = fmtDuration(A.workSec); }
const phaseLabel = () => (!A.running ? 'Пауза' : A.mode === 'pomodoro' ? (A.phase === 'work' ? `Работа · цикл ${A.cycles}` : 'Перерыв') : A.mode === 'countdown' ? 'Обратный отсчёт' : 'Секундомер');
async function lockScreen(on) { try { if (on && navigator.wakeLock && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => (wake = null)); } else if (!on && wake) { await wake.release(); wake = null; } } catch {} }
document.addEventListener('visibilitychange', () => { if (!document.hidden && A) { tick(); if (A?.running) lockScreen(true); } });

async function start(mode, subjectId) {
  const cfg = { ...state.settings.focus };
  A = { id: uid(), mode, subjectId: subjectId || '', startedAt: nowISO(), semesterId: activeSemester()?.id || '', cfg, phase: 'work', phaseSec: 0, workSec: 0, breakSec: 0, cycles: 1, running: true, lastTick: Date.now() };
  syncSound(true,true); await persist(); startTicker(); lockScreen(true); rerender();
}
async function finish(auto = false) {
  if (!A) return;
  if (!auto) tickState(A, Date.now());
  const a = A; A = null; syncSound(false,false); stopTicker(); lockScreen(false);
  await setMeta('activeFocus', null);
  if (Math.round(a.workSec) < 5) { toast('Сессия короче 5 секунд — не сохранена.'); rerender(); return; }
  celebrate();praise();document.body.classList.remove('immersive');
  await put('sessions', { id: a.id, subjectId: a.subjectId, semesterId: a.semesterId, mode: a.mode, startedAt: a.startedAt, endedAt: nowISO(), workSeconds: Math.round(a.workSec), breakSeconds: Math.round(a.breakSec), completed: auto || a.mode !== 'countdown' });
  toast(`Сессия сохранена: ${fmtDuration(a.workSec)}`);
}

routes.focus = () => {
  const s = state.settings.focus;
  const subs = semSubjects();
  const today = todayISO(), [wf, wt] = weekRange(today);
  const hist = sortBy(state.sessions, (x) => x.startedAt).reverse().slice(0, 25);
  const totals = `<div class="metrics" style="margin-bottom:12px"><div><b style="font-size:18px">${esc(fmtDuration(focusSeconds(today, today)))}</b><span>сегодня</span></div><div><b style="font-size:18px">${esc(fmtDuration(focusSeconds(wf, wt)))}</b><span>неделя</span></div><div><b style="font-size:18px">${esc(fmtDuration(semFocusSeconds()))}</b><span>семестр</span></div></div>`;
  const mode=A?.mode||focusMode;
  const opts=A?'':`<div class="seg modes" role="group" aria-label="Режим">${Object.entries(MODES).map(([k,v])=>`<button data-act="focus-mode" data-mode="${k}" aria-pressed="${mode===k}">${v}</button>`).join('')}</div>
    ${selectHtml('fsub',[['','Без дисциплины'],...subs.map(x=>[x.id,x.name])],focusSub).replace('<select','<select id="fsub" aria-label="Дисциплина" data-onchange="focus-sub"')}`;
  const clock=A?clockText():fmtClock(mode==='pomodoro'?s.work*60:mode==='countdown'?s.countdown*60:0);
  const label=A?phaseLabel():MODES[mode];
  const subject=(A?A.subjectId:focusSub)||'';
  const zenLabel=A?(A.running?'Пауза':'Продолжить'):'Начать';
  const actions=A?`${A.running?`<button class="btn primary" data-act="focus-pause">${icon('pause')} Пауза</button>`:`<button class="btn primary" data-act="focus-resume">${icon('play')} Продолжить</button>`}<button class="btn" data-act="focus-finish">Завершить</button>`:
    `<button class="btn primary" data-act="focus-start">${icon('play')} Начать</button>${mode!=='stopwatch'?'<button class="btn" data-act="focus-cfg">Время</button>':''}`;
  const main=`<div class="sanctuary"><div class="panorama">${chamber()}${ring(clock,label,subject?subjectName(subject):'')}
    <button type="button" class="zen-toggle" data-act="zenToggle">${icon(A?.running?'pause':'play')}${zenLabel}</button>
    <button data-act="immerse" class="icon-btn zen" aria-label="Скрыть управление">${icon('expand')}${icon('collapse')}</button></div>
    <div class="desk"><div class="focus-actions">${actions}</div>
    <div class="focus-note">${A?'В фокусе · <span id="work-acc">'+fmtDuration(A.workSec)+'</span>':mode==='pomodoro'?s.work+' мин работы · '+s.brk+' мин отдыха':mode==='stopwatch'?'Без ограничения времени':'Обратный отсчёт'}</div>
    ${opts}<div class="air-row"><button data-act="rain" aria-pressed="false">Звук дождя</button><button data-act="atmosphere">Атмосфера</button></div>
    ${musicCard()}</div></div>`;
  return { title: 'Фокус', back: href(['study']), tab: 'study', after: reuse => {if(!reuse)mount();paint();mountMusic()}, html: main + totals + `<section class="card"><h2>История</h2>${hist.length ? hist.map((h) => `<button class="item" data-act="focus-edit" data-id="${h.id}">${h.subjectId && by('subjects', h.subjectId) ? mark(by('subjects', h.subjectId).color) : '<span class="mark" style="--c:var(--line2)"></span>'}<div class="grow"><div class="t">${esc(fmtDuration(h.workSeconds))}</div><div class="s">${esc(fmtDate(sessionDate(h), 'wd'))} · ${MODES[h.mode] || h.mode}${h.subjectId ? ' · ' + esc(subjectName(h.subjectId)) : ''}</div></div></button>`).join('') : emptyState('Сессий пока нет. Начните первую — отработанное время сохранится в истории и статистике.')}</section>` };
};
let focusMode = 'pomodoro', focusSub = '';
act.zenToggle=()=>act[A?(A.running?'focus-pause':'focus-resume'):'focus-start']();
act['focus-mode'] = (el) => { focusMode = el.dataset.mode; rerender(); };
act['focus-sub'] = (el) => { focusSub = el.value;document.querySelector('.moon-clock .subject').textContent=focusSub?subjectName(focusSub):'Фокус'; };
act['focus-start'] = () => start(focusMode, document.getElementById('fsub')?.value || focusSub);
act['focus-pause'] = async () => { tick(); if (!A) return; A.running = false; syncSound(true,false); await persist(); lockScreen(false); rerender(); };
act['focus-resume'] = async () => { A.running = true; syncSound(true,A.phase==='work'); A.lastTick = Date.now(); await persist(); startTicker(); lockScreen(true); rerender(); };
act['focus-finish'] = async () => { if (await confirmDialog('Завершить сессию и сохранить отработанное время?', { okText: 'Завершить' })) await finish(); };
act['focus-cfg'] = () => { const s = state.settings.focus; sheet({ title: 'Длительность', body: focusMode === 'pomodoro' ? `<div class="two">${fld('Работа, мин', inp('work', s.work, 'type="number" min="1" max="180" inputmode="numeric"'))}${fld('Отдых, мин', inp('brk', s.brk, 'type="number" min="1" max="60" inputmode="numeric"'))}</div>` : fld('Отсчёт, мин', inp('countdown', s.countdown, 'type="number" min="1" max="600" inputmode="numeric"')),
  onSubmit: async (f, d) => { const n = (v, lo, hi, name) => { const x = Number(v); if (!Number.isInteger(x) || x < lo || x > hi) throw new Error(`${name}: целое число от ${lo} до ${hi}.`); return x; }; const patch = focusMode === 'pomodoro' ? { work: n(d.work, 1, 180, 'Работа'), brk: n(d.brk, 1, 60, 'Отдых') } : { countdown: n(d.countdown, 1, 600, 'Отсчёт') }; await saveSettings({ focus: { ...s, ...patch } }); } }); };
act['focus-edit'] = (el) => {
  const h = by('sessions', el.dataset.id);
  sheet({ title: 'Сессия', body: `<p class="muted small">${esc(fmtDate(sessionDate(h), 'full'))} · ${MODES[h.mode] || ''}</p>${fld('Отработано, минут', inp('min', Math.round(h.workSeconds / 60), 'type="number" min="0" max="1440" inputmode="numeric"'), 'Можно поправить, если сессия была забыта включённой.')}<button type="button" class="btn danger block" data-del>Удалить сессию</button>`,
    onMount: (e, r) => e.querySelector('[data-del]').addEventListener('click', async () => { if (await confirmDialog('Удалить сессию из истории?', { danger: true, okText: 'Удалить' })) { await del('sessions', h.id); r.close(); } }),
    onSubmit: async (f, d) => { const m = Number(d.min); if (!Number.isInteger(m) || m < 0 || m > 1440) throw new Error('Минуты: целое число от 0 до 1440.'); await put('sessions', { ...h, workSeconds: m * 60 }); } });
};

act['quick-focus']=async()=>{
  if(!A)await start('pomodoro','');
  location.hash=href(['focus']);
};
