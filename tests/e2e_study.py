from e2e_lib import *
import hashlib

def add_subject(a, name, sem=3, lec=0, teacher=''):
    a.go('#/study'); a.pg.click('[data-act=subject-new]'); a.pg.wait_for_selector('.sheet')
    a.pg.fill('[name=name]', name); a.pg.fill('[name=teacher]', teacher); a.pg.fill('[name=plannedSeminarCount]', str(sem)); a.pg.fill('[name=plannedLectureCount]', str(lec))
    a.sheet_submit(); a.pg.wait_for_timeout(200)
    return [s for s in a.st('subjects') if s['name'] == name][0]['id']
def seminar_edit(a, number, grade='', absent=False, date=''):
    sid = [s['id'] for s in a.st('seminars') if s['number'] == number][0]
    a.pg.click(f'[data-act=seminar][data-id="{sid}"]'); a.pg.wait_for_selector('.sheet')
    if date: a.pg.fill('.sheet [name=date]', date)
    if grade: a.pg.check(f'.sheet [name=grade][value="{grade}"]', force=True)
    if absent: a.pg.check('.sheet [name=absent]')
    a.sheet_submit(); a.pg.wait_for_timeout(200)

@T('Предметы добавляются только вручную; журнал: N слотов, оценки, пропуск, среднее')
def t_journal(p):
    a = App(p).semester(3); eq(len(a.st('subjects')), 0, 'приложение стартует без предметов')
    sid = add_subject(a, 'Тестовая дисциплина', sem=3, teacher='Иванов')
    eq(sorted(s['number'] for s in a.st('seminars')), [1, 2, 3])
    a.go(f'#/study/journal/{sid}')
    seminar_edit(a, 1, '5', date='2026-09-04'); seminar_edit(a, 2, '4', date='2026-09-11'); seminar_edit(a, 3, absent=True, date='2026-09-18')
    txt = a.pg.inner_text('#view'); ok('4,50' in txt, txt[:300])
    s = a.js("id=>window.__ap.S.journalStats(window.__ap.S.subjectById(id))", sid)
    eq((s['planned'], s['held'], s['remaining'], round(s['avg'], 2)), (3, 3, 0, 4.5), 'статистика журнала')
    # пропуск не подменяет оценку
    eq([x['grade'] for x in sorted(a.st('seminars'), key=lambda x: x['number'])], ['5', '4', ''])
    # уменьшить до 2: строка 3 заполнена (пропуск) -> не удаляется
    a.pg.click('[data-act=seminar-count]'); a.pg.fill('.sheet [name=n]', '2'); a.sheet_submit(); a.pg.wait_for_timeout(200)
    eq(len(a.st('seminars')), 3, 'заполненная строка не удалена')
    a.pg.click('[data-act=seminar-count]'); a.pg.fill('.sheet [name=n]', '5'); a.sheet_submit(); a.pg.wait_for_timeout(200)
    eq(len(a.st('seminars')), 5)
    a.pg.click('[data-act=seminar-count]'); a.pg.fill('.sheet [name=n]', '4'); a.sheet_submit(); a.pg.wait_for_timeout(200)
    eq(len(a.st('seminars')), 4, 'пустая последняя строка удалена')
    a.reload(); eq(len(a.st('seminars')), 4, 'после перезагрузки'); eq(a.errs, []); a.close()

@T('Запись журнала: тест/зачёт/экзамен, средний балл только по числовым оценкам')
def t_assess(p):
    a = App(p).semester(3); sid = add_subject(a, 'Предмет Б', sem=2)
    a.go(f'#/study/journal/{sid}'); seminar_edit(a, 1, '5'); seminar_edit(a, 2, '4')
    a.pg.click('[data-act=journal-add]'); a.pg.wait_for_selector('.sheet')
    a.pg.check('.sheet [name=type][value=test]', force=True); a.pg.fill('.sheet [name=title]', 'Тема 1-3'); a.pg.check('.sheet [name=result][value="3"]', force=True); a.sheet_submit(); a.pg.wait_for_timeout(200)
    a.pg.click('[data-act=journal-add]'); a.pg.wait_for_selector('.sheet')
    a.pg.check('.sheet [name=type][value=credit]', force=True); a.pg.check('.sheet [name=result][value="зачёт"]', force=True); a.sheet_submit(); a.pg.wait_for_timeout(200)
    eq(len(a.st('assessments')), 2)
    s = a.js("id=>window.__ap.S.journalStats(window.__ap.S.subjectById(id))", sid)
    eq((s['count'], round(s['avg'], 2)), (3, 4.0), 'зачёт без числа не входит в среднее')
    # тест без темы отклоняется
    a.pg.click('[data-act=journal-add]'); a.pg.wait_for_selector('.sheet'); a.pg.check('.sheet [name=type][value=control]', force=True); a.pg.click('.sheet [type=submit]')
    ok('тему' in a.pg.inner_text('.sheet .form-error'), 'нет проверки пустой темы'); a.close()

@T('Вложения: сохраняются в IndexedDB, открываются, удаляются вместе с записью')
def t_attach(p):
    a = App(p).semester(3); sid = add_subject(a, 'Предмет В', sem=0, lec=2)
    a.go(f'#/study/subject/{sid}/lectures'); a.pg.click('[data-act=lecture-add]'); a.pg.wait_for_selector('.sheet')
    a.pg.fill('.sheet [name=title]', 'Лекция 1')
    payload = bytes(range(256)) * 400
    a.pg.set_input_files('.sheet [data-attach-input]', files=[{'name': 'конспект.txt', 'mimeType': 'text/plain', 'buffer': payload}])
    a.sheet_submit(); a.pg.wait_for_timeout(300)
    f = a.st('files'); eq(len(f), 1); eq(f[0]['name'], 'конспект.txt'); eq(f[0]['size'], len(payload))
    a.reload()
    h = a.js("""async id=>{const b=await window.__ap.S.getBlob(id);const buf=new Uint8Array(await b.arrayBuffer());let s=0;for(const x of buf)s=(s*31+x)>>>0;return [buf.length,s,b.type]}""", f[0]['id'])
    exp = 0
    for x in payload: exp = (exp * 31 + x) & 0xFFFFFFFF
    eq((h[0], h[1], h[2]), (len(payload), exp, 'text/plain'), 'содержимое файла после перезагрузки')
    with a.pg.context.expect_page() as pop:
        a.go(f'#/study/subject/{sid}/lectures'); a.pg.click('[data-open]')
    pg2 = pop.value
    try: pg2.wait_for_url('blob:**', timeout=4000)
    except Exception: pass
    ok(pg2.url.startswith('blob:') or pg2.url == 'about:blank', 'файл не открылся: ' + pg2.url)
    a.pg.click('[data-act=lecture-edit]'); a.pg.wait_for_selector('.sheet'); a.pg.click('.sheet [data-del]'); a.pg.locator('.sheet [type=submit]').last.click(); a.pg.wait_for_timeout(400)
    eq(len(a.st('lectures')), 0); eq(len(a.st('files')), 0)
    eq(a.js("async()=>{const db=window.__ap.S.db;return await new Promise(r=>{const q=db.transaction('blobs').objectStore('blobs').count();q.onsuccess=()=>r(q.result)})}"), 0, 'blob удалён из хранилища'); a.close()

@T('Библиотека: файл и ссылка, поиск, переименование, удаление')
def t_library(p):
    a = App(p).semester(3); a.go('#/library')
    a.pg.click('[data-act=mat-file]'); a.pg.wait_for_selector('.sheet'); a.pg.set_input_files('.sheet [name=files]', files=[{'name': 'Анатомия.docx', 'mimeType': 'application/octet-stream', 'buffer': b'abc' * 100}]); a.sheet_submit(); a.pg.wait_for_timeout(300)
    a.pg.click('[data-act=mat-link]'); a.pg.wait_for_selector('.sheet'); a.pg.fill('.sheet [name=title]', 'Атлас'); a.pg.fill('.sheet [name=url]', 'javascript:alert(1)'); a.pg.click('.sheet [type=submit]')
    ok('http' in a.pg.inner_text('.sheet .form-error'), 'небезопасная ссылка принята'); a.pg.fill('.sheet [name=url]', 'https://example.org/atlas'); a.sheet_submit(); a.pg.wait_for_timeout(200)
    eq(len(a.st('materials')), 2)
    a.pg.fill('#lib-q', 'атл'); a.pg.wait_for_timeout(200); ok('Атлас' in a.pg.inner_text('#lib-list') and 'Анатомия' not in a.pg.inner_text('#lib-list'), 'поиск')
    a.pg.fill('#lib-q', ''); a.pg.wait_for_timeout(150)
    a.pg.locator('[data-act=mat-menu]').first.click(); a.pg.wait_for_selector('.sheet'); a.pg.fill('.sheet [name=title]', 'Новое имя'); a.pg.click('.sheet [data-a=save]'); a.pg.wait_for_timeout(250)
    ok('Новое имя' in [m['title'] for m in a.st('materials')])
    a.pg.locator('[data-act=mat-menu]').first.click(); a.pg.wait_for_selector('.sheet'); a.pg.click('.sheet [data-a=del]'); a.pg.locator('.sheet [type=submit]').last.click(); a.pg.wait_for_timeout(300)
    eq(len(a.st('materials')), 1); a.close()

@T('Задачи и цели: срок, выполнение, статистика по задачам')
def t_tasks(p):
    a = App(p).semester(3); a.go('#/study/tasks'); a.pg.click('[data-act=task-new]'); a.pg.wait_for_selector('.sheet')
    a.pg.fill('.sheet [name=title]', 'Сдать реферат'); a.pg.fill('.sheet [name=dueDate]', '2026-09-03'); a.sheet_submit(); a.pg.wait_for_timeout(200)
    a.go('#/home'); ok('Сдать реферат' in a.pg.inner_text('#view'), 'задача на сегодня не на главной')
    a.pg.click('[data-act=task-toggle]'); a.pg.wait_for_timeout(300)
    eq([t['completed'] for t in a.st('tasks')], [True])
    a.go('#/stats'); a.pg.click('[data-act=task-goal]'); a.pg.fill('.sheet [name=goal]', '10'); a.sheet_submit(); a.pg.wait_for_timeout(200)
    ok('1' in a.pg.inner_text('#view') and 'из 10' in a.pg.inner_text('#view'))
    a.go('#/goals'); a.pg.click('[data-act=goal-new]'); a.pg.fill('.sheet [name=title]', 'Выучить латынь'); a.sheet_submit(); a.pg.wait_for_timeout(200)
    eq(len(a.st('goals')), 1); ok('Выучить латынь' in a.pg.inner_text('#view')); a.close()

@T('Календарь: ручное занятие, перенос, отмена; цикл из 4 лекций с пропуском даты')
def t_calendar(p):
    a = App(p).semester(3); sid = add_subject(a, 'Предмет Г', sem=0, lec=4)
    a.go('#/plan'); a.pg.click('.btns [data-act=event-add]'); a.pg.wait_for_selector('.sheet')
    a.pg.fill('.sheet [name=date]', '2026-09-03'); a.pg.select_option('.sheet [name=slotSel]', '2'); a.sheet_submit(); a.pg.wait_for_timeout(300)
    e = a.st('events'); eq(len(e), 1); eq((e[0]['start'], e[0]['end'], e[0]['slot']), ('10:00', '11:20', 2))
    a.pg.click('[data-act=event]'); a.pg.click('.sheet [data-a=move]'); a.pg.fill('.sheet [name=date]', '2026-09-04'); a.pg.select_option('.sheet [name=slotSel]', '3'); a.sheet_submit(); a.pg.wait_for_timeout(300)
    e = a.st('events')[0]; eq((e['date'], e['start'], e['moved']), ('2026-09-04', '12:20', True))
    a.go('#/plan'); a.pg.click('[data-act=event]'); a.pg.click('.sheet [data-a=cancel]'); a.pg.locator('.sheet [type=submit]').last.click(); a.pg.wait_for_timeout(300)
    eq(a.st('events')[0]['status'], 'cancelled')
    # цикл: 4 лекции, каждую неделю по средам с 2026-09-02, пропуск 2026-09-16
    a.pg.click('[data-act=series-new]'); a.pg.wait_for_selector('.sheet')
    a.pg.fill('.sheet [name=firstDate]', '2026-09-02'); a.pg.dispatch_event('.sheet [name=firstDate]', 'change')
    a.pg.fill('.sheet [data-dl-input=exclude]', '2026-09-16'); a.pg.click('.sheet [data-dl-add=exclude]')
    eq(a.pg.input_value('.sheet [name=count]'), '4', 'число подставлено из настроек дисциплины')
    a.sheet_submit(); a.pg.wait_for_timeout(300)
    ds = sorted(x['date'] for x in a.st('events') if x['seriesId'])
    eq(ds, ['2026-09-02', '2026-09-09', '2026-09-23', '2026-09-30'], 'серия закончилась после 4 занятий, пропущенная дата не считается')
    for v in ('month', 'list'):
        a.go(f'#/plan?v={v}&d=2026-09-02'); ok(len(a.pg.inner_text('#view')) > 50)
    a.close()
