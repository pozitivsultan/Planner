from e2e_lib import *
import datetime

PDF_EXPECT_DATED = {  # дословно из PDF (колонка 201), количество занятий
    'Гистология, эмбриология, цитология': 9, 'Биохимия': 9, 'Нормальная физиология': 9,
    'Патологическая анатомия': 12, 'Философия': 6, 'Социология': 6}

@T('Первый запуск: создаётся семестр 3, после перезагрузки данные на месте')
def t_first_run(p):
    a = App(p).semester(3)
    eq(len(a.st('semesters')), 1); eq(a.st('semesters')[0]['number'], 3)
    a.reload(); eq(a.st('semesters')[0]['number'], 3); ok(a.pg.locator('.sheet').count() == 0, 'онбординг не должен повторяться')
    eq(a.errs, []); a.close()

@T('Импорт группы 201: ровно те занятия, что в PDF; обзор по ячейкам')
def t_import_201(p):
    a = App(p).semester(3); a.import_bundled()
    ev = a.st('events'); series = a.st('series')
    eq(len([e for e in ev if not e['seriesId']]), 51, 'датированных занятий')
    eq(len(series), 17, 'шаблонов')
    names = {s['name'] for s in a.st('subjects')}
    for bad in ['Фармакология', 'Волонтерская деятельность', 'Биология', 'Общая гигиена', 'Химия', 'Анатомия человека, топографическая анатомия']:
        ok(bad not in names, f'чужая дисциплина попала в импорт: {bad}')
    eq(names, {'Анатомия', 'Биохимия', 'Гистология, эмбриология, цитология', 'Иностранный язык', 'Нормальная физиология', 'Патологическая анатомия', 'Социология', 'Учебная практика', 'ФЗОЖ', 'Философия', 'Элективные курсы по физической культуре и спорту'})
    sname = {s['id']: s['name'] for s in a.st('subjects')}
    dated = [e for e in ev if not e['seriesId']]
    for subj, n in PDF_EXPECT_DATED.items():
        eq(len([e for e in dated if sname[e['subjectId']] == subj]), n, subj)
    # день недели каждой даты совпадает с днём ячейки PDF
    exp_day = {'Гистология, эмбриология, цитология': 3, 'Биохимия': 3, 'Нормальная физиология': 3, 'Патологическая анатомия': 3, 'Философия': 1, 'Социология': 1}
    exp_slot = {'Гистология, эмбриология, цитология': 1, 'Биохимия': 2, 'Нормальная физиология': 2, 'Патологическая анатомия': 3, 'Философия': 3, 'Социология': 3}
    for e in dated:
        n = sname[e['subjectId']]
        eq(datetime.date.fromisoformat(e['date']).weekday(), exp_day[n], f'день недели {n} {e["date"]}')
        eq(e['slot'], exp_slot[n], f'пара {n} {e["date"]}')
    ok(min(e['date'] for e in dated) == '2026-09-01' and max(e['date'] for e in dated) == '2027-01-14')
    a.close()

def day(a, date):
    return sorted([(e['start'], a.js("id=>window.__ap.S.subjectName(id)", e['subjectId']) if False else None) for e in []])

def names_on(a, date):
    return a.js("""d=>{const S=window.__ap.S;return S.state.events.filter(e=>e.date===d&&e.status!=='cancelled').sort((x,y)=>x.start.localeCompare(y.start)).map(e=>[e.start,S.subjectName(e.subjectId),e.room||''])}""", date)

@T('Проверка конкретных дней по PDF (пн, вт, ср, чт, пт, сб)')
def t_days(p):
    a = App(p).semester(3); a.import_bundled()
    # понедельник 07.09: УП на парах 2-4, НФ на парах 5-6
    eq(names_on(a, '2026-09-07'), [['10:00', 'Учебная практика', ''], ['12:20', 'Учебная практика', ''], ['13:50', 'Учебная практика', ''], ['15:30', 'Нормальная физиология', ''], ['17:00', 'Нормальная физиология', '']])
    # вторник 01.09: философия (лекционный блок, пара 3), ИН (4), ПА (5, 6)
    eq(names_on(a, '2026-09-08')[:1], [['12:20', 'Философия', '']])
    t = names_on(a, '2026-09-08'); eq([x[1] for x in t], ['Философия', 'Иностранный язык', 'Патологическая анатомия', 'Патологическая анатомия'])
    eq(names_on(a, '2026-10-13')[0], ['12:20', 'Социология', 'на кафедре'])
    # среда 09.09: А, А, Эл ФКиС
    eq([x[1] for x in names_on(a, '2026-09-09')], ['Анатомия', 'Анатомия', 'Элективные курсы по физической культуре и спорту'])
    # четверг 03.09: ГЭЦ ауд.8, БХ, ПА на кафедре; 10.09: НФ, ПА ауд.8
    eq(names_on(a, '2026-09-03'), [['08:30', 'Гистология, эмбриология, цитология', 'ауд. 8'], ['10:00', 'Биохимия', ''], ['12:20', 'Патологическая анатомия', 'на кафедре']])
    eq(names_on(a, '2026-09-10'), [['10:00', 'Нормальная физиология', 'на кафедре'], ['12:20', 'Патологическая анатомия', 'ауд. 8']])
    # пятница 04.09: ФЗОЖ ×2 (12:20, 13:50); пятничная Анатомия (6/12) НЕ импортирована; Философия/Социология-шаблоны НЕ импортированы
    eq([x[1] for x in names_on(a, '2026-09-04')], ['ФЗОЖ', 'ФЗОЖ'])
    eq([x[1] for x in names_on(a, '2026-09-11')], ['ФЗОЖ', 'ФЗОЖ'])
    # суббота 05.09: БХ, БХ, ГЭЦ, ГЭЦ
    eq([x[1] for x in names_on(a, '2026-09-05')], ['Биохимия', 'Биохимия', 'Гистология, эмбриология, цитология', 'Гистология, эмбриология, цитология'])
    # воскресенье пусто; до начала повторений — пусто
    eq(names_on(a, '2026-09-06'), []); eq(names_on(a, '2026-08-31'), [])
    a.close()

@T('Неоднозначные ячейки не импортируются молча, но принимаются вручную')
def t_review(p):
    a = App(p).semester(3); a.import_bundled()
    sname = {s['id']: s['name'] for s in a.st('subjects')}
    ok(not any('топографическая' in n for n in sname.values()))
    ok(not any(s['kind'] == '' and sname[s['subjectId']] in ('Философия', 'Социология') for s in a.st('series')), 'пятничные Философия/Социология не должны стать шаблонами сами')
    a.pick_schedule(); a.set_start('2026-09-01')
    a.pg.check('[data-rv="review-1"]'); a.pg.wait_for_timeout(200)
    txt = a.pg.inner_text('#imp'); ok('Занятий с точными датами: 12' in txt, txt[:400])
    a.pg.click('.sheet [type=submit]'); a.pg.wait_for_selector('.sheet', state='detached'); a.pg.wait_for_timeout(300)
    anat = [e for e in a.st('events') if sname.get(e['subjectId'], '') == '' or True]
    names = {s['name']: s['id'] for s in a.st('subjects')}
    mine = [e for e in a.st('events') if e['subjectId'] == names['Анатомия человека, топографическая анатомия']]
    eq(len(mine), 12); eq(sorted(e['date'] for e in mine)[0], '2026-09-11'); eq(sorted(e['date'] for e in mine)[-1], '2027-01-15')
    a.close()

@T('Повторный импорт не создаёт дубликатов')
def t_dupes(p):
    a = App(p).semester(3); a.import_bundled(); n1 = len(a.st('events')); s1 = len(a.st('series'))
    a.pick_schedule()
    txt = a.pg.inner_text('#imp'); ok('Занятий с точными датами: 0' in txt and 'Дубликаты (пропущены): 51' in txt, txt[:300])
    a.pg.click('.sheet [type=submit]'); a.pg.wait_for_timeout(500)
    ok('Нечего импортировать' in a.pg.inner_text('.sheet .form-error'), 'нет сообщения о пустом импорте')
    a.pg.click('.sheet [data-close]'); eq(len(a.st('events')), n1); eq(len(a.st('series')), s1); a.close()

@T('Откат импорта возвращает прежнее состояние')
def t_undo(p):
    a = App(p).semester(3); a.import_bundled()
    ok(len(a.st('events')) > 51)
    a.go('#/settings'); a.pg.click('[data-act=imp-undo]'); a.pg.click('.sheet [type=submit]'); a.pg.wait_for_selector('.sheet', state='detached'); a.pg.wait_for_timeout(300)
    eq(len(a.st('events')), 0); eq(len(a.st('series')), 0); eq(len(a.st('subjects')), 0); a.close()

@T('Некорректные файлы расписания отклоняются, данные не меняются')
def t_bad_files(p):
    a = App(p).semester(3)
    cases = {
        'broken.json': ('{"format": ', 'корректным JSON'),
        'wrong.json': (json.dumps({'format': 'x', 'version': 1}), 'Неизвестный формат'),
        'future.json': (json.dumps({'format': 'academic-planner-schedule', 'version': 9, 'events': []}), 'более новой'),
        'noobj.json': ('[1,2]', 'JSON-объект'),
    }
    a.go('#/settings')
    for name, (content, msg) in cases.items():
        a.pg.set_input_files('[data-onchange=imp-file]', files=[{'name': name, 'mimeType': 'application/json', 'buffer': content.encode()}])
        a.pg.wait_for_selector('.sheet'); ok(msg in a.pg.inner_text('.sheet'), f'{name}: {a.pg.inner_text(".sheet")[:120]}')
        a.pg.click('.sheet [data-close]'); a.pg.wait_for_selector('.sheet', state='detached')
    # событие с неверным днём недели и битой датой -> «нераспознано», остальное применяется
    doc = {'format': 'academic-planner-schedule', 'version': 1, 'group': '201', 'semester': 3, 'events': [
        {'date': '2026-09-03', 'day': 'Среда', 'start': '08:30', 'end': '09:50', 'subject': 'Тест', 'kind': 'Лекция'},
        {'date': '2026-02-31', 'start': '08:30', 'end': '09:50', 'subject': 'Тест'},
        {'date': '2026-09-03', 'start': '09:50', 'end': '08:30', 'subject': 'Тест'},
        {'date': '2026-09-04', 'day': 'Пятница', 'start': '08:30', 'end': '09:50', 'subject': 'Тест', 'kind': 'Лекция', 'confidence': 'verified'},
        {'date': '2026-09-05', 'day': 'Суббота', 'start': '08:30', 'end': '09:50', 'subject': 'Сомнительно', 'confidence': 'uncertain'}]}
    a.pg.set_input_files('[data-onchange=imp-file]', files=[{'name': 'mix.json', 'mimeType': 'application/json', 'buffer': json.dumps(doc).encode()}])
    a.pg.wait_for_selector('#imp .card'); txt = a.pg.inner_text('#imp')
    ok('Занятий с точными датами: 1' in txt and 'Нераспознано: 3' in txt and 'Требуют проверки: 1' in txt, txt[:500])
    a.pg.click('.sheet [type=submit]'); a.pg.wait_for_selector('.sheet', state='detached'); a.pg.wait_for_timeout(300)
    eq(len(a.st('events')), 1); eq(a.st('events')[0]['date'], '2026-09-04'); eq(a.st('events')[0]['kind'], 'Лекция'); a.close()

@T('Режим «заменить»: прежний импорт удаляется, ручные занятия остаются')
def t_replace(p):
    a = App(p).semester(3); a.import_bundled()
    sid = a.st('subjects')[0]['id']; sem = a.st('semesters')[0]['id']
    a.js("""async([sid,sem])=>{await window.__ap.S.put('events',{semesterId:sem,subjectId:sid,date:'2026-09-20',slot:1,start:'08:30',end:'09:50',kind:'Лекция',room:'',seriesId:null,origDate:'2026-09-20',status:'scheduled',moved:false,source:'manual'})}""", [sid, sem])
    before = len(a.st('events'))
    a.pick_schedule(); a.set_start('2026-09-01')
    a.pg.check('#imp [name=mode][value=replace]'); a.pg.wait_for_timeout(200)
    eq(a.pg.input_value('#imp [name=startDate]'), '2026-09-01', 'дата начала запомнена в семестре')
    a.pg.click('.sheet [type=submit]'); a.pg.wait_for_timeout(400); a.pg.locator('.sheet [type=submit]').last.click() if a.pg.locator('.sheet').count() > 1 else None
    a.pg.wait_for_function("document.querySelectorAll('.sheet').length===0"); a.pg.wait_for_timeout(300)
    man = [e for e in a.st('events') if e['source'] == 'manual']; eq(len(man), 1)
    eq(len(a.st('events')), before, 'после замены то же число занятий'); eq(len([e for e in a.st('events') if not e['seriesId'] and e['source']=='import']), 51); a.close()
