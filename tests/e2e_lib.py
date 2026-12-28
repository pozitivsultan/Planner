import json, traceback, time, sys, os
from playwright.sync_api import sync_playwright
from helpers import *
RESULTS = []
def T(name):
    def deco(fn):
        fn._name = name; RESULTS.append([name, None, '', fn]); return fn
    return deco
def run_all(only=None):
    serve()
    with sync_playwright() as p:
        for r in RESULTS:
            if only and not any(o in r[0] for o in only): continue
            t0 = time.time()
            try:
                r[3](p); r[1] = True
            except Exception as e:
                r[1] = False; r[2] = f'{type(e).__name__}: {e}'.strip()[:600]
                if os.environ.get('TB'): traceback.print_exc()
            print(('PASS' if r[1] else 'FAIL'), f'{time.time()-t0:5.1f}s', r[0], ('\n      ' + r[2]) if not r[1] else '', flush=True)
    ok = sum(1 for r in RESULTS if r[1]); tot = sum(1 for r in RESULTS if r[1] is not None)
    print(f'\nИтого: {ok}/{tot} пройдено'); return RESULTS

class App:
    def __init__(self, p, now="2026-09-03T10:30:00+02:00", width=390, height=844, offline_ok=False):
        self.b, self.c = new_ctx(p)
        self.c.set_default_timeout(8000)
        if width != 390: self.c.close(); self.b.close(); self.b = p.chromium.launch(executable_path=os.getenv("CHROMIUM")); self.c = self.b.new_context(viewport={'width': width, 'height': height}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='ru-RU', timezone_id='Europe/Berlin')
        self.pg = self.c.new_page(); self.errs = []
        self.pg.on('console', lambda m: self.errs.append(m.text) if m.type == 'error' else None)
        self.pg.on('pageerror', lambda e: self.errs.append('PAGEERROR ' + str(e)))
        if now: self.c.clock.set_fixed_time(now)
    def open(self, hash='#/home'):
        self.pg.goto(URL + hash); self.pg.wait_for_function('window.__ap && window.__ap.S.state.settings'); self.pg.wait_for_timeout(250); return self
    def go(self, hash):
        self.pg.evaluate(f"location.hash='{hash}'"); self.pg.wait_for_timeout(350)
    def semester(self, number=3):
        self.open()
        self.pg.wait_for_selector('.sheet'); self.pg.fill('[name=number]', str(number)); self.pg.click('.sheet [type=submit]'); self.pg.wait_for_selector('.sheet', state='detached'); return self
    def import_bundled(self, start='2026-09-01', accept=()):
        self.pick_schedule(); self.set_start(start)
        for a in accept: self.pg.check(f'[data-rv="{a}"]'); self.pg.wait_for_timeout(150)
        self.pg.click('.sheet [type=submit]'); self.pg.wait_for_selector('.sheet', state='detached'); self.pg.wait_for_timeout(300)
    def pick_schedule(self):
        self.go('#/settings')
        self.pg.set_input_files('[data-onchange=imp-file]', files=[{'name': 'schedule_201.json', 'mimeType': 'application/json', 'buffer': open(ROOT + '/optional/schedule_201_sem3_2026-27.json', 'rb').read()}])
        self.pg.wait_for_selector('#imp .card')
    def set_start(self, start):
        if start and self.pg.locator('#imp [name=startDate]').count():
            self.pg.fill('#imp [name=startDate]', start); self.pg.wait_for_timeout(200)
    def js(self, expr, arg=None): return self.pg.evaluate(expr, arg) if arg is not None else self.pg.evaluate(expr)
    def st(self, store): return self.js(f"window.__ap.S.state.{store}")
    def reload(self): self.pg.reload(); self.pg.wait_for_function('window.__ap && window.__ap.S.state.settings'); self.pg.wait_for_timeout(250)
    def sheet_submit(self): self.pg.click('.sheet [type=submit]'); self.pg.wait_for_selector('.sheet', state='detached')
    def close(self): self.b.close()
def eq(a, b, msg=''):
    assert a == b, f'{msg}: ожидалось {b!r}, получено {a!r}'
def ok(c, msg='условие не выполнено'): assert c, msg
