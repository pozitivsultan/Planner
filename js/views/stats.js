import { routes, act, href, parseHash, go } from '../core.js';
import { state, by, activeSemester, semSubjects, gradeList, subjectAverage, fmtAvg, put } from '../store.js';
import { esc, todayISO, addDays, fmtDuration, fmtDate, WD_SHORT, weekdayIdx, sortBy } from '../util.js';
import { emptyState, sheet, fld, inp, selectHtml, toast, mark } from '../ui.js';
import { weekRange, focusSeconds, semFocusSeconds, activeTasks } from '../calc.js';

function lineChart(points) {
  const W = 320, H = 150, pl = 26, pr = 8, pt = 10, pb = 22;
  const y = (v) => pt + (H - pt - pb) * (1 - (v - 2) / 3);
  const x = (i) => pl + (points.length === 1 ? 0 : (W - pl - pr) * (i / (points.length - 1)));
  const grid = [2, 3, 4, 5].map((v) => `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-dasharray="3 3"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.avg).toFixed(1)}`).join(' ');
  const dots = points.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.avg).toFixed(1)}" r="3.5" fill="var(--accent)"><title>${fmtDate(p.date, 'dmy')}: ${p.avg.toFixed(2)}</title></circle>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Динамика среднего балла">${grid}<path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linejoin="round"/>${dots}<text x="${pl}" y="${H - 4}">${fmtDate(points[0].date, 'dm')}</text><text x="${W - pr}" y="${H - 4}" text-anchor="end">${fmtDate(points[points.length - 1].date, 'dm')}</text></svg>`;
}
function barChart(days) {
  const W = 320, H = 130, pb = 22, max = Math.max(60, ...days.map((d) => d.sec)) ;
  const bw = 30, gap = (W - bw * 7) / 8;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Время работы за 7 дней">${days.map((d, i) => { const h = (H - pb - 16) * (d.sec / max); const x = gap + i * (bw + gap); return `<rect x="${x}" y="${H - pb - h}" width="${bw}" height="${Math.max(h, d.sec ? 2 : 0)}" rx="4" fill="var(--accent)" opacity="${d.today ? 1 : .65}"><title>${fmtDuration(d.sec)}</title></rect><text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${d.label}</text>${d.sec ? `<text x="${x + bw / 2}" y="${H - pb - h - 4}" text-anchor="middle">${Math.round(d.sec / 60)}м</text>` : ''}`; }).join('')}</svg>`;
}

routes.stats = () => {
  const sem = activeSemester();
  if (!sem) return { title: 'Статистика', tab: 'study', back: href(['study']), html: emptyState('Сначала создайте семестр.') };
  const { query } = parseHash();
  const subs = semSubjects();
  const sel = subs.find((s) => s.id === query.s) || null;
  // успеваемость
  const all = (sel ? [sel] : subs).flatMap((s) => gradeList(s.id));
  const dated = sortBy(all.filter((g) => g.date), 'date');
  let run = 0; const pts = dated.map((g, i) => { run += g.v; return { date: g.date, avg: run / (i + 1) }; });
  const overall = all.length ? all.reduce((a, g) => a + g.v, 0) / all.length : null;
  const perSubj = subs.map((s) => ({ s, ...subjectAverage(s.id) })).filter((x) => x.count);
  const grades = `<section class="card"><div class="hd"><h2>Успеваемость</h2><select data-onchange="stats-subject" aria-label="Дисциплина" style="width:auto;min-height:40px">${selectHtml('x', [['', 'Все дисциплины'], ...subs.map((s) => [s.id, s.name])], sel?.id || '').replace(/^<select[^>]*>|<\/select>$/g, '')}</select></div>
    <div class="row sp"><div><div class="muted small">Средний балл</div><div class="avg">${fmtAvg(overall)}</div></div><div class="muted small" style="text-align:right">оценок: ${all.length}</div></div>
    <div style="margin-top:10px">${pts.length >= 2 ? lineChart(pts) : emptyState(all.length ? 'Для графика нужно минимум две оценки с указанной датой.' : 'Оценок пока нет. Они появятся из журнала дисциплин.')}</div>
    ${!sel && perSubj.length ? `<div style="margin-top:10px">${perSubj.map((x) => `<div class="item">${mark(x.s.color)}<div class="grow t">${esc(x.s.name)}</div><span class="badge">${x.count}</span><b class="num" style="min-width:44px;text-align:right">${fmtAvg(x.avg)}</b></div>`).join('')}</div>` : ''}</section>`;
  // задачи
  const tasks = activeTasks(), done = tasks.filter((t) => t.completed).length, goal = sem.taskGoal || 0;
  const tasksCard = `<section class="card"><div class="hd"><h2>Учебные задачи</h2><button class="more" data-act="task-goal">${goal ? 'Изменить цель' : 'Задать цель'}</button></div>
    <div class="stat"><b class="num">${done}</b><span class="muted">выполнено${goal ? ` из ${goal} запланированных на семестр` : ''}</span></div>
    ${goal ? `<div class="bar" style="margin-top:8px" role="progressbar" aria-valuenow="${done}" aria-valuemax="${goal}"><i style="width:${Math.min(100, Math.round((done / goal) * 100))}%"></i></div>` : '<p class="muted small" style="margin-top:6px">Укажите, сколько задач вы хотите выполнить за семестр, — появится шкала прогресса.</p>'}<p class="muted small" style="margin:8px 0 0">Открытых задач: ${tasks.length - done}</p></section>`;
  // время
  const today = todayISO(), [wf, wt] = weekRange(today);
  const days = Array.from({ length: 7 }, (_, i) => { const d = addDays(today, i - 6); return { sec: focusSeconds(d, d), label: WD_SHORT[weekdayIdx(d)], today: d === today }; });
  const focus = `<section class="card"><h2>Интеллектуальная работа</h2><div class="metrics"><div><b style="font-size:19px">${esc(fmtDuration(focusSeconds(today, today)))}</b><span>сегодня</span></div><div><b style="font-size:19px">${esc(fmtDuration(focusSeconds(wf, wt)))}</b><span>неделя</span></div><div><b style="font-size:19px">${esc(fmtDuration(semFocusSeconds()))}</b><span>семестр</span></div></div><div style="margin-top:10px">${barChart(days)}</div></section>`;
  return { title: 'Статистика', tab: 'study', back: href(['study']), html: grades + tasksCard + focus };
};
act['stats-subject'] = (el) => go(['stats'], el.value ? { s: el.value } : {});
act['task-goal'] = () => {
  const sem = activeSemester();
  sheet({ title: 'Цель по задачам', body: fld('Сколько учебных задач выполнить за семестр', inp('goal', sem.taskGoal || '', 'type="number" min="0" max="9999" inputmode="numeric"'), '0 или пусто — цель не задана.'),
    onSubmit: async (f, d) => { const n = Number(d.goal || 0); if (!Number.isInteger(n) || n < 0 || n > 9999) throw new Error('Введите целое число от 0 до 9999.'); await put('semesters', { ...sem, taskGoal: n }); toast('Цель сохранена'); } });
};
