// Генерация дат повторяющихся серий и материализация событий. Чистые функции.
import { addDays, nextWeekdayOnOrAfter, weekdayIdx, validISO } from './util.js';

/** Даты серии. series: {firstDate, weekday, repeat:'weekly'|'biweekly'|'dates', dates[], count, endDate}.
 *  until — верхняя граница (включительно), нужна только для серий без конца. */
export function seriesDates(series, until = null) {
  const out = [];
  if (series.repeat === 'dates') {
    const ex = new Set(series.exclude || []);
    const ds = [...new Set((series.dates || []).filter(validISO))].filter((d) => !ex.has(d)).sort();
    return series.count ? ds.slice(0, series.count) : ds;
  }
  const step = series.repeat === 'biweekly' ? 14 : 7;
  let d = nextWeekdayOnOrAfter(series.firstDate, series.weekday ?? weekdayIdx(series.firstDate));
  const hardEnd = series.endDate || null;
  const excl = new Set(series.exclude || []); // пропущенные даты не считаются в числе занятий
  for (let i = 0; i < 2000; i++) {
    if (excl.has(d)) { d = addDays(d, step); continue; }
    if (series.count && out.length >= series.count) break;
    if (hardEnd && d > hardEnd) break;
    if (!series.count && !hardEnd && (!until || d > until)) break;
    if (until && d > until && !series.count) break;
    out.push(d);
    d = addDays(d, step);
  }
  return out;
}

/** Серия «открытая» — нет ни числа занятий, ни даты окончания. */
export const isOpen = (series, semesterEnd) => series.repeat !== 'dates' && !series.count && !series.endDate && !semesterEnd;

/** Новые события серии, которых ещё нет (по origDate). existing — события этой серии (любой статус). */
export function newSeriesEvents(series, existing, { until = null, semesterEnd = null, makeId }) {
  const eff = { ...series, endDate: series.endDate || (series.count ? null : semesterEnd) || null };
  const dates = seriesDates(eff, until);
  const have = new Set(existing.map((e) => e.origDate || e.date));
  const out = [];
  dates.forEach((date, i) => {
    if (have.has(date)) return;
    out.push({
      id: makeId(), semesterId: series.semesterId, subjectId: series.subjectId, date,
      slot: series.slot ?? null, start: series.start, end: series.end, kind: series.kind || '', room: series.room || '',
      seriesId: series.id, seriesIndex: i + 1, origDate: date, status: 'scheduled', moved: false,
      source: series.source === 'import' ? 'import' : 'series', importBatchId: series.importBatchId || null,
    });
  });
  return out;
}
