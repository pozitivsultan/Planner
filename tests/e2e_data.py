from e2e_lib import *
from e2e_study import add_subject
import hashlib, zipfile, io, tempfile, os, struct

def seed(a):
    """Небольшой набор реальных данных + два файла разного типа."""
    sid = add_subject(a, 'Предмет Д', sem=2, lec=1)
    a.go(f'#/study/subject/{sid}/lectures'); a.pg.click('[data-act=lecture-add]'); a.pg.wait_for_selector('.sheet'); a.pg.fill('.sheet [name=title]', 'Лекция с файлом')
    a.pg.set_input_files('.sheet [data-attach-input]', files=[{'name': 'a.bin', 'mimeType': 'application/octet-stream', 'buffer': os.urandom(200000)}, {'name': 'б.txt', 'mimeType': 'text/plain', 'buffer': 'Привет, мир'.encode()}])
    a.sheet_submit(); a.pg.wait_for_timeout(300)
    a.js("async s=>{await window.__ap.S.put('tasks',{title:'Задача',subjectId:s,dueDate:'2026-09-10',completed:false,reminders:[{kind:'1'}],semesterId:window.__ap.S.activeSemester().id});await window.__ap.S.put('goals',{title:'Цель',category:'Учёба',dueDate:'',completed:false,reminders:[]})}", sid)
    a.js("async()=>{await window.__ap.S.saveSettings({theme:'dark'})}")
    return sid
def blob_hashes(a):
    return a.js("""async()=>{const S=window.__ap.S,o={};for(const f of S.state.files){const b=await S.getBlob(f.id);const d=await crypto.subtle.digest('SHA-256',await b.arrayBuffer());o[f.id]=[...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('')}return o}""")
def snapshot(a):
    return a.js("""()=>{const s=window.__ap.S.state;const o={};for(const k of Object.keys(s)){if(k==='settings')continue;o[k]=s[k].map(r=>({...r,updatedAt:0,createdAt:0})).sort((x,y)=>x.id<y.id?-1:1)}o.theme=s.settings.theme;return o}""")
def make_backup(a, path):
    a.go('#/settings')
    with a.pg.expect_download() as d: a.pg.click('[data-act=backup]')
    d.value.save_as(path); return path

@T('Резервная копия и восстановление: все данные и файлы совпадают побайтно')
def t_backup_roundtrip(p):
    a = App(p).semester(3); seed(a)
    before, hb = snapshot(a), blob_hashes(a); eq(len(hb), 2)
    path = tempfile.mktemp(suffix='.zip'); make_backup(a, path)
    z = zipfile.ZipFile(path); names = z.namelist(); ok('manifest.json' in names and 'data.json' in names and len([n for n in names if n.startswith('files/')]) == 2, names); ok(z.testzip() is None)
    a.go('#/settings'); a.pg.click('[data-act=wipe]'); a.pg.fill('.sheet [name=word]', 'удалить'); a.sheet_submit(); a.pg.wait_for_timeout(500)
    eq(len(a.st('subjects')), 0); eq(len(a.st('files')), 0)
    a.open('#/settings'); a.pg.wait_for_selector('.sheet', state='detached') if a.pg.locator('.sheet').count() else None
    if a.pg.locator('.sheet').count(): a.pg.click('.sheet [data-close]')
    a.go('#/settings'); a.pg.set_input_files('[data-onchange=restore-file]', path); a.pg.wait_for_selector('.sheet'); ok('проверена' in a.pg.inner_text('.sheet'))
    a.pg.uncheck('.sheet [name=snap]'); a.sheet_submit(); a.pg.wait_for_timeout(600)
    eq(snapshot(a), before, 'данные после восстановления'); eq(blob_hashes(a), hb, 'файлы после восстановления')
    a.reload(); eq(snapshot(a), before, 'и после перезагрузки'); eq(a.js("document.documentElement.dataset.theme"), 'dark', 'тема восстановлена'); a.close()

@T('Повреждённые и чужие архивы отклоняются, текущие данные не меняются')
def t_backup_corrupt(p):
    a = App(p).semester(3); seed(a); before = snapshot(a); path = tempfile.mktemp(suffix='.zip'); make_backup(a, path)
    raw = bytearray(open(path, 'rb').read())
    # 1) порча байта внутри содержимого файла
    z = zipfile.ZipFile(path); big = max(z.infolist(), key=lambda i: i.file_size); off = big.header_offset + 30 + len(big.filename.encode()) + 5000
    bad = bytearray(raw); bad[off] ^= 0xFF; open(path + '.bad', 'wb').write(bad)
    # 2) обрезанный архив, 3) мусор, 4) ZIP без manifest
    open(path + '.trunc', 'wb').write(raw[:len(raw) // 2]); open(path + '.junk', 'wb').write(b'hello world' * 100)
    buf = io.BytesIO(); zz = zipfile.ZipFile(buf, 'w'); zz.writestr('x.txt', 'x'); zz.close(); open(path + '.nomanifest', 'wb').write(buf.getvalue())
    a.go('#/settings')
    for ext, key in [('.bad', 'повреждён'), ('.trunc', 'ZIP'), ('.junk', 'ZIP'), ('.nomanifest', 'не резервная копия')]:
        a.pg.set_input_files('[data-onchange=restore-file]', path + ext); a.pg.wait_for_selector('.sheet'); t = a.pg.inner_text('.sheet')
        ok('нельзя восстановить' in t and key in t, f'{ext}: {t[:200]}'); ok(a.pg.locator('.sheet [type=submit]').count() == 0, 'кнопки замены быть не должно')
        a.pg.click('.sheet [data-close]'); a.pg.wait_for_selector('.sheet', state='detached')
    eq(snapshot(a), before); a.close()

@T('Сбой посреди восстановления откатывается целиком (старые данные целы)')
def t_restore_atomic(p):
    a = App(p).semester(3); seed(a); path = tempfile.mktemp(suffix='.zip'); make_backup(a, path)
    # добавим отличие, которое должно остаться после неудачного восстановления
    a.js("async()=>{await window.__ap.S.put('goals',{title:'Новая цель после копии',category:'Учёба',dueDate:'',completed:false,reminders:[]})}")
    before = snapshot(a); hb = blob_hashes(a)
    a.js("""()=>{const orig=IDBObjectStore.prototype.put;window.__orig=orig;IDBObjectStore.prototype.put=function(v){if(this.name==='blobs'&&window.__fail){const e=new DOMException('quota','QuotaExceededError');throw e}return orig.apply(this,arguments)};window.__fail=true}""")
    a.go('#/settings'); a.pg.set_input_files('[data-onchange=restore-file]', path); a.pg.wait_for_selector('.sheet'); a.pg.uncheck('.sheet [name=snap]'); a.pg.click('.sheet [type=submit]'); a.pg.wait_for_timeout(700)
    ok('места' in a.pg.inner_text('.sheet .form-error') or 'сохранить' in a.pg.inner_text('.sheet .form-error').lower(), a.pg.inner_text('.sheet .form-error'))
    a.js("()=>{window.__fail=false}"); a.pg.click('.sheet [data-close]')
    eq(snapshot(a), before, 'память'); a.reload(); eq(snapshot(a), before, 'после перезагрузки'); eq(blob_hashes(a), hb, 'файлы'); a.close()

@T('Нехватка места при добавлении файла: понятная ошибка, данные не меняются')
def t_quota(p):
    a = App(p).semester(3); a.go('#/library')
    a.js("""()=>{const orig=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(v){if(this.name==='blobs'){throw new DOMException('full','QuotaExceededError')}return orig.apply(this,arguments)}}""")
    a.pg.click('[data-act=mat-file]'); a.pg.wait_for_selector('.sheet'); a.pg.set_input_files('.sheet [name=files]', files=[{'name': 'big.bin', 'mimeType': 'application/octet-stream', 'buffer': b'x' * 1000}]); a.pg.click('.sheet [type=submit]'); a.pg.wait_for_timeout(500)
    ok('места' in a.pg.inner_text('.sheet .form-error'), a.pg.inner_text('.sheet .form-error')); eq(len(a.st('materials')), 0); eq(len(a.st('files')), 0); a.close()

@T('Миграция: данные старого формата (без schema) дополняются, ничего не теряется')
def t_migration(p):
    a = App(p).semester(3); sid = add_subject(a, 'Старый предмет', sem=0)
    a.js("""async sid=>{const S=window.__ap.S;await new Promise((res,rej)=>{const tx=S.db.transaction(['lectures','meta','subjects'],'readwrite');tx.objectStore('lectures').put({id:'old1',subjectId:sid,title:'Старая лекция',date:''});tx.objectStore('meta').delete('schema');const r=tx.objectStore('subjects').get(sid);r.onsuccess=()=>{const s=r.result;delete s.plannedSeminarCount;delete s.teacher;tx.objectStore('subjects').put(s)};tx.oncomplete=res;tx.onerror=()=>rej(tx.error)})}""", sid)
    a.reload()
    l = [x for x in a.st('lectures') if x['id'] == 'old1'][0]; eq(l['title'], 'Старая лекция'); eq(l['fileIds'], [])
    s = [x for x in a.st('subjects') if x['id'] == sid][0]; eq((s['plannedSeminarCount'], s['teacher']), (0, ''))
    eq(a.js("async()=>{const db=window.__ap.S.db;return await new Promise(r=>{const q=db.transaction('meta').objectStore('meta').get('schema');q.onsuccess=()=>r(q.result.value)})}"), 1); a.close()

@T('Тема Light/Dark сохраняется после перезагрузки и меняет цвета')
def t_theme(p):
    a = App(p).semester(3); a.go('#/settings')
    a.pg.click('[data-act=theme][data-v=light]'); a.pg.wait_for_timeout(300)
    c1 = a.js("getComputedStyle(document.body).backgroundColor"); a.pg.click('[data-act=theme][data-v=dark]'); a.pg.wait_for_timeout(300)
    c2 = a.js("getComputedStyle(document.body).backgroundColor"); ok(c1 != c2, 'цвет фона не изменился'); eq(a.js("document.documentElement.dataset.theme"), 'dark')
    a.reload(); eq(a.js("document.documentElement.dataset.theme"), 'dark'); eq(a.js("getComputedStyle(document.body).backgroundColor"), c2)
    a.pg.click('[data-act=theme][data-v=light]'); a.pg.wait_for_timeout(300); a.reload(); eq(a.js("document.documentElement.dataset.theme"), 'light'); a.close()

@T('Напоминание о задаче срабатывает в нужное время и попадает во «Входящие»')
def t_reminder(p):
    a = App(p, now='2026-09-03T10:30:00+02:00').semester(3)
    a.js("async()=>{const S=window.__ap.S;await S.put('tasks',{title:'Сдать отчёт',dueDate:'2026-09-04',completed:false,reminders:[{kind:'1'}],semesterId:S.activeSemester().id})}")
    # напоминание «за 1 день» = 3 сентября 09:00; сейчас 10:30 → сработало
    a.reload(); a.pg.wait_for_timeout(500)
    inbox = a.js("async()=>{const m=await import('/js/reminders.js');return await m.loadInbox()}"); ok(any('Сдать отчёт' in i['title'] for i in inbox), inbox)
    n = len(inbox); a.reload(); a.pg.wait_for_timeout(400)
    eq(len(a.js("async()=>{const m=await import('/js/reminders.js');return await m.loadInbox()}")), n, 'повторно не сработало'); a.close()

@T('Таймер фокуса: логика Помодоро и секундомера (фазы, границы, сохранение)')
def t_focus_logic(p):
    a = App(p).semester(3); a.open('#/focus')
    r = a.js("""async()=>{const m=await import('/js/views/focus.js');
      const mk=(mode)=>({mode,phase:'work',phaseSec:0,workSec:0,breakSec:0,cycles:1,running:true,lastTick:0,cfg:{work:25,brk:5,countdown:45}});
      const a=mk('pomodoro');m.tickState(a,(25*60+5*60+10*60)*1000);  // 25 работа + 5 отдых + 10 работа
      const s=mk('stopwatch');m.tickState(s,3600*1000);
      const c=mk('countdown');const fin=m.tickState(c,50*60*1000);
      const p=mk('pomodoro');p.running=false;m.tickState(p,999999);
      return {pom:[a.workSec,a.breakSec,a.phase,a.cycles],sw:s.workSec,cd:[c.workSec,fin,c.running],paused:p.workSec}}""")
    eq(r['pom'], [2100, 300, 'work', 2], 'помодоро'); eq(r['sw'], 3600); eq(r['cd'], [2700, True, False], 'отсчёт не начисляет больше цели'); eq(r['paused'], 0, 'на паузе время не идёт'); a.close()

@T('Таймер фокуса в интерфейсе: старт, пережил перезагрузку, сохранение сессии')
def t_focus_ui(p):
    a = App(p, now=None).semester(3); a.go('#/focus'); a.pg.click('[data-act=focus-mode][data-mode=stopwatch]'); a.pg.click('[data-act=focus-start]'); a.pg.wait_for_selector('#clock')
    a.pg.wait_for_timeout(3200); a.reload(); a.pg.wait_for_selector('#clock'); a.pg.wait_for_timeout(3500)
    t = a.pg.inner_text('#clock'); ok(t >= '00:06', f'секундомер после перезагрузки: {t}')
    a.pg.click('[data-act=focus-finish]'); a.pg.locator('.sheet [type=submit]').last.click(); a.pg.wait_for_timeout(600)
    s = a.st('sessions'); eq(len(s), 1); ok(6 <= s[0]['workSeconds'] <= 12, s[0]); eq(s[0]['mode'], 'stopwatch'); a.close()
