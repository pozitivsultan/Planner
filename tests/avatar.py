"""Run with python tests/avatar.py /path/to/portrait.glb and CHROMIUM set."""
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from helpers import serve

serve(8883)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
    page = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto('http://localhost:8883/index.html')
    page.click('.sheet [type=submit]')
    page.wait_for_selector('.sheet', state='detached')
    page.click('.model3')
    page.set_input_files('[data-model=moon]', str(Path(sys.argv[1]).resolve()))
    page.wait_for_selector('.live canvas')
    page.click('.zoom3')
    page.wait_for_selector('.far')
    old = page.inner_text('.voice span')
    page.tap('canvas')
    assert old != page.inner_text('.voice span')
    old = page.inner_text('.voice span')
    page.mouse.move(150, 200)
    page.mouse.down()
    page.mouse.move(252, 200)
    page.mouse.up()
    assert old == page.inner_text('.voice span')
    page.evaluate('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    page.wait_for_selector('.live canvas')
    page.click('.swap')
    page.wait_for_selector('.still')
    page.click('.swap')
    page.wait_for_selector('.live canvas')
    page.click('.model3')
    page.click('[data-remove=moon]')
    page.locator('.sheet').last.locator('[type=submit]').click()
    page.wait_for_selector('.sheet',state='detached')
    page.wait_for_selector('.live canvas')
    assert not errors, errors
    browser.close()
    print('3D import, touch, drag, offline, switch and removal OK')
