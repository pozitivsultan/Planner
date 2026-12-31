import { routes, act, href } from '../core.js';
import { state, by, semSubjects, activeSemester, put, commit, addFileRecord, removeFileOps, subjectColor, getBlob } from '../store.js';
import { esc, fmtBytes, uid, sortBy, normName } from '../util.js';
import { icon, mark, emptyState, sheet, fld, inp, selectHtml, confirmDialog, toast, openFile } from '../ui.js';

let query = '';
const ext = (m) => { const n = m.fileId ? by('files', m.fileId)?.name || '' : ''; const e = n.includes('.') ? n.split('.').pop().toUpperCase() : ''; return e.slice(0, 5) || (m.fileId ? 'ФАЙЛ' : ''); };

function itemRow(m) {
  const f = m.fileId ? by('files', m.fileId) : null;
  return `<div class="item"><span style="color:var(--ink2)">${icon(m.kind === 'link' ? 'link' : 'file')}</span><button class="grow" style="text-align:left;background:none;border:0;padding:0;cursor:pointer;min-height:44px" data-act="mat-open" data-id="${m.id}"><div class="t">${esc(m.title)}</div><div class="s">${m.kind === 'link' ? esc(m.url.replace(/^https?:\/\//, '').slice(0, 48)) : `${ext(m)}${f ? ' · ' + fmtBytes(f.size) : ''}`}</div></button><button class="icon-btn" data-act="mat-menu" data-id="${m.id}" aria-label="Действия с материалом">${icon('more')}</button></div>`;
}
function listHtml() {
  const q = normName(query);
  const subs = semSubjects();
  const mats = state.materials.filter(m=>m.kind!=='campus').filter((m) => !q || normName(m.title).includes(q));
  const groups = [...subs.map((s) => ({ s, items: mats.filter((m) => m.subjectId === s.id) })), { s: null, items: mats.filter((m) => !m.subjectId || !by('subjects', m.subjectId)) }].filter((g) => g.items.length);
  if (!state.materials.some(m=>m.kind!=='campus')) return emptyState('<b>Библиотека пуста.</b> Добавьте файлы (PDF, документы, изображения) или ссылки. Файлы доступны офлайн. Для открытия внешних ссылок нужен интернет.');
  if (!groups.length) return emptyState('По запросу ничего не найдено.');
  return groups.map((g) => `<details class="card" open><summary>${g.s ? mark(g.s.color) : ''}<span style="margin-left:${g.s ? 8 : 0}px">${esc(g.s ? g.s.name : 'Без дисциплины')}</span><span class="badge" style="margin-left:auto">${g.items.length}</span></summary>${sortBy(g.items, (m) => m.title.toLowerCase()).map(itemRow).join('')}</details>`).join('');
}
routes.library = () => ({ title: 'Библиотека', tab: 'library', html: `<div class="row" style="margin-bottom:10px"><input type="search" id="lib-q" placeholder="Поиск по названию" value="${esc(query)}" aria-label="Поиск по названию" style="flex:1"></div>
  <div class="btns" style="margin-bottom:12px"><button class="btn primary" data-act="mat-file">${icon('plus', 'sm')} Файл</button><button class="btn" data-act="mat-link">${icon('link', 'sm')} Ссылка</button></div><div id="lib-list">${listHtml()}</div>` });
document.addEventListener('input', (e) => { if (e.target.id === 'lib-q') { query = e.target.value; document.getElementById('lib-list').innerHTML = listHtml(); } });

act['mat-file'] = () => sheet({ title: 'Добавить файлы', body: `${fld('Дисциплина', selectHtml('subjectId', [['', 'Без дисциплины'], ...semSubjects().map((s) => [s.id, s.name])], ''))}<label class="fld"><span>Файлы (можно несколько)</span><input type="file" name="files" multiple required></label><div class="hint">Файлы сохраняются в памяти приложения на этом устройстве. Большие файлы занимают место — свободное место видно в «Настройках».</div>`, submitText: 'Добавить',
  onSubmit: async (f, d) => { if (!d.files.length) throw new Error('Выберите хотя бы один файл.'); const made = []; try { for (const file of d.files) { const meta = await addFileRecord(file); made.push(meta.id); await put('materials', { kind: 'file', title: file.name.replace(/\.[^.]+$/, '') || file.name, subjectId: d.subjectId || '', fileId: meta.id, url: '' }); } } catch (e) { throw new Error((made.length ? `Добавлено файлов: ${made.length}, остальные — нет. ` : '') + e.message); } toast(`Добавлено файлов: ${made.length}`); } });
act['mat-link'] = () => sheet({ title: 'Добавить ссылку', body: `${fld('Название', inp('title', '', 'type="text" required maxlength="200"'))}${fld('Адрес (http или https)', inp('url', '', 'type="url" required placeholder="https://"'))}${fld('Дисциплина', selectHtml('subjectId', [['', 'Без дисциплины'], ...semSubjects().map((s) => [s.id, s.name])], ''))}`,
  onSubmit: async (f, d) => { let u; try { u = new URL(d.url.trim()); } catch { throw new Error('Некорректный адрес.'); } if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Поддерживаются только ссылки http и https.'); if (!d.title.trim()) throw new Error('Введите название.'); await put('materials', { kind: 'link', title: d.title.trim(), subjectId: d.subjectId || '', fileId: '', url: u.href }); toast('Ссылка добавлена'); } });
act['mat-open'] = async (el) => { const m = by('materials', el.dataset.id); if (m.kind === 'link') window.open(m.url, '_blank', 'noopener'); else await openFile(m.fileId); };
act['mat-menu'] = (el) => {
  const m = by('materials', el.dataset.id);
  if(m.campus)return act.record(el);
  sheet({ title: m.title, hideSubmit: true, body: `<div class="stack">${fld('Название', inp('title', m.title, 'type="text" maxlength="200"'))}${fld('Дисциплина', selectHtml('subjectId', [['', 'Без дисциплины'], ...semSubjects().map((s) => [s.id, s.name])], m.subjectId || ''))}<div class="btns"><button type="button" class="btn primary" data-a="save">Сохранить</button>${m.kind === 'file' ? `<button type="button" class="btn" data-a="dl">${icon('download', 'sm')} Скачать</button>` : ''}<button type="button" class="btn danger" data-a="del">Удалить</button></div></div>`,
    onMount: (e, r) => e.addEventListener('click', async (ev) => { const a = ev.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'save') { const t = e.querySelector('[name=title]').value.trim(); if (!t) return r.error('Введите название.'); await put('materials', { ...m, title: t, subjectId: e.querySelector('[name=subjectId]').value }); r.close(); toast('Сохранено'); }
      if (a === 'dl') await openFile(m.fileId, true);
      if (a === 'del' && await confirmDialog(`Удалить «${esc(m.title)}»${m.kind === 'file' ? ' вместе с файлом' : ''}?`, { danger: true, okText: 'Удалить' })) { await commit([['del', 'materials', m.id], ...(m.fileId ? removeFileOps([m.fileId]) : [])]); r.close(); toast('Удалено'); } }) });
};
