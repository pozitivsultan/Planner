import {act} from "../core.js";
// Общие листы: задачи, цели, напоминания.
import { state, put, del, by, activeSemester, commit } from '../store.js';
import { sheet, fld, inp, selectHtml, subjectOptions, confirmDialog, icon, toast } from '../ui.js';
import { REMINDER_KINDS } from '../reminders.js';
import { esc, validISO, nowISO, todayISO } from '../util.js';

export function reminderFields(specs = []) {
  const has = (k) => specs.some((s) => s.kind === k);
  const custom = specs.find((s) => s.kind === 'custom');
  return `<div class="fld"><span>Напомнить</span>${REMINDER_KINDS.filter(([k]) => k !== 'custom').map(([k, t]) => `<label class="check"><input type="checkbox" data-multi name="rem" value="${k}" ${has(k) ? 'checked' : ''}> ${t}</label>`).join('')}
  <label class="fld" style="margin:6px 0 0"><span>Своя дата и время (необязательно)</span><input type="datetime-local" name="remAt" value="${esc(custom?.at || '')}"></label>
  <div class="hint">Напоминание появится во «Входящих» (колокольчик на главной) при открытии приложения; системное уведомление — если оно разрешено в настройках. Если ничего не выбрано — напоминаний не будет.</div></div>`;
}
export function readReminders(d) {
  const out = (d.rem || []).map((kind) => ({ kind }));
  if (d.remAt) out.push({ kind: 'custom', at: d.remAt });
  return out;
}

act.makeup=()=>taskSheet(null,true);
export function taskSheet(id,makeup=false,defaultDate='') {
  const t = id ? by('tasks', id) : null;
  const dialog=sheet({
    title: t ? 'Задача' : 'Новая задача',
    body: `${fld('Название', inp('title', t?.title || '', 'type="text" required maxlength="200"'))}
      ${fld('Дисциплина (необязательно)', subjectOptions(t?.subjectId || ''))}
      ${fld('Срок выполнения (необязательно)', inp('dueDate', t?.dueDate ?? defaultDate, 'type="date"'))}
      ${fld('Сдать до (необязательно)', inp('dueTime', t?.dueTime || '', 'type="time"'))}
      <label class="check"><input type="checkbox" name="makeup" ${makeup||t?.makeup?'checked':''}>Учебный долг</label>
      <div data-debt ${makeup||t?.makeup?'':'hidden'}>${fld('Что нужно сдать',selectHtml('debtType',[['makeup','Отработка'],['diagnostic','Диагностика'],['credit','Зачёт']],t?.debtType))}</div>${reminderFields(t?.reminders)}
      ${t ? `<button type="button" class="btn danger block" data-del>Удалить задачу</button>` : ''}`,
    onMount: (el, r) => el.querySelector('[data-del]')?.addEventListener('click', async () => { if (await confirmDialog('Удалить эту задачу?', { danger: true, okText: 'Удалить' })) { await del('tasks', t.id); r.close(); toast('Задача удалена'); } }),
    onSubmit: async (f, d) => {
      const title = d.title.trim(); if (!title) throw new Error('Введите название задачи.');
      if(d.dueTime&&!d.dueDate)throw new Error('Для времени сдачи выберите дату.');
      if (d.dueDate && !validISO(d.dueDate)) throw new Error('Некорректная дата.');
      const rem = d.dueDate ? readReminders(d) : readReminders(d).filter((r) => r.kind === 'custom');
      if (!d.dueDate && readReminders(d).some((r) => r.kind !== 'custom')) throw new Error('Напоминания «за N дней» требуют срока выполнения.');
      await put('tasks', { ...(t || { semesterId: activeSemester()?.id || '', completed: false, completedAt: null }), makeup:!!d.makeup,debtType:d.debtType, title, subjectId: d.subjectId || '', dueDate: d.dueDate || '', dueTime:d.dueTime||'', reminders: rem });
      toast(t ? 'Задача сохранена' : 'Задача добавлена');
    },
  });
  dialog.form.elements.makeup.onchange=e=>dialog.form.querySelector('[data-debt]').hidden=!e.target.checked;
}
export async function toggleTask(id) {
  const t = by('tasks', id); if (!t) return;
  await put('tasks', { ...t, completed: !t.completed, completedAt: !t.completed ? nowISO() : null });
}

export const GOAL_CATEGORIES = ['Учёба', 'Наука', 'Языки', 'Личное развитие', 'Другое'];
export function goalSheet(id) {
  const g = id ? by('goals', id) : null;
  sheet({
    title: g ? 'Цель' : 'Новая цель',
    body: `${fld('Название цели', inp('title', g?.title || '', 'type="text" required maxlength="200"'))}
      ${fld('Категория', `<input name="category" list="goal-cats" value="${esc(g?.category || 'Учёба')}" maxlength="40"><datalist id="goal-cats">${GOAL_CATEGORIES.map((c) => `<option value="${c}">`).join('')}</datalist>`)}
      ${fld('Срок выполнения (необязательно)', inp('dueDate', g?.dueDate || '', 'type="date"'))}
      ${reminderFields(g?.reminders)}
      ${g ? `<button type="button" class="btn danger block" data-del>Удалить цель</button>` : ''}`,
    onMount: (el, r) => el.querySelector('[data-del]')?.addEventListener('click', async () => { if (await confirmDialog('Удалить эту цель?', { danger: true, okText: 'Удалить' })) { await del('goals', g.id); r.close(); toast('Цель удалена'); } }),
    onSubmit: async (f, d) => {
      const title = d.title.trim(); if (!title) throw new Error('Введите название цели.');
      if (d.dueDate && !validISO(d.dueDate)) throw new Error('Некорректная дата.');
      if (!d.dueDate && readReminders(d).some((r) => r.kind !== 'custom')) throw new Error('Напоминания «за N дней» требуют срока выполнения.');
      await put('goals', { ...(g || { completed: false, completedAt: null }), title, category: (d.category || 'Другое').trim() || 'Другое', dueDate: d.dueDate || '', reminders: readReminders(d) });
      toast(g ? 'Цель сохранена' : 'Цель добавлена');
    },
  });
}
export async function toggleGoal(id) { const g = by('goals', id); if (g) await put('goals', { ...g, completed: !g.completed, completedAt: !g.completed ? nowISO() : null }); }
