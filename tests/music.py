"""Run with python tests/music.py path/to/local-audio.mp3"""
from helpers import serve, URL
from playwright.sync_api import sync_playwright
import sys,os
serve()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
 q=b.new_page(viewport=dict(width=360,height=780),has_touch=True,is_mobile=True)
 q.set_default_timeout(20000)
 q.on('pageerror',lambda e: print(e,flush=True))
 q.on('console',lambda m: print(m.text[:140]) if m.type=='error' else None)
 q.goto(URL)
 q.click('.sheet [type=submit]')
 q.wait_for_selector('.live canvas')
 q.evaluate('navigator.serviceWorker.ready.then(()=>true)')
 q.tap('.model3');q.tap('[data-moon]');q.wait_for_selector('.still')
 q.tap('.model3');q.tap('[data-moon]');q.wait_for_selector('.live canvas')
 print('3D OK',flush=True)
 q.context.set_offline(True)
 q.goto(URL+'#/focus')
 def tap(key): q.tap('[data-act="'+key+'"]')
 tap('musicList')
 assert q.locator('[data-song]').count()==40
 q.tap('[data-filter="3"]')
 assert 0<q.locator('[data-song]').count()<40
 q.tap('[data-filter="0"]')
 q.fill('[type=search]','HELlblaDe')
 assert q.locator('[data-song]').count()==1
 def add(i):
  with q.expect_file_chooser() as picker:q.tap('[data-song="'+str(i)+'"]')
  picker.value.set_files(sys.argv[1])
  q.wait_for_selector('.sheet',state='detached')
  q.wait_for_function("document.querySelector('[data-music] small').textContent.includes('Играет')")
 add(1)
 tap('focus-start');q.wait_for_selector('[data-act=focus-pause]')
 tap('musicList');add(2)
 tap('musicNext')
 q.wait_for_function("document.querySelector('[data-music] strong').textContent==='discipline'")
 tap('focus-pause')
 q.wait_for_selector('[data-act=focus-resume]')
 assert 'Играет' not in q.inner_text('[data-music]')
 tap('focus-resume')
 q.wait_for_function("document.querySelector('[data-music] small').textContent.includes('Играет')")
 q.reload()
 tap('musicList');q.tap('[data-filter="1"]')
 assert q.locator('[data-song]').count()==2
 q.tap('[data-song="2"]')
 q.wait_for_function("document.querySelector('[data-music] small').textContent.includes('Играет')")
 tap('focus-finish');q.tap('.sheet [type=submit]')
 q.wait_for_selector('[data-act=focus-start]')
 assert 'Играет' not in q.inner_text('[data-music]')
 q.goto(URL+'#/home');q.wait_for_selector('.live canvas')
 print('Music and offline OK')
 b.close()
