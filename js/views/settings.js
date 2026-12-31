import {safetyPanel,cancelCopies} from '../safety.js';
import {preferences} from "../layout.js";
import {cloudPanel,disconnectCloud} from "../cloud.js";
import { routes, act, href, rerender, go } from '../core.js';
import * as S from '../store.js';
import { state, db, activeSemester, saveSettings, createSemester, archiveSemester, by, put, reload, DEFAULT_SETTINGS } from '../store.js';
import { commitOps, STORES } from '../db.js';
import { esc, fmtDate, fmtBytes, nowISO, validISO, WD_SHORT, sortBy } from '../util.js';
import { icon, emptyState, sheet, fld, inp, selectHtml, confirmDialog, toast, mark } from '../ui.js';
import { parseScheduleText, buildPreview, applyImport, undoLastImport, lastImport, ImportError } from '../schedule.js';
import { exportBackup, inspectBackup, restoreBackup, daysSinceBackup } from '../backup.js';

const COUNT_LABELS = { semesters: 'семестры', subjects: 'дисциплины', topics: 'темы', lectures: 'лекции', seminars: 'строки семинаров', assessments: 'записи журнала (контрольные, зачёты, экзамены)', events: 'занятия в календаре', series: 'серии занятий', goals: 'цели', tasks: 'задачи', materials: 'материалы библиотеки', sessions: 'сессии фокуса', importLog: 'журнал импорта' };

routes.settings = () => {
  const st = state.settings, sem = activeSemester();
  const li = lastImport();
  const perm = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
  const sems = sortBy(state.semesters, (s) => s.number).reverse();
  const html = `
  <section class="card"><h2>Оформление</h2><button class="btn block" style="margin-bottom:10px" data-act="models">3D-модели на устройстве</button><button class="btn" style="margin-bottom:10px" data-act="swap">Сменить облик Дань Хэна ⇄</button><div class="seg" role="group" aria-label="Тема"><button data-act="theme" data-v="light" aria-pressed="${st.theme === 'light'}">Светлая</button><button data-act="theme" data-v="dark" aria-pressed="${st.theme === 'dark'}">Тёмная</button></div></section>

  <section class="card"><h2>Семестр</h2>
    ${sem ? `<div class="item"><div class="grow"><div class="t">Семестр ${sem.number}${sem.status === 'archived' ? ' · архив' : ''}</div><div class="s">${sem.startDate ? 'с ' + esc(fmtDate(sem.startDate, 'dmy')) : 'дата начала не указана'}${sem.endDate ? ' по ' + esc(fmtDate(sem.endDate, 'dmy')) : ''}</div></div><button class="btn sm" data-act="sem-edit">Даты</button></div>` : emptyState('Семестр не создан.')}
    <div class="btns" style="margin-top:8px"><button class="btn sm" data-act="new-semester">Новый семестр</button>${sem && sem.status !== 'archived' ? '<button class="btn sm" data-act="sem-archive">В архив</button>' : ''}</div>
    ${sems.length > 1 ? `<div style="margin-top:10px"><div class="muted small">Переключить просматриваемый семестр:</div>${sems.map((s) => `<button class="item" data-act="sem-switch" data-id="${s.id}"><div class="grow t">Семестр ${s.number}${s.status === 'archived' ? ' · архив' : ''}</div>${s.id === sem?.id ? '<span class="badge ok">открыт</span>' : ''}</button>`).join('')}</div>` : ''}
  </section>

  <section class="card"><h2>Импорт расписания</h2><p class="muted small">Файл формата academic-planner-schedule (JSON); предметы и занятия появляются только из выбранного вами файла или создаются вручную. Перед записью показывается предпросмотр: ничего не добавляется без вашего подтверждения.</p>
    <div class="btns"><label class="btn">Выбрать файл JSON<input type="file" class="sr" accept=".json,application/json" data-onchange="imp-file"></label></div>
    ${li ? `<div class="notice" style="margin-top:10px">Последний импорт: ${esc(fmtDate(li.importedAt.slice(0, 10), 'dmy'))}, занятий ${li.summary.events}, шаблонов ${li.summary.series}.<div style="margin-top:6px"><button class="btn sm danger" data-act="imp-undo">Откатить импорт</button></div></div>` : ''}
  </section>

  <section class="card"><h2>Напоминания</h2>
    <div class="item"><div class="grow"><div class="t">Системные уведомления</div><div class="s">${perm === 'granted' ? 'разрешены' : perm === 'denied' ? 'запрещены в настройках браузера' : perm === 'unsupported' ? 'не поддерживаются этим браузером' : 'не разрешены'}</div></div>${perm === 'default' ? '<button class="btn sm" data-act="notif-ask">Разрешить</button>' : ''}</div>
    <p class="muted small">Приложение без сервера не может будить телефон: напоминания проверяются при открытии приложения и пока оно открыто. Все сработавшие — в колокольчике на главной.</p>
    ${fld('Время напоминаний «в день события»', inp('reminderTime', st.reminderTime, 'type="time" data-onchange="set-rtime"'))}
    <div class="fld"><span>Напоминать о зачётах и экзаменах</span>${[[14, 'за 14 дней'], [7, 'за 7 дней'], [3, 'за 3 дня'], [1, 'за 1 день'], [0, 'в день экзамена']].map(([d, t]) => `<label class="check"><input type="checkbox" data-onchange="set-exam" value="${d}" ${st.examReminderDays.includes(d) ? 'checked' : ''}> ${t}</label>`).join('')}</div>
    ${fld('Напоминать о резервной копии', selectHtml('bk', [[0, 'не напоминать'], [7, 'раз в 7 дней'], [14, 'раз в 14 дней'], [30, 'раз в 30 дней']], st.backupReminderDays, 'data-onchange="set-bk"'))}
  </section>

  ${preferences()}${safetyPanel()}${cloudPanel()}
  <section class="card"><h2>Резервная копия</h2>
    <p class="small">${st.lastBackupAt ? `Последняя копия: ${esc(new Date(st.lastBackupAt).toLocaleString('ru-RU'))}` : '<b>Резервных копий ещё не создавалось.</b>'}</p>
    <p class="muted small">ZIP-архив содержит все данные и все прикреплённые файлы. Браузер может очистить данные сайта — храните копию вне телефона (облако, компьютер).</p>
    <div class="btns"><button class="btn primary" data-act="backup">${icon('download', 'sm')} Создать копию</button><label class="btn">Восстановить из копии<input type="file" class="sr" accept=".zip,application/zip" data-onchange="restore-file"></label></div></section>

  <section class="card"><h2>Хранилище</h2><p class="small" id="storage-info">Считаем…</p><div class="btns"><button class="btn sm" data-act="persist">Запросить постоянное хранение</button></div></section>

  <section class="card"><h2>Данные</h2><p class="muted small">Полностью стереть все данные приложения на этом устройстве.</p><button class="btn danger" data-act="wipe">Удалить все данные</button></section>`;
  return { title: 'Настройки', back: 'back', html, after: updateStorageInfo };
};

async function updateStorageInfo() {
  const el = document.getElementById('storage-info'); if (!el) return;
  try {
    const e = await navigator.storage?.estimate?.(); const p = await navigator.storage?.persisted?.();
    el.innerHTML = e ? `Занято: <b>${fmtBytes(e.usage)}</b> из доступных ≈ ${fmtBytes(e.quota)}.<br>Постоянное хранение: ${p ? '<b>включено</b> — браузер не удалит данные при нехватке места' : 'не включено — при нехватке места браузер теоретически может очистить данные'}.` : 'Оценка хранилища недоступна в этом браузере.';
  } catch { el.textContent = 'Оценка хранилища недоступна.'; }
}
act.persist = async () => { const ok = await navigator.storage?.persist?.(); toast(ok ? 'Постоянное хранение включено' : 'Браузер отклонил запрос. Установите приложение на главный экран и повторите.', !ok); updateStorageInfo(); };
act.theme = (el) => saveSettings({ theme: el.dataset.v });
act['notif-ask'] = async () => { const r = await Notification.requestPermission(); await saveSettings({ notifAsked: true }); toast(r === 'granted' ? 'Уведомления разрешены' : 'Уведомления не разрешены', r !== 'granted'); rerender(); };
act['set-rtime'] = (el) => { if (/^\d\d:\d\d$/.test(el.value)) saveSettings({ reminderTime: el.value }); };
act['set-exam'] = () => saveSettings({ examReminderDays: [...document.querySelectorAll('[data-onchange=set-exam]:checked')].map((e) => Number(e.value)).sort((a, b) => b - a) });
act['set-bk'] = (el) => saveSettings({ backupReminderDays: Number(el.value) });

// ---------- семестры ----------
act['new-semester'] = () => {
  const cur = activeSemester();
  const next = Math.max(0, ...state.semesters.map((s) => s.number)) + 1;
  sheet({ title: 'Новый семестр', body: `${cur && cur.status === 'active' ? `<p class="muted small">Семестр ${cur.number} останется в списке и не будет архивирован автоматически.</p>` : ''}${fld('Номер семестра', inp('number', state.semesters.length ? next : 3, 'type="number" min="1" max="20" inputmode="numeric" required'))}${fld('Дата начала (необязательно)', inp('startDate', '', 'type="date"'), 'Нужна для еженедельных шаблонов расписания. Указывается вручную.')}${fld('Дата окончания (необязательно)', inp('endDate', '', 'type="date"'))}`, submitText: 'Создать',
    onSubmit: async (f, d) => { for (const k of ['startDate', 'endDate']) if (d[k] && !validISO(d[k])) throw new Error('Некорректная дата.'); await createSemester({ number: d.number, startDate: d.startDate, endDate: d.endDate }); toast('Семестр создан'); } });
};
act['sem-edit'] = () => { const s = activeSemester(); sheet({ title: `Семестр ${s.number}`, body: `${fld('Дата начала', inp('startDate', s.startDate, 'type="date"'))}${fld('Дата окончания', inp('endDate', s.endDate, 'type="date"'))}`, onSubmit: async (f, d) => { for (const k of ['startDate', 'endDate']) if (d[k] && !validISO(d[k])) throw new Error('Некорректная дата.'); if (d.startDate && d.endDate && d.endDate < d.startDate) throw new Error('Дата окончания раньше даты начала.'); await put('semesters', { ...s, startDate: d.startDate, endDate: d.endDate }); toast('Сохранено'); } }); };
act['sem-archive'] = async () => { const s = activeSemester(); if (await confirmDialog(`Отправить семестр ${s.number} в архив? Данные сохранятся и останутся доступны через переключатель семестров.`, { okText: 'В архив' })) { await archiveSemester(s.id); toast('Семестр в архиве. Создайте следующий.'); act['new-semester'](); } };
act['sem-switch'] = (el) => saveSettings({ semesterId: el.dataset.id });

// ---------- импорт расписания ----------
act['imp-file'] = async (el) => {
  const file = el.files[0]; el.value = ''; if (!file) return;
  try { showImport(parseScheduleText(await file.text())); } catch (e) { sheet({ title: 'Файл не принят', body: `<p class="notice bad">${esc(e.message)}</p><p class="muted small">Ничего не изменено.</p>`, hideSubmit: true }); }
};
act['imp-undo'] = async () => { const b = lastImport(); if (await confirmDialog(`Откатить последний импорт (занятий: ${b.summary.events}, шаблонов: ${b.summary.series})? Занятия, добавленные импортом, будут удалены, а удалённые им — возвращены. Ручные правки и оценки не затрагиваются.`, { okText: 'Откатить', danger: true })) { await undoLastImport(); toast('Импорт отменён'); } };

function showImport(data) {
  const sem0 = activeSemester();
  if (!sem0) { toast('Сначала создайте семестр.', true); return; }
  const target = state.semesters.find((s) => s.number === data.semester && s.status !== 'archived') || sem0;
  const o = { semesterId: target.id, mode: 'add', startDate: target.startDate || '', removeManual: false, saveStart: true, accepted: new Set() };
  let pv;
  const paint = (root) => {
    pv = buildPreview(data, { semesterId: o.semesterId, mode: o.mode, startDate: o.startDate, removeManual: o.removeManual, accepted: o.accepted });
    const m = pv.meta;
    const nPat = pv.patterns.length;
    root.innerHTML = `
      <div class="small muted" style="margin-bottom:8px">${m.group ? `Группа ${esc(m.group)} · ` : ''}${m.semester != null ? `семестр ${m.semester} · ` : ''}${esc(m.academicYear)}<br>Источник: ${esc(m.source || 'не указан')}${m.generatedAt ? ' · файл составлен ' + esc(fmtDate(m.generatedAt.slice(0, 10), 'dmy')) : ''}</div>
      ${pv.warnings.map((w) => `<div class="notice warn">${esc(w)}</div>`).join('')}
      ${state.semesters.filter((s) => s.status !== 'archived').length > 1 ? fld('Куда импортировать', selectHtml('semesterId', state.semesters.filter((s) => s.status !== 'archived').map((s) => [s.id, 'Семестр ' + s.number]), o.semesterId)) : `<div class="small">Куда: <b>семестр ${pv.semester.number}</b></div>`}
      <div class="card" style="margin:10px 0;background:var(--bg)"><div class="stack small">
        <div><b>Занятий с точными датами: ${pv.newEvents.length}</b>${pv.range ? ` (с ${esc(fmtDate(pv.range.from, 'dmy'))} по ${esc(fmtDate(pv.range.to, 'dmy'))})` : ''}</div>
        <div>Еженедельных шаблонов без дат: <b>${nPat}</b>${pv.dupPatterns.length ? ` (уже есть: ${pv.dupPatterns.length})` : ''}</div>
        <div>Дубликаты (пропущены): <b>${pv.duplicates.length}</b> · Требуют проверки: <b>${pv.review.length}</b> · Нераспознано: <b>${pv.invalid.length}</b></div></div></div>
      ${nPat ? `<div class="notice ${pv.patternsPending ? 'warn' : ''}"><b>Даты начала в PDF нет.</b> Шаблоны без дат повторяются каждую неделю <i>с выбранной вами даты</i> и без конца — число недель в расписании не указано.${fld('Начать повторять с даты', inp('startDate', o.startDate, 'type="date"'), pv.patternsPending ? 'Без даты шаблоны не будут добавлены.' : '')}${!pv.semester.startDate ? `<label class="check"><input type="checkbox" name="saveStart" ${o.saveStart ? 'checked' : ''}> Сохранить как дату начала семестра</label>` : ''}</div>` : ''}
      ${pv.subjects.length ? `<h3 style="margin:10px 0 4px">Дисциплины</h3><div>${pv.subjects.map((s) => `<div class="item" style="min-height:40px"><div class="grow t">${esc(s.name)}</div><span class="small muted">${s.events ? s.events + ' дат' : ''}${s.events && s.patterns ? ' · ' : ''}${s.patterns ? s.patterns + ' шабл.' : ''}</span>${s.exists ? '' : '<span class="badge">новая</span>'}</div>`).join('')}</div>` : ''}
      ${pv.conflicts.length ? `<div class="notice warn" style="margin-top:10px"><b>Пересечения по времени (${pv.conflicts.length}):</b><br>${pv.conflicts.slice(0, 6).map((c) => `${esc(fmtDate(c.date, 'dmy'))}: ${esc(c.a)} ↔ ${esc(c.b)}`).join('<br>')}</div>` : ''}
      ${pv.review.length ? `<h3 style="margin:12px 0 4px">Требуют ручной проверки</h3><p class="muted small">Эти пункты не импортируются сами. Отметьте вариант, если уверены, что он верный.</p>${pv.review.map((r) => `<div class="notice warn"><b>${esc(r.raw)}</b><div class="small" style="margin:4px 0">${esc(r.reason)}</div>${r.sourceCell ? `<div class="tiny muted">${esc(r.sourceCell)}</div>` : ''}${r.candidateEvents.length || r.candidatePatterns.length ? `<label class="check"><input type="checkbox" data-rv="${esc(r.id)}" ${o.accepted.has(r.id) ? 'checked' : ''}> Добавить: ${r.candidateEvents.length ? `${r.candidateEvents.length} занятий (${esc(r.candidateEvents.slice(0, 3).map((e) => fmtDate(e.date, 'dm')).join(', '))}${r.candidateEvents.length > 3 ? '…' : ''})` : `шаблон «${esc(r.candidatePatterns[0].subject)}», ${esc(r.candidatePatterns[0].day.toLowerCase())}`}</label>` : ''}</div>`).join('')}` : ''}
      ${pv.invalid.length ? `<details><summary>Нераспознанные записи (${pv.invalid.length})</summary>${pv.invalid.map((i) => `<div class="small notice bad">${esc(i.reason)}</div>`).join('')}</details>` : ''}
      ${m.notes.length ? `<details><summary>Примечания к файлу</summary><ul class="small muted">${m.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></details>` : ''}
      <div class="fld" style="margin-top:12px"><span>Режим</span><label class="check"><input type="radio" name="mode" value="add" ${o.mode === 'add' ? 'checked' : ''}> Добавить новые (существующее не трогать)</label><label class="check"><input type="radio" name="mode" value="replace" ${o.mode === 'replace' ? 'checked' : ''}> Заменить ранее импортированное расписание</label>
      ${o.mode === 'replace' ? `<label class="check"><input type="checkbox" name="removeManual" ${o.removeManual ? 'checked' : ''}> Также удалить занятия, созданные вручную</label><div class="hint">Будет удалено занятий: ${pv.removedEvents.length}. Оценки и записи журнала не затрагиваются. Импорт можно откатить.</div>` : ''}</div>`;
  };
  sheet({ title: 'Предпросмотр импорта', submitText: 'Импортировать', body: '<div id="imp"></div>',
    onMount: (el) => {
      const root = el.querySelector('#imp'); paint(root);
      root.addEventListener('change', (e) => {
        const t = e.target;
        if (t.name === 'mode') o.mode = t.value; else if (t.name === 'semesterId') { o.semesterId = t.value; o.startDate = by('semesters', t.value).startDate || o.startDate; o.accepted.clear(); }
        else if (t.name === 'startDate') o.startDate = t.value; else if (t.name === 'saveStart') o.saveStart = t.checked; else if (t.name === 'removeManual') o.removeManual = t.checked;
        else if (t.dataset.rv) { t.checked ? o.accepted.add(t.dataset.rv) : o.accepted.delete(t.dataset.rv); } else return;
        paint(root);
      });
    },
    onSubmit: async () => {
      const total = pv.newEvents.length + (pv.patternsPending ? 0 : pv.patterns.length);
      if (!total && !(o.mode === 'replace' && pv.removedEvents.length)) throw new Error(pv.patternsPending ? 'Укажите дату начала повторений или снимите шаблоны — сейчас нечего импортировать.' : 'Нечего импортировать: всё уже есть или требует проверки.');
      if (o.mode === 'replace' && !(await confirmDialog(`Будет удалено занятий: ${pv.removedEvents.length}, затем добавлено новое расписание. Продолжить?`, { okText: 'Заменить', danger: true }))) return false;
      const b = await applyImport(pv, { saveStartDate: o.saveStart });
      toast(`Импортировано: занятий ${b.summary.events}, шаблонов ${b.summary.series}, новых дисциплин ${b.summary.subjects}`);
      location.hash = href(['plan']);
    } });
}

// ---------- резервная копия ----------
act.backup = async (el) => { el.setAttribute('disabled', ''); try { const r = await exportBackup(); toast(`Копия создана: ${fmtBytes(r.blob.size)}, файлов: ${r.manifest.files.length}. Сохраните её вне телефона.`); } catch (e) { toast(e.message, true); } finally { el.removeAttribute('disabled'); } };
act['restore-file'] = async (el) => {
  const file = el.files[0]; el.value = ''; if (!file) return;
  toast('Проверяем архив…');
  const info = await inspectBackup(file);
  if (!info.ok) { sheet({ title: 'Копию нельзя восстановить', hideSubmit: true, body: `<div class="notice bad">${info.problems.map(esc).join('<br>')}</div><p class="muted small">Ваши текущие данные не изменены.</p>` }); return; }
  const sm = info.summary;
  sheet({ title: 'Восстановление из копии', submitText: 'Заменить данные', danger: true,
    body: `<p class="small">Копия от <b>${esc(new Date(sm.createdAt).toLocaleString('ru-RU'))}</b>, проверена: контрольные суммы файлов совпадают.</p><div class="small">${Object.entries(sm.counts).map(([k, v]) => `<div class="row sp"><span>${esc(COUNT_LABELS[k] || k)}</span><b>${v}</b></div>`).join('')}<div class="row sp"><span>вложения</span><b>${sm.files} (${fmtBytes(sm.bytes)})</b></div></div><div class="notice warn" style="margin-top:10px"><b>Все текущие данные будут заменены</b> данными из копии.</div><label class="check"><input type="checkbox" name="snap" checked> Сначала сохранить копию текущих данных</label>`,
    onSubmit: async (f, d) => { if (d.snap) await exportBackup(); await restoreBackup(info); toast('Данные восстановлены'); location.hash = href(['home']); } });
};

// ---------- удаление ----------
act.wipe = () => sheet({ title: 'Удалить все данные', submitText: 'Удалить безвозвратно', danger: true, body: `<p>Будут удалены все дисциплины, расписание, оценки, файлы и настройки на этом устройстве. Если резервной копии нет — вернуть их будет нельзя.</p>${fld('Для подтверждения введите слово УДАЛИТЬ', inp('word', '', 'type="text" autocapitalize="characters"'))}`,
  onSubmit: async (f, d) => { if (d.word.trim().toUpperCase() !== 'УДАЛИТЬ') throw new Error('Слово не совпало. Данные не удалены.'); disconnectCloud();cancelCopies(); const ops = STORES.map((s) => ['clear', s]); ops.push(['put', 'settings', DEFAULT_SETTINGS()]); await commitOps(db, ops); await reload(); toast('Все данные удалены'); location.hash = href(['home']); } });
