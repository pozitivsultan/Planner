"""Дополнительные проверки версии 2. Запускать отдельно от run_tests.py."""
from e2e_lib import *
import e2e_lib
serve(8794)
e2e_lib.URL='http://localhost:8794/index.html'
with sync_playwright() as p:
    a=App(p).semester()
    q=a.pg
    q.click('.swap')
    q.wait_for_selector('html[data-form=earth]')
    a.reload()
    assert a.js('document.documentElement.dataset.form')=='earth'
    a.js("""async()=>{
      const S=__ap.S;
      await S.saveSubject({name:'Физика',examDate:'2026-09-06',plannedLectureCount:3});
      await S.put('tasks',{title:'Долг',dueDate:'2026-09-02',completed:false});
      await S.put('tasks',{title:'Без срока',reminders:[{kind:'custom',at:'2026-09-03T10:00'}]});
      await S.put('tasks',{title:'Отчёт',dueDate:'2026-09-04',reminders:[{kind:'1'}]});
    }""")
    q.wait_for_timeout(300)
    assert 'Долг' in q.inner_text('#view')
    assert a.js("async()=> (await (await import('./js/reminders.js')).checkReminders()).filter(x=>x.key.startsWith('task:')).length")==2
    a.js("""async()=>{const S=__ap.S;await S.put('tasks',{...S.state.tasks.find(t=>t.title==='Отчёт'),dueDate:'2026-09-06'})}""")
    a.c.clock.set_fixed_time('2026-09-05T10:30:00+02:00')
    a.js("document.dispatchEvent(new Event('visibilitychange'))")
    q.wait_for_timeout(500)
    assert '5 сентября' in q.inner_text('.date-hero')
    assert a.js("async()=> (await (await import('./js/reminders.js')).loadInbox()).filter(x=>x.title.includes('Отчёт')).length")==2
    a.go('#/library')
    q.fill('#lib-q','пример')
    a.js("document.dispatchEvent(new Event('visibilitychange'))")
    q.wait_for_timeout(250)
    assert a.js("document.activeElement.id")=='lib-q'
    a.go('#/plan')
    assert '6 сентября' in q.inner_text('#view')
    q.click('[data-act=series-new]')
    q.fill('[name=firstDate]','2026-09-07')
    q.select_option('[name=repeat]','top')
    a.sheet_submit()
    assert len(a.st('events'))==3
    q.click('[data-act=series-list]')
    q.click('[data-series]')
    q.fill('[name=room]','303')
    a.sheet_submit()
    assert len(a.st('events'))==3 and all(x['room']=='303' for x in a.st('events'))
    q.set_input_files('[data-onchange=ics-in]',files=[{'name':'one.ics','mimeType':'text/calendar','buffer':b'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Cells\r\nDTSTART:20260909T100000\r\nDTEND:20260909T110000\r\nEND:VEVENT\r\nEND:VCALENDAR'}])
    q.wait_for_selector('.sheet')
    a.sheet_submit()
    q.wait_for_timeout(300)
    assert len(a.st('events'))==4
    q.locator('summary').filter(has_text='Календарь ICS').click()
    with q.expect_download() as dl:q.click('[data-act=ics-out]')
    assert 'Cells' in dl.value.path().read_text()
    q.click('[data-act=makeup]')
    q.fill('[name=title]','SampleTask')
    a.sheet_submit()
    q.wait_for_timeout(300)
    assert any(t.get('makeup') for t in a.st('tasks'))
    assert a.js("""async()=>{const B=await import('./js/backup.js');const {blob}=await B.createBackup();const buf=new Uint8Array(await blob.arrayBuffer());
    const needle=new TextEncoder().encode('SampleTask');const pos=buf.findIndex((v,i)=>v===83&&needle.every((n,j)=>buf[i+j]===n)); if(pos<0)throw Error(); buf[pos]=84;return !(await B.inspectBackup(new Blob([buf]))).ok}""")
    a.go('#/stats')
    q.click('[data-act=forecast]')
    assert 'Пока нет' in q.inner_text('#forecast')
    assert q.locator('.heat button').count()==84
    print('PASS',a.errs)
    a.close()
