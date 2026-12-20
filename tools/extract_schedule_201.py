#!/usr/bin/env python3
"""
Разбор колонки группы 201 из университетского PDF «МПД_1-3.pdf».

Ничего не берётся «из головы»: текст ячеек читается из PDF по координатам,
объединённые ячейки определяются по отсутствию вертикальной границы между
колонками 201 и 202, даты разбираются регулярными выражениями из самого текста,
а расшифровки аббревиатур сверяются с легендой внутри PDF.

Использование:  python3 extract_schedule_201.py МПД_1-3.pdf [out.json] [--debug]
"""
import sys, re, json, datetime, collections
import pdfplumber

DAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота']
SLOT_LABELS = ['8:30-9:50', '10:00-11:20', '12:20-13:40', '13:50-15:10', '15:30-16:50', '17:00-18:20']
SLOT_TIMES = [('08:30', '09:50'), ('10:00', '11:20'), ('12:20', '13:40'), ('13:50', '15:10'), ('15:30', '16:50'), ('17:00', '18:20')]

# Колонка 201 (границы получены из вертикальных линий таблицы PDF)
X0, X1 = 366.5, 422.6      # 201
X_RIGHT_GROUP = 590.0      # правый край 204
X_LEFT_GROUP = 366.5       # левый край 201
SEP_X = 422.5              # граница 201|202

# Расшифровки аббревиатур — сверяются с легендой PDF (assert ниже).
LEGEND = {
    'УП': 'Учебная практика',
    'НФ': 'Нормальная физиология',
    'ИН': 'Иностранный язык',
    'ПА': 'Патологическая анатомия',
    'А': 'Анатомия',
    'Эл ФКиС': 'Элективные курсы по физической культуре и спорту',
    'БХ': 'Биохимия',
    'ГЭЦ': 'Гистология, эмбриология, цитология',
}
# Полные названия, которые уже написаны в самой ячейке сеточного расписания
FULL_WORDS = {'Философия', 'Социология'}


def norm(s):
    return re.sub(r'\s+', ' ', s).strip()


def load(pdf_path):
    pdf = pdfplumber.open(pdf_path)
    pg = pdf.pages[0]
    words = pg.extract_words(keep_blank_chars=False, use_text_flow=False)
    return pg, words


def row_bands(pg, words):
    """Горизонтальные границы строк колонок 201–204 + привязка меток времени к строкам."""
    ys = set()
    for r in pg.rects:
        if r['x0'] < 370 and r['x1'] >= 585 and (r['bottom'] - r['top']) < 1.0 and 100 < r['top'] < 960:
            ys.add(round((r['top'] + r['bottom']) / 2, 1))
    bounds = sorted(ys)
    # слить близкие
    merged = []
    for y in bounds:
        if not merged or y - merged[-1] > 3:
            merged.append(y)
    labels = sorted([w for w in words if w['text'] in SLOT_LABELS and w['x0'] < 130], key=lambda w: w['top'])
    assert len(labels) == 36, f'ожидалось 36 меток времени, найдено {len(labels)}'
    # первая строка каждого дня начинается у верхней границы заголовка (≈ 97–98)
    last_c = (labels[-1]['top'] + labels[-1]['bottom']) / 2
    edges = [97.5] + merged + [last_c + 12]
    edges = sorted(set(edges))
    rows = []
    for i, w in enumerate(labels):
        yc = (w['top'] + w['bottom']) / 2
        top = max(e for e in edges if e < yc)
        bottom = min(e for e in edges if e > yc)
        rows.append({'day': DAYS[i // 6], 'slot': i % 6 + 1, 'top': top, 'bottom': bottom, 'label': w['text']})
        assert SLOT_LABELS.index(w['text']) == i % 6, 'порядок меток времени нарушен'
    return rows


def vertical_segments(pg, x_target, tol=1.0):
    segs = []
    for r in pg.rects:
        if (r['x1'] - r['x0']) < 2.5 and abs((r['x0'] + r['x1']) / 2 - x_target) < tol:
            segs.append((r['top'], r['bottom']))
    return segs


def covered(segs, top, bottom, margin=3):
    """True, если вертикальная линия покрывает всю высоту строки."""
    t, b = top + margin, bottom - margin
    # проверяем по нескольким точкам внутри строки
    pts = [t + (b - t) * k / 4 for k in range(5)]
    return all(any(s0 - 0.6 <= y <= s1 + 0.6 for s0, s1 in segs) for y in pts)


def extract_cells(pg, words, rows):
    sep_mid = vertical_segments(pg, SEP_X)          # 201|202
    sep_left = vertical_segments(pg, 366.7)         # левый край 201 (граница 1/2 курса)
    cells = []
    for r in rows:
        inside = [w for w in words if r['top'] < (w['top'] + w['bottom']) / 2 < r['bottom'] and w['x0'] > 360 and w['x1'] < 595]
        has_sep = covered(sep_mid, r['top'], r['bottom'])
        left_ok = covered(sep_left, r['top'], r['bottom'])
        if has_sep:
            col = [w for w in inside if X0 <= (w['x0'] + w['x1']) / 2 <= X1]
            text = norm(' '.join(w['text'] for w in sorted(col, key=lambda w: (round(w['top']), w['x0']))))
            merged = False
        else:
            # объединённая ячейка 201–204 (и возможно шире): берём весь текст в диапазоне
            lines = sorted(inside, key=lambda w: (round(w['top']), w['x0']))
            text = norm(' '.join(w['text'] for w in lines))
            merged = True
        cells.append({**r, 'text': text, 'merged': merged, 'left_boundary_ok': left_ok})
    return cells


DATE_RE = re.compile(r'(\d{1,2})\.(\d{1,2})')


def parse_dates(chunk):
    out = []
    for d, m in DATE_RE.findall(chunk):
        d, m = int(d), int(m)
        y = 2026 if m >= 8 else 2027          # учебный год 2026/2027, осенний семестр
        out.append(datetime.date(y, m, d))
    return out


def split_blocks(text):
    t = text.replace(';', ' ; ')
    return t


def parse_dated_cell(cell):
    """Разбор объединённой ячейки с датами. Возвращает список блоков."""
    text = cell['text']
    blocks = []
    # Делим по '/' и ';' на предметные блоки, но «;» внутри ПА относится к тому же предмету
    # (строка вида  «... ауд.8; (03.09, 17.09, 01.10 - на кафедре)»).
    parts = re.split(r'\s/\s|\s;\s(?=[А-ЯЁ])', text)
    for part in parts:
        part = norm(part)
        m = re.match(r'^(?P<name>[^()]+?)\s*\((?P<n>\d+)\)\s*(?P<rest>.*)$', part)
        if not m:
            blocks.append({'raw': part, 'error': 'не удалось выделить название и количество'})
            continue
        name = norm(m.group('name').rstrip(' ,'))
        n = int(m.group('n'))
        rest = m.group('rest')
        groups = re.findall(r'\(([^()]*)\)', rest)
        tail = re.sub(r'\([^()]*\)', ' ', rest)
        b = {'raw': part, 'name': name, 'declared': n, 'groups': []}
        # Сегменты дат: каждая скобка — отдельный список; комната — по тексту после/внутри
        for gi, g in enumerate(groups):
            room = ''
            if re.search(r'на\s+кафедре', g):
                room = 'на кафедре'
            b['groups'].append({'dates': parse_dates(g), 'room': room, 'text': norm(g)})
        # комната после списка дат («ауд 8», «ауд.8», «ауд. 7», «на кафедре»)
        rm = re.search(r'ауд\.?\s*(\d+)', tail)
        if rm and b['groups']:
            b['groups'][0]['room'] = f'ауд. {rm.group(1)}'
        elif re.search(r'на\s+кафедре', tail) and b['groups'] and not b['groups'][0]['room']:
            b['groups'][0]['room'] = 'на кафедре'
        b['tail'] = norm(tail)
        blocks.append(b)
    return blocks


def main():
    pdf_path = sys.argv[1]
    out_path = next((a for a in sys.argv[2:] if a.endswith('.json')), None)
    debug = '--debug' in sys.argv
    pg, words = load(pdf_path)

    # --- проверка легенды в самом PDF ---
    legend_text = norm(' '.join(w['text'] for w in words if w['top'] > 975))
    for abbr, full in LEGEND.items():
        # легенда в PDF печатается столбцами; проверяем наличие расшифровки по ключевым словам
        key = full.split()[0]
        assert key in legend_text, f'в легенде PDF не найдено «{full}»'
    title = norm(' '.join(w['text'] for w in words if w['top'] < 90))

    rows = row_bands(pg, words)
    cells = extract_cells(pg, words, rows)

    if debug:
        for c in cells:
            print(f"{c['day'][:2]} {c['slot']} [{c['top']:.0f}-{c['bottom']:.0f}] {'MERGED' if c['merged'] else 'cell  '} left_ok={c['left_boundary_ok']} | {c['text']}")

    events, patterns, review, notes = [], [], [], []
    weekday_idx = {d: i for i, d in enumerate(DAYS)}

    for c in cells:
        text = c['text']
        if not text:
            continue
        day, slot = c['day'], c['slot']
        start, end = SLOT_TIMES[slot - 1]
        ref = f"{day}, пара {slot} ({start}–{end})"
        if not c['merged']:
            if text in LEGEND:
                patterns.append({
                    'day': day, 'slot': slot, 'start': start, 'end': end,
                    'subject': LEGEND[text], 'kind': 'Не указан', 'room': '',
                    'repeat': 'weekly', 'confidence': 'grid',
                    'sourceCell': f'{ref}; в ячейке группы 201 указано «{text}» без дат',
                })
            elif text in FULL_WORDS:
                # полное название без дат — отправляем на ручную проверку (см. ниже)
                review.append({
                    'id': f'rv-{day[:2].lower()}-{slot}-{text.lower()}',
                    'sourceCell': f'{ref}; в ячейке группы 201 указано «{text}» без дат',
                    'raw': text,
                    'reason': ('Ячейка без дат, а в этой же таблице у предмета есть отдельный датированный блок '
                               'с ограниченным числом занятий. Из PDF не следует, сколько недель идёт это занятие '
                               'и параллельно ли оно с датированным блоком.'),
                    'candidatePatterns': [{
                        'day': day, 'slot': slot, 'start': start, 'end': end,
                        'subject': text, 'kind': 'Не указан', 'room': '', 'repeat': 'weekly',
                        'confidence': 'needs_review', 'sourceCell': ref,
                    }],
                })
            else:
                review.append({'id': f'rv-{day[:2].lower()}-{slot}', 'sourceCell': ref, 'raw': text,
                               'reason': 'Текст ячейки не совпал ни с одной аббревиатурой легенды.'})
            continue

        # объединённая ячейка
        m_fz = re.match(r'^(ФЗОЖ)\s*\((.+)\)$', text)
        if m_fz:
            inner = m_fz.group(2)
            if inner in ('лекции + практические занятия', 'л + пр'):
                patterns.append({
                    'day': day, 'slot': slot, 'start': start, 'end': end,
                    'subject': 'ФЗОЖ', 'kind': 'Лекции и практические занятия', 'room': '',
                    'repeat': 'weekly', 'confidence': 'grid',
                    'sourceCell': f'{ref}; ячейка 201–204: «{text}», даты не указаны',
                    'note': 'В PDF расшифровка «ФЗОЖ» не приведена — название оставлено как в расписании.',
                })
                continue
        blocks = parse_dated_cell(c)
        ok = True
        cell_events = []
        for b in blocks:
            if 'error' in b:
                ok = False
                review.append({'id': f'rv-{day[:2].lower()}-{slot}', 'sourceCell': ref, 'raw': b['raw'], 'reason': b['error']})
                continue
            all_dates = [d for g in b['groups'] for d in g['dates']]
            problems = []
            if len(all_dates) != b['declared']:
                problems.append(f"в скобках указано занятий: {b['declared']}, а дат в ячейке: {len(all_dates)}")
            for d in all_dates:
                if d.weekday() != weekday_idx[day]:
                    problems.append(f"{d.strftime('%d.%m.%Y')} — это {DAYS[d.weekday()].lower()}, а ячейка стоит в «{day.lower()}»")
            if len(set(all_dates)) != len(all_dates):
                problems.append('в списке есть повторяющиеся даты')
            evs = []
            for g in b['groups']:
                for d in g['dates']:
                    evs.append({
                        'date': d.isoformat(), 'day': DAYS[d.weekday()], 'slot': slot, 'start': start, 'end': end,
                        'subject': b['name'], 'kind': 'Не указан', 'room': g['room'],
                        'confidence': 'verified', 'sourceCell': f'{ref}; ячейка 201–204: «{b["name"]} ({b["declared"]})»',
                    })
            evs.sort(key=lambda e: e['date'])
            if problems:
                review.append({
                    'id': f'rv-{day[:2].lower()}-{slot}-' + re.sub(r'\W+', '-', b['name'].lower())[:24],
                    'sourceCell': ref, 'raw': b['raw'],
                    'reason': 'Ячейка противоречит сама себе: ' + '; '.join(problems) + '. Даты не импортированы автоматически — выберите, что верно.',
                    'candidateEvents': evs,
                })
            else:
                cell_events.extend(evs)
        events.extend(cell_events)

    # --- заметки про неоднозначные места (не блокируют импорт) ---
    ev_by_subject = collections.defaultdict(list)
    for e in events:
        ev_by_subject[e['subject']].append(e)
    for e in ev_by_subject.get('Биохимия', []):
        e['note'] = ('Место не указано явно: в PDF «на кафедре» стоит после второго списка дат '
                     '(Нормальная физиология), поэтому для Биохимии аудитория не заполнена.')
    for e in ev_by_subject.get('Философия', []):
        e['note'] = 'Место не указано: «на кафедре» в PDF относится к Социологии.'

    for i, r in enumerate(review, 1):
        r['id'] = f'review-{i}'

    # --- проверки согласованности ---
    seen = collections.Counter((e['date'], e['slot']) for e in events)
    clash = [k for k, v in seen.items() if v > 1]
    assert not clash, f'в файле есть наложения дат/пар: {clash}'

    result = {
        'format': 'academic-planner-schedule',
        'version': 1,
        'group': '201',
        'semester': 3,
        'academicYear': '2026/2027',
        'source': 'МПД_1-3.pdf',
        'sourceTitle': title,
        'generatedAt': datetime.datetime.now().astimezone().isoformat(timespec='seconds'),
        'generator': 'tools/extract_schedule_201.py (координатный разбор PDF, колонка 201)',
        'events': sorted(events, key=lambda e: (e['date'], e['slot'])),
        'patterns': patterns,
        'review': review,
        'notes': [
            'Взята только колонка группы 201 (2 курс). Остальные группы пропущены.',
            'Типы занятий (лекция/семинар/практика) в PDF не указаны, кроме ФЗОЖ — везде стоит «Не указан».',
            'События с датами взяты дословно из списков дат в ячейках. Год определён по учебному году 2026/2027: сентябрь–декабрь — 2026, январь — 2027; день недели каждой даты сверен с днём ячейки.',
            'Ячейки без дат (аббревиатуры) записаны как еженедельные шаблоны (patterns). Даты начала и окончания в PDF не указаны, поэтому приложение требует вручную подтвердить дату начала при импорте.',
        ],
    }
    if out_path:
        with open(out_path, 'w', encoding='utf-8') as f:
            json.dump(result, f, ensure_ascii=False, indent=2)
    print(f"events={len(events)} patterns={len(patterns)} review={len(review)}")
    return result


if __name__ == '__main__':
    main()
