"""Mobile idle, reduced motion, goal completion and restoration."""
from helpers import serve
import os
from playwright.sync_api import sync_playwright

serve(8845)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
        args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    page=browser.new_page(viewport={'width':360,'height':780},is_mobile=True,has_touch=True)
    page.set_default_timeout(35000)
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console',lambda m: errors.append(m.text[:180]) if m.type=='error' else None)
    page.add_init_script("""window.framesDrawn=0;
        const proto=WebGL2RenderingContext.prototype, draw=proto.drawElements;
        proto.drawElements=function(...args){
          if (this.canvas.matches('.portrait canvas'))window.framesDrawn++;
          return draw.apply(this,args);
        }""")
    page.goto('http://localhost:8845/index.html')
    page.click('.sheet [type=submit]')
    page.wait_for_selector('.sheet',state='detached')
    page.evaluate("""async()=>{
      const S=window.__ap.S,day=(await import('./js/util.js')).todayISO();
      await S.put('goals',{title:'Чистая вода',category:'Гигиена',dueDate:day,completed:false});
      await S.put('tasks',{title:'Лекция',dueDate:day,completed:false,semesterId:S.activeSemester().id});
    }""")
    page.wait_for_selector('.live canvas')
    page.wait_for_function('framesDrawn>0')
    page.evaluate("window.startCount=framesDrawn;window.portraitCanvas=document.querySelector('.live canvas')")
    page.wait_for_function('framesDrawn>startCount',polling=150)
    page.emulate_media(reduced_motion='reduce')
    page.wait_for_timeout(1400)
    count=page.evaluate('framesDrawn')
    page.wait_for_timeout(500)
    assert page.evaluate('framesDrawn')==count
    page.tap('.zoom3')
    page.wait_for_function("""()=>{const c=document.querySelector('.far canvas');
        return c&&Math.abs(c.height/c.width-c.clientHeight/c.clientWidth)<.01}""")
    page.tap('[data-act=task-toggle]')
    page.wait_for_selector('[data-act=task-toggle]',state='detached')
    assert page.text_content('.orbit')=='1/1'
    page.tap('[data-act=goal-toggle]')
    page.wait_for_selector('[data-act=goal-toggle]',state='detached')
    assert page.evaluate("portraitCanvas===document.querySelector('.far canvas')")
    page.goto('http://localhost:8845/index.html#/goals')
    page.wait_for_selector('.goal-tabs')
    assert 'Чистая вода' not in page.inner_text('#view')
    page.click('a[href="#/goals/history"]')
    page.wait_for_selector('[data-act=goal-toggle]:checked')
    page.reload()
    page.tap('[data-act=goal-toggle]')
    page.wait_for_selector('[data-act=goal-toggle]',state='detached')
    page.click('.goal-tabs a[href="#/goals"]')
    page.wait_for_selector('[data-act=goal-toggle]:not(:checked)')
    assert 'Чистая вода' in page.inner_text('#view')
    assert not errors,errors
    browser.close()
    print('Idle, reduced motion, zoom, canvas reuse, goals and tasks OK')
