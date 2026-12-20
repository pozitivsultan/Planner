import { routes, act } from '../core.js';
import { state, by } from '../store.js';
import { esc, fmtDate, todayISO, sortBy } from '../util.js';
import { icon, emptyState } from '../ui.js';
import { goalSheet, toggleGoal } from './shared.js';

const row = (g) => `<div class="item ${g.completed ? 'done' : ''}"><label class="check"><input type="checkbox" data-act="goal-toggle" data-id="${g.id}" ${g.completed ? 'checked' : ''} aria-label="Выполнено"></label><button class="grow" style="text-align:left;background:none;border:0;padding:0;cursor:pointer;min-height:44px" data-act="goal-edit" data-id="${g.id}"><div class="t">${esc(g.title)}</div><div class="s">${esc(g.category)}${g.dueDate ? ' · до ' + esc(fmtDate(g.dueDate, 'wd')) + (!g.completed && g.dueDate < todayISO() ? ' · просрочено' : '') : ''}</div></button></div>`;
routes.goals = () => {
  const open = sortBy(state.goals.filter((g) => !g.completed), (g) => g.dueDate || '9999'), done = state.goals.filter((g) => g.completed);
  const cats = [...new Set(open.map((g) => g.category))];
  return { title: 'Цели', tab: 'goals', html: `<p class="muted small">Личные цели не входят в учебную статистику.</p>${open.length ? cats.map((c) => `<section class="card"><h2>${esc(c)}</h2>${open.filter((g) => g.category === c).map(row).join('')}</section>`).join('') : emptyState('<b>Целей пока нет.</b> Поставьте цель, при желании со сроком и напоминанием.')}${done.length ? `<details class="card"><summary>Достигнуто: ${done.length}</summary>${done.map(row).join('')}</details>` : ''}<div class="fab-row"><button class="btn primary" data-act="goal-new">${icon('plus', 'sm')} Новая цель</button></div>` };
};
act['goal-new'] = () => goalSheet();
act['goal-edit'] = (el) => goalSheet(el.dataset.id);
