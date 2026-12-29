"""Mobile speech, captions, mute persistence and offline playback."""
from helpers import serve, new_ctx, URL
from playwright.sync_api import sync_playwright
serve()
with sync_playwright() as p:
    browser,ctx=new_ctx(p)
    page=ctx.new_page()
    page.set_default_timeout(10000)
    page.on('pageerror',lambda e: print(e))
    page.add_init_script("""window.played=[];
      document.addEventListener('playing',e=>played.push(e.target.src),true);
      const A=Audio;window.Audio=function(url){
        const a=new A(url);a.onplaying=()=>played.push(a.src);
        a.onerror=()=>console.error(a.error.message);window.clip=a;return a;
      }""")
    page.on('console',lambda msg:print(msg.text[:180]) if msg.type=='error' else None)
    page.goto(URL)
    page.click('.sheet [type=submit]')
    page.wait_for_selector('.sheet',state='detached')
    page.evaluate('navigator.serviceWorker.ready.then(()=>true)')
    for w in [320,390,430]:
        page.set_viewport_size(dict(width=w,height=760))
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        before=page.inner_text('.voice')
        page.tap('.voice')
        page.wait_for_function('window.clip && !clip.paused && clip.currentTime>0')
        assert page.inner_text('.voice')!=before
        page.tap('.sound')
        assert page.evaluate('clip.paused')
        page.tap('.sound')
    page.tap('.sound')
    ctx.set_offline(True)
    page.reload()
    page.wait_for_selector('.sound[aria-pressed=false]')
    page.tap('.voice')
    assert page.evaluate('played.length===0')
    page.tap('.sound')
    page.wait_for_function('played.length>0')
    page.tap('.swap')
    page.wait_for_selector('[data-form=earth]')
    page.tap('.still')
    page.wait_for_function('played.length>=2')
    print('Voice OK', page.evaluate('played'))
    browser.close()
