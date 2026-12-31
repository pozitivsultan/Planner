"""Planner Moon regression checks with temporary browser data."""
from helpers import serve
from playwright.sync_api import sync_playwright
import os

serve(8845)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    q = browser.new_page(viewport=dict(width=360,height=800),has_touch=True,is_mobile=True)
    q.set_default_timeout(12000)
    errors=[]
    q.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None)
    q.on('pageerror',lambda e:errors.append(str(e)))
    q.goto('http://localhost:8845/index.html#/study')
    def submit():
        q.locator('.sheet [type=submit]').last.click()
        q.wait_for_selector('.sheet',state='detached')
    def tap(key):q.click('[data-act="'+key+'"]')
    def go(page):
        q.evaluate('page=>location.hash="#/"+page',page)
        q.wait_for_function('page=>document.documentElement.dataset.page===page',arg=page.split('/')[0])
        q.wait_for_timeout(250)
        assert q.evaluate('document.documentElement.scrollWidth<=innerWidth'),page
    def close():q.locator('.sheet [data-close]').last.click()
    def state(key):return q.evaluate('k=>window.__ap.S.state[k]',key)
    submit()
    q.evaluate("async()=>{localStorage.setItem('planner-moon-portrait','1');await __ap.S.saveSubject({name:'Биохимия',examDate:'2030-01-11'})}")
    q.click('.moon-link')
    tap('makeup')
    q.fill('[name=title]','Первая диагностика')
    q.select_option('[name=subjectId]',index=1)
    q.select_option('[name=debtType]','diagnostic')
    submit()
    q.wait_for_selector('[data-act=task-toggle]')
    assert state('tasks')[0]['debtType']=='diagnostic'
    tap('task-toggle')
    q.wait_for_selector('[data-act=task-toggle]',state='detached')
    go('campus/lab')
    q.locator('[data-act=record]').first.click()
    q.fill('[name=title]','Практическая работа')
    q.select_option('[name=subjectId]',index=1)
    q.set_input_files('[name=attachment]',dict(name='test.txt',mimeType='text/plain',buffer=b'valid'))
    q.check('[name=done]')
    submit()
    go('campus/progress')
    tap('criteria')
    q.fill('[name=labs]','1');q.check('[name=zero]');submit()
    q.wait_for_selector('text=Все условия выполнены')
    go('campus/research')
    tap('record')
    q.select_option('[name=category]','paper')
    q.fill('[name=title]','Research');q.check('[name=done]');submit()
    print('Campus OK')
    go('settings');tap('layout')
    q.fill('[name=nickname]','Алексей');q.uncheck('[name=sched]')
    q.click('[data-widget=focus] [data-dir="-1"]')
    submit()
    assert state('settings')['widgets'][1]=='focus'
    go('home')
    assert 'Алексей' in q.inner_text('.voice') and 'Расписание на сегодня' not in q.inner_text('#view')
    print('Widgets OK')
    go('stats')
    assert q.locator('.yearmap button').count()==365
    assert q.locator('.hours button').count()==24
    q.locator('.yearmap button').last.click()
    q.evaluate("async()=>{let S=__ap.S;await S.put('sessions',{startedAt:new Date().toISOString(),workSeconds:36000,semesterId:S.activeSemester().id})}")
    q.wait_for_function("__ap.S.state.settings.earned?.includes('ten') && __ap.S.state.settings.earned.includes('paper')")
    q.wait_for_function("async()=> (await __ap.S.getMeta('checkpoints'))?.length>0")
    print('Awards, stats and autobackup OK')
    go('settings');tap('copies');q.click('[data-now]')
    q.wait_for_selector('[data-restore]');close()
    q.evaluate("async()=>{let S=__ap.S;await S.deleteSubject(S.state.subjects[0].id)}")
    tap('changes');q.locator('[data-revive]').first.click()
    q.wait_for_selector('.sheet',state='detached')
    assert state('subjects')[0]['name']=='Биохимия'
    assert state('tasks')[0]['subjectId']==state('subjects')[0]['id']
    assert q.evaluate("async()=>await (await __ap.S.getBlob(__ap.S.state.files[0].id)).text()")=='valid'
    q.evaluate("async()=>{let S=__ap.S;await S.del('tasks',S.state.tasks[0].id)}")
    tap('copies');q.locator('[data-restore]').first.click();submit()
    q.wait_for_selector('.dashboard')
    assert state('tasks')[0]['title']=='Первая диагностика'
    print('Restore with attachments OK')
    go('focus')
    tap('atmosphere')
    q.select_option('[name=weather]','snow')
    q.select_option('[name=background]','aurora')
    close()
    q.wait_for_selector('.chamber[data-weather=snow][data-place=aurora]')
    tap('musicList')
    q.set_input_files('input[multiple]',[dict(name=n+'.mp3',mimeType='audio/mpeg',buffer=b'test') for n in ('A','B')])
    q.wait_for_function("document.querySelectorAll('[data-song]').length===2")
    close()
    q.reload();tap('musicList');q.click('[data-filter="1"]')
    assert q.locator('[data-song]').count()==2
    print('Bulk music and scene prefs OK')
    assert not errors,errors[:3]
    browser.close()
