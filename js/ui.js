// Общие элементы интерфейса: иконки, всплывающие окна (шит), уведомления-тосты, поля форм, вложения.
import { esc, fmtBytes, PALETTE } from './util.js';
import { state, addFileRecord, getBlob, removeFileOps, by, semSubjects, activeSemester } from './store.js';

const P = {
  expand:'<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  collapse:'<path d="M9 4v5H4m16 0h-5V4M4 15h5v5m6 0v-5h5"/>',
  switchForm:'<path d="M4 8h15l-4-4M20 16H5l4 4"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  book:'<path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14"/>',
  location:'<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  cube:'<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10"/>',
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/><path d="M10 19.5v-5h4v5"/>',
  plan: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  study: '<path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 11.8v4.2c0 1.2 2.5 2.8 5.5 2.8s5.5-1.6 5.5-2.8v-4.2"/><path d="M21.5 9.5v5"/>',
  library: '<path d="M12 6.5C10.3 5.3 7.8 4.8 4 5v13c3.8-.2 6.3.3 8 1.5 1.7-1.2 4.2-1.7 8-1.5V5c-3.8-.2-6.3.3-8 1.5z"/><path d="M12 6.5v13"/>',
  goals: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  back: '<path d="m15 5-7 7 7 7"/>', next: '<path d="m9 5 7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  download: '<path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14"/>',
  play: '<path d="M8 5v14l11-7z"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  bell: '<path d="M6 17v-6a6 6 0 0 1 12 0v6l1.5 2h-15z"/><path d="M10 21h4"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  stats: '<path d="M5 20v-9M12 20V5M19 20v-7"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 3h5"/>',
  tasks: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="m8.5 11 1.8 1.8L14 9M9 17h6M9.5 3h5"/>',
  folder: '<path d="M3.5 6.5h6l2 2.5h9v10h-17z"/>',
  more: '<circle cx="12" cy="5.5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="18.5" r="1.3"/>',
};
export const icon = (n, cls = '') => `<svg class="ic ${cls}${n === 'play' ? ' fill' : ''}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;

// ---------- тосты ----------
let toastTimer;
export function toast(msg, isErr = false, ms = 3800) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg; t.className = 'show' + (isErr ? ' err' : '');
  t.setAttribute('role', isErr ? 'alert' : 'status');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = ''), isErr ? ms + 2500 : ms);
}

// ---------- шит ----------
const stack = [];
export function closeAllSheets() { while (stack.length) stack[stack.length - 1].close(); }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && stack.length) stack[stack.length - 1].close(); });

/** sheet({title, body, submitText, onSubmit(formEl, data), onMount(el), hideSubmit, extra}) */
export function sheet({ title, body, submitText = 'Сохранить', onSubmit, onMount, hideSubmit = false, danger = false, cancelText = '' }) {
  const root = document.getElementById('sheet-root');
  const wrap = document.createElement('div');
  wrap.className = 'backdrop';
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="sheet-head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="Закрыть">${icon('close')}</button></div>
    <form class="sheet-body" autocomplete="off">${body}<p class="form-error" role="alert"></p>
    <div class="sheet-actions">${cancelText ? `<button type="button" class="btn" data-close>${esc(cancelText)}</button>` : ''}${hideSubmit ? '' : `<button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${esc(submitText)}</button>`}</div></form></div>`;
  root.appendChild(wrap);
  document.body.classList.add('locked');
  const form = wrap.querySelector('form');
  const rec = { el: wrap, form, close() { wrap.remove(); const i = stack.indexOf(rec); if (i >= 0) stack.splice(i, 1); if (!stack.length) document.body.classList.remove('locked'); }, error(m) { form.querySelector('.form-error').textContent = m || ''; } };
  stack.push(rec);
  wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) rec.close(); });
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) { e.preventDefault(); rec.close(); } });
  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = true; rec.error('');
    const btn = form.querySelector('[type=submit]'); btn?.setAttribute('disabled', '');
    try {
      const r = onSubmit ? await onSubmit(form, formData(form)) : true;
      if (r !== false) rec.close();
    } catch (err) { console.error(err); rec.error(err.message || String(err)); }
    finally { busy = false; btn?.removeAttribute('disabled'); }
  });
  onMount?.(wrap, rec);
  return rec;
}
export function confirmDialog(message, { okText = 'Подтвердить', danger = false, title = 'Подтвердите действие' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const r = sheet({ title, body: `<p>${message}</p>`, submitText: okText, danger, cancelText: 'Отмена', onSubmit: () => { done = true; resolve(true); } });
    const obs = new MutationObserver(() => { if (!r.el.isConnected) { obs.disconnect(); if (!done) resolve(false); } });
    obs.observe(document.getElementById('sheet-root'), { childList: true });
  });
}

// ---------- формы ----------
export function formData(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') { if (el.dataset.multi != null) { (o[el.name] ||= []); if (el.checked) o[el.name].push(el.value); } else o[el.name] = el.checked; }
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else if (el.type === 'file') o[el.name] = [...el.files];
    else o[el.name] = el.value;
  }
  return o;
}
export const fld = (label, input, hint = '') => `<label class="fld"><span>${esc(label)}</span>${input}${hint ? `<div class="hint">${hint}</div>` : ''}</label>`;
export const inp = (name, value = '', attrs = '') => `<input name="${name}" value="${esc(value)}" ${attrs}>`;
export const selectHtml = (name, options, value = '', attrs = '') => `<select name="${name}" ${attrs}>${options.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(t)}</option>`; }).join('')}</select>`;
export const chips = (name, options, value = '') => `<div class="chips" role="radiogroup">${options.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<label class="chip"><input type="radio" name="${name}" value="${esc(v)}" ${String(v) === String(value) ? 'checked' : ''}><span>${esc(t)}</span></label>`; }).join('')}</div>`;
export const swatches = (name, value) => { const list = PALETTE.includes(value) || !value ? PALETTE : [value, ...PALETTE]; return `<div class="sw" role="radiogroup" aria-label="Цвет">${list.map((c) => `<label><input type="radio" name="${name}" value="${c}" ${c === (value || PALETTE[0]) ? 'checked' : ''} aria-label="${c}"><i style="--c:${c}"></i></label>`).join('')}</div>`; };
export const subjectOptions = (value = '', none = 'Без дисциплины') => selectHtml('subjectId', [['', none], ...semSubjects().map((s) => [s.id, s.name])], value);
export const subjectOptionsRequired = (value = '') => selectHtml('subjectId', semSubjects().map((s) => [s.id, s.name]), value);

// ---------- вложения ----------
/** Поле вложений внутри формы. Возвращает HTML; контроллер подключается через mountAttach. */
export const attachHtml = (id = 'att') => `<div class="fld"><span>Файлы</span><div class="attach" data-attach="${id}"></div><label class="btn sm" style="margin-top:6px">${icon('plus', 'sm')} Прикрепить файл<input type="file" multiple class="sr" data-attach-input="${id}"></label></div>`;
export function mountAttach(el, existingIds = []) {
  const ctl = { keep: [...existingIds], add: [] };
  const list = el.querySelector('[data-attach]');
  const input = el.querySelector('[data-attach-input]');
  const paint = () => {
    const rows = [
      ...ctl.keep.map((id) => { const f = by('files', id); return f ? `<div class="f"><span class="grow">${icon('file', 'sm')} ${esc(f.name)} <span class="muted tiny">${fmtBytes(f.size)}</span></span><button type="button" class="btn sm ghost" data-open="${id}">Открыть</button><button type="button" class="icon-btn" data-rm-keep="${id}" aria-label="Убрать файл">${icon('trash', 'sm')}</button></div>` : ''; }),
      ...ctl.add.map((f, i) => `<div class="f"><span class="grow">${icon('file', 'sm')} ${esc(f.name)} <span class="muted tiny">${fmtBytes(f.size)} · новый</span></span><button type="button" class="icon-btn" data-rm-add="${i}" aria-label="Убрать файл">${icon('trash', 'sm')}</button></div>`),
    ];
    list.innerHTML = rows.join('') || '<div class="muted small">Файлов нет</div>';
  };
  input.addEventListener('change', () => { ctl.add.push(...input.files); input.value = ''; paint(); });
  list.addEventListener('click', (e) => {
    const o = e.target.closest('[data-open]'); if (o) return openFile(o.dataset.open);
    const k = e.target.closest('[data-rm-keep]'); if (k) { ctl.keep = ctl.keep.filter((x) => x !== k.dataset.rmKeep); paint(); }
    const a = e.target.closest('[data-rm-add]'); if (a) { ctl.add.splice(Number(a.dataset.rmAdd), 1); paint(); }
  });
  paint();
  ctl.original = [...existingIds];
  return ctl;
}
/** Сохраняет новые файлы, возвращает итоговый список id и операции удаления убранных. */
export async function finalizeAttach(ctl) {
  const ids = [...ctl.keep];
  const created = [];
  try { for (const f of ctl.add) { const m = await addFileRecord(f); created.push(m.id); ids.push(m.id); } }
  catch (e) { await import('./store.js').then((s) => s.removeFiles(created)).catch(() => {}); throw e; }
  const removed = ctl.original.filter((id) => !ctl.keep.includes(id));
  return { ids, removeOps: removeFileOps(removed), created };
}

export async function openFile(id, download = false) {
  const meta = by('files', id);
  const blob = await getBlob(id);
  if (!blob) { toast('Содержимое файла не найдено в хранилище.', true); return; }
  const url = URL.createObjectURL(blob.type || !meta ? blob : new Blob([blob], { type: meta.type }));
  if (download) { const a = document.createElement('a'); a.href = url; a.download = meta?.name || 'file'; document.body.appendChild(a); a.click(); a.remove(); }
  else { const w = window.open(url, '_blank'); if (!w) { const a = document.createElement('a'); a.href = url; a.download = meta?.name || 'file'; document.body.appendChild(a); a.click(); a.remove(); } }
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}
export const fileLinks = (ids = []) => ids.map((id) => by('files', id)).filter(Boolean).map((f) => `<button type="button" class="btn sm ghost" data-open="${f.id}" style="min-height:34px;padding:0 6px">${icon('file', 'sm')} ${esc(f.name)}</button>`).join('');

export const emptyState = (html) => `<div class="empty">${html}</div>`;
export const mark = (color, lg = false) => `<span class="mark${lg ? ' lg' : ''}" style="--c:${color}"></span>`;
export function needSubjects() { return semSubjects().length ? '' : emptyState('<b>Нет дисциплин.</b> Добавьте их в разделе «Учёба» или импортируйте расписание в «Настройки → Импорт расписания».'); }
