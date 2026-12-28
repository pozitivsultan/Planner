"""Run with python tests/terra.py PATH_TO_ZIP. No external requests."""
from pathlib import Path
import os
import sys
from playwright.sync_api import sync_playwright
from helpers import serve

serve(8889)
archive = Path(sys.argv[1]).resolve()
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
    for direct in (True, False):
        page = browser.new_page(viewport={'width': 360, 'height': 780}, has_touch=True, is_mobile=True)
        page.set_default_timeout(25000)
        page.route('https://i0.hdslb.com/**', lambda route: route.fulfill(
            path=archive, headers={'access-control-allow-origin': '*'}
        ) if direct else route.abort())
        page.goto('http://localhost:8889/index.html')
        page.click('.sheet [type=submit]')
        page.wait_for_selector('.sheet', state='detached')
        page.click('.model3')
        page.click('[data-terra]')
        if not direct:
            page.get_by_text('Прямая загрузка недоступна.', exact=False).wait_for()
            with page.expect_file_chooser() as picker:
                page.click('[data-pick=earth]')
            picker.value.set_files(archive)
        page.wait_for_selector('[data-form=earth] .live canvas')
        old = page.inner_text('.voice span')
        page.tap('canvas')
        assert page.inner_text('.voice span') != old
        page.evaluate('navigator.serviceWorker.ready.then(()=>true)')
        page.context.set_offline(True)
        page.reload()
        page.wait_for_selector('[data-form=earth] .live canvas')
        print('Passed', 'direct (mock source)' if direct else 'file chooser fallback', flush=True)
        page.close()
    browser.close()
