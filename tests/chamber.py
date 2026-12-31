"""Focus, offline sound mix, portrait aspect ratio and time controls after a re-render."""
from helpers import serve
from playwright.sync_api import sync_playwright
from pathlib import Path
import os

serve(8848)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    q=b.new_page(viewport=dict(width=390,height=844),has_touch=True,is_mobile=True)
    q.set_default_timeout(40000)
    errors=[]
    q.on('pageerror',lambda e: errors.append(str(e)))
    q.add_init_script("""window.clips=[];const AudioBase=Audio;
       window.Audio=function(url){let a=new AudioBase(url);clips.push(a);return a};""")
    q.goto('http://localhost:8848/index.html#/focus')
    q.click('.sheet [type=submit]')
    q.wait_for_selector('.chamber.live canvas')
    q.evaluate('navigator.serviceWorker.ready.then(()=>true)')
    q.context.set_offline(True)
    def tap(key): q.tap('[data-act="'+key+'"]')
    def fit():
        q.wait_for_function("""()=>{const c=document.querySelector('.live canvas');
           return c&&Math.abs(c.height/c.width-c.clientHeight/c.clientWidth)<.01}""")
    fit()
    tap('rain')
    q.wait_for_function("clips.some(a=>a.loop&&a.currentTime>0&&!a.paused)")
    tap('musicList')
    q.set_input_files('input[multiple]',str(Path(__file__).parent.parent/'assets/rain.mp3'))
    q.wait_for_selector('[data-song^=local]')
    q.tap('[data-song^=local]')
    q.wait_for_function("clips.filter(a=>!a.paused).length===2")
    tap('immerse')
    tap('zenToggle')
    q.wait_for_selector('.immersive .zen-toggle:has-text("Пауза")')
    fit()
    tap('zenToggle')
    q.wait_for_function('clips.every(a=>a.paused)')
    tap('zenToggle')
    q.wait_for_function("clips.filter(a=>!a.paused).length===2")
    tap('immerse')
    fit()
    q.tap('.voice')
    q.wait_for_function("clips.some(a=>a.loop&&a.volume<0.2)")
    q.wait_for_function("clips.some(a=>a.loop&&a.volume>0.3)")
    q.set_viewport_size(dict(width=820,height=1180))
    fit()
    q.wait_for_timeout(5000)
    tap('focus-finish')
    q.tap('.sheet [type=submit]')
    q.wait_for_selector('[data-act=focus-start]')
    assert q.evaluate("clips.filter(a=>a.loop||a.src.startsWith('blob:')).every(a=>a.paused)")
    assert len(q.evaluate('__ap.S.state.sessions'))==1
    assert not errors,errors
    print('Offline mix, voice ducking, immersive controls, aspect ratio and save OK')
    b.close()
