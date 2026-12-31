"""Exercise a private local server with independent desktop and mobile databases."""
import os,secrets,subprocess,tempfile,time
from pathlib import Path
from helpers import serve
from playwright.sync_api import sync_playwright

origin='http://localhost:8857'
server='http://localhost:8858/sync'
serve(8857)
with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
    password=secrets.token_urlsafe(24)
    env=dict(os.environ,PORT='8858',PLANNER_DIR=folder,PLANNER_ORIGIN=origin,PLANNER_PASSWORD=password)
    proc=subprocess.Popen(['node',str(Path(__file__).parent.parent/'tools/cloud.mjs')],env=env)
    try:
        b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
        def device(width,title):
            q=b.new_page(viewport=dict(width=width,height=920))
            q.set_default_timeout(12000)
            q.on('pageerror',lambda e: print(e))
            q.goto(origin+'/index.html#/settings')
            q.click('.sheet [type=submit]')
            q.evaluate("async title=>{let S=__ap.S;await S.put('tasks',{title,semesterId:S.activeSemester().id,reminders:[]})}",title)
            q.click('[data-act=connect]')
            q.fill('[name=url]',server)
            q.fill('[name=password]',password)
            q.click('.sheet [type=submit]')
            q.wait_for_selector('[data-act=sync]')
            return q
        a=device(1280,'First')
        a.wait_for_function("document.querySelector('#cloud-status').textContent.includes('Сверено')")
        c=device(390,'Second')
        c.wait_for_function("document.querySelector('#cloud-status').textContent.includes('Конфликт')")
        c.click('[data-act=pull]')
        c.click('.sheet [type=submit]')
        c.wait_for_function("__ap.S.state.tasks[0].title==='First'")
        assert c.evaluate("async()=> (await __ap.S.getMeta('checkpoints')).length>0")
        c.evaluate("async()=>{let S=__ap.S;await S.put('tasks',{...S.state.tasks[0],title:'Merged'})}")
        c.click('[data-act=sync]')
        c.wait_for_function("document.querySelector('#cloud-status').textContent.includes('Сверено')")
        a.click('[data-act=sync]')
        a.wait_for_function("__ap.S.state.tasks[0].title==='Merged'")
        print('Two-way sync, conflict and local rollback copy OK')
        b.close()
    finally:
        proc.terminate();proc.wait()
