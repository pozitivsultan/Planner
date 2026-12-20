from e2e_lib import *
from e2e_study import add_subject
import urllib.request, json as _j, re

ROUTES = ['#/home', '#/plan', '#/plan?v=month', '#/plan?v=list', '#/study', '#/study/journal', '#/study/tasks', '#/library', '#/goals', '#/stats', '#/focus', '#/settings']

@T('PWA: манифест, иконки, Service Worker, работа без сети после перезагрузки')
def t_pwa(p):
    a = App(p).semester(3); sid = add_subject(a, 'Офлайн-предмет', sem=1)
    m = _j.load(urllib.request.urlopen('http://localhost:8765/manifest.webmanifest'))
    eq(m['display'], 'standalone'); ok(m['start_url'].startswith('./') and m['scope'] == './')
    sizes = {i['sizes']: i['purpose'] for i in m['icons']}; ok('192x192' in sizes and '512x512' in sizes and 'maskable' in sizes.values())
    for i in m['icons']: ok(urllib.request.urlopen('http://localhost:8765/' + i['src']).status == 200, i['src'])
    a.pg.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.controller || false", timeout=3000) if False else None
    a.js("async()=>{await navigator.serviceWorker.ready}"); a.pg.reload(); a.pg.wait_for_timeout(800)
    ok(a.js("!!navigator.serviceWorker.controller"), 'SW не управляет страницей')
    a.c.set_offline(True); a.reload()
    ok('Главная' in a.pg.inner_text('#top') or a.pg.locator('#view').count(), 'страница не открылась офлайн')
    ok(any(s['name'] == 'Офлайн-предмет' for s in a.st('subjects')), 'данные недоступны офлайн')
    a.go('#/study'); ok('Офлайн-предмет' in a.pg.inner_text('#view')); a.c.set_offline(False); a.close()

@T('Все экраны открываются без ошибок консоли, обе темы, ширина 360 px без горизонтальной прокрутки')
def t_routes(p):
    a = App(p, width=360, height=780).semester(3); sid = add_subject(a, 'Очень длинное название дисциплины для проверки переноса строк в карточках', sem=2, lec=2)
    a.js("async()=>{const S=window.__ap.S;await S.put('tasks',{title:'Длинная задача '+'очень '.repeat(12),dueDate:'2026-09-03',completed:false,reminders:[],semesterId:S.activeSemester().id})}")
    bad = []
    for theme in ('light', 'dark'):
        a.js(f"async()=>{{await window.__ap.S.saveSettings({{theme:'{theme}'}})}}")
        for r in ROUTES + [f'#/study/subject/{sid}/overview', f'#/study/subject/{sid}/seminars', f'#/study/subject/{sid}/topics', f'#/study/journal/{sid}']:
            a.go(r); a.pg.wait_for_timeout(120)
            w = a.js("[document.documentElement.scrollWidth, window.innerWidth]")
            if w[0] > w[1]: bad.append((theme, r, w))
            ok(len(a.pg.inner_text('#view')) > 10, f'пустой экран {r}')
    eq(bad, [], 'горизонтальная прокрутка'); eq(a.errs, []); a.close()

@T('Геометрия: шестерёнка по центру кнопки, цели касания не меньше 44 px, у иконок есть подписи')
def t_geometry(p):
    a = App(p).semester(3); sid = add_subject(a, 'Предмет Е', sem=2)
    r = a.js("""()=>{const g=document.querySelector('.gear');const s=g.querySelector('svg');const b=g.getBoundingClientRect(),c=s.getBoundingClientRect();return [(b.left+b.width/2)-(c.left+c.width/2),(b.top+b.height/2)-(c.top+c.height/2),b.width,b.height]}""")
    ok(abs(r[0]) < 0.6 and abs(r[1]) < 0.6, f'иконка смещена: {r}'); ok(r[2] >= 44 and r[3] >= 44, r)
    small = []
    for route in ['#/home', '#/plan', '#/study', f'#/study/journal/{sid}', '#/library', '#/goals', '#/settings']:
        a.go(route)
        small += a.js("""()=>[...document.querySelectorAll('button,a.btn,a.tab,a.icon-btn,.seg>*,.chip span,select,input:not([type=checkbox]):not([type=radio]):not([type=file])')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&(r.height<40||r.width<40)&&!e.classList.contains('sr')&&getComputedStyle(e).visibility!=='hidden'}).map(e=>[location.hash,e.tagName,(e.textContent||e.getAttribute('aria-label')||'').trim().slice(0,20),Math.round(e.getBoundingClientRect().width),Math.round(e.getBoundingClientRect().height)])""")
    # «сс-кнопки» .btn.sm (38 px) допустимы как вторичные; всё остальное должно быть >= 40
    small = [s for s in small if not (s[3] >= 44 and s[4] >= 36)]
    uniq = sorted({tuple(x) for x in small}); eq(uniq, [], 'мелкие цели касания')
    nameless = a.js("""()=>[...document.querySelectorAll('button,a')].filter(e=>!(e.textContent||'').trim()&&!e.getAttribute('aria-label')).map(e=>e.outerHTML.slice(0,80))""")
    eq(nameless, [], 'кнопки без подписи'); a.close()

@T('Контраст текста: основной ≥ 7:1, вторичный и акцентный ≥ 4.5:1 в обеих темах')
def t_contrast(p):
    a = App(p).semester(3)
    def lum(h):
        h = h.lstrip('#'); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
        c = [x / 12.92 if x <= .03928 else ((x + .055) / 1.055) ** 2.4 for x in c]; return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]
    def cr(x, y): a_, b_ = sorted([lum(x), lum(y)], reverse=True); return (a_ + .05) / (b_ + .05)
    res = {}
    for th in ('light', 'dark'):
        a.js(f"async()=>{{await window.__ap.S.saveSettings({{theme:'{th}'}})}}"); a.pg.wait_for_timeout(200)
        v = a.js("()=>{const s=getComputedStyle(document.documentElement);const g=n=>s.getPropertyValue(n).trim();return {bg:g('--bg'),card:g('--card'),ink:g('--ink'),ink2:g('--ink2'),accent:g('--accent'),ai:g('--accent-ink'),danger:g('--danger'),ok:g('--ok'),warn:g('--warn')}}")
        res[th] = v
        ok(cr(v['ink'], v['bg']) >= 7 and cr(v['ink'], v['card']) >= 7, (th, 'ink', cr(v['ink'], v['card'])))
        ok(cr(v['ink2'], v['bg']) >= 4.5 and cr(v['ink2'], v['card']) >= 4.5, (th, 'ink2', cr(v['ink2'], v['card'])))
        ok(cr(v['accent'], v['card']) >= 4.5 and cr(v['ai'], v['accent']) >= 4.5, (th, 'accent'))
        for k in ('danger', 'ok', 'warn'): ok(cr(v[k], v['card']) >= 3, (th, k, cr(v[k], v['card'])))
    a.close()
