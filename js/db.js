// Тонкая обёртка над IndexedDB. Все записи — объекты с полем id.
export const DB_NAME = 'academic-planner';
export const DB_VERSION = 1;
// Метаданные вложений (files) и сами бинарные данные (blobs) хранятся раздельно:
// список файлов можно держать в памяти, не загружая содержимое.
export const STORES = ['semesters', 'subjects', 'topics', 'lectures', 'seminars', 'assessments', 'events', 'series',
  'goals', 'tasks', 'materials', 'files', 'blobs', 'sessions', 'importLog', 'settings', 'meta'];

export function openDB(name = DB_NAME) {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('IndexedDB недоступна в этом браузере.'));
    const req = indexedDB.open(name, DB_VERSION);
    req.onupgradeneeded = (ev) => {
      const db = req.result;
      // Миграции структуры хранилищ: сюда добавляются шаги для будущих версий (ev.oldVersion < N).
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error || new Error('Не удалось открыть базу данных.'));
    req.onblocked = () => reject(new Error('База данных заблокирована другой вкладкой. Закройте другие вкладки планера.'));
  });
}
const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
export const getAll = (db, store) => wrap(db.transaction(store).objectStore(store).getAll());
export const getOne = (db, store, id) => wrap(db.transaction(store).objectStore(store).get(id));

export class StorageError extends Error {
  constructor(message, code) { super(message); this.name = 'StorageError'; this.code = code; }
}
const friendly = (err) => {
  const n = err?.name || '';
  if (n === 'QuotaExceededError' || /quota/i.test(err?.message || ''))
    return new StorageError('Не хватает места на устройстве или превышена квота браузера. Освободите память или удалите ненужные файлы и повторите. Данные не изменены.', 'quota');
  return new StorageError('Не удалось сохранить данные: ' + (err?.message || n || 'неизвестная ошибка'), 'write');
};

/** Атомарная транзакция. ops: [['put',store,rec] | ['del',store,id] | ['clear',store]] */
export function commitOps(db, ops, log=false) {
  return new Promise((resolve, reject) => {
    const names = [...new Set(ops.map((o) => o[1]))];
    if (!names.length) return resolve();
    const tracked=log?ops.filter(([k,s])=>k!=='clear'&&s!=='meta'&&s!=='settings'):[];
    if(tracked.length&&!names.includes('meta'))names.push('meta');
    let tx;
    try { tx = db.transaction(names, 'readwrite'); } catch (e) { return reject(friendly(e)); }
    let failed = null;
    const fail = (e) => { failed = failed || e; try { tx.abort(); } catch {} };
    try {
      // Read old rows and store their deletion history inside the same transaction.
      if(tracked.length){
        const reads=tracked.map(([k,s,o])=>tx.objectStore(s).get(k==='del'?o:o.id));
        const meta=tx.objectStore('meta'),history=meta.get('changes');
        history.onsuccess=()=>{
          try{
            const deleted=[],links=[];
            let main,store,isNew;
            tracked.forEach(([kind,s,o],i)=>{
              const old=reads[i].result;
              if(kind==='del'&&old)deleted.push([s,old]);
              if(kind==='put'&&old?.subjectId&&!o.subjectId)links.push([s,o.id,old.subjectId,o.updatedAt]);
              if(s==='blobs'||s==='files'||kind==='del'&&!old)return;
              if(!main||s==='subjects'||s==='materials'||s==='series'){
                main=kind==='del'?old:o;store=s;isNew=!old;
              }
            });
            if(!main&&!deleted.length)return;
            const label=main?.title||main?.name||'';
            const row={id:Date.now()+'-'+Math.random(),store,label,time:Date.now(),new:isNew,deleted,links};
            meta.put({id:'changes',value:[row,...(history.result?.value||[])].slice(0,50)});
          }catch(err){fail(err)}
        };
      }
      for (const [kind, store, arg] of ops) {
        const os = tx.objectStore(store);
        const r = kind === 'put' ? os.put(arg) : kind === 'del' ? os.delete(arg) : os.clear();
        r.onerror = () => fail(r.error);
      }
    } catch (e) { fail(e); }
    tx.oncomplete = () => {if(names.some(x=>x!=="meta"))window.dispatchEvent(new Event("planner-change"));resolve()};
    tx.onabort = () => reject(friendly(failed || tx.error));
    tx.onerror = () => { failed = failed || tx.error; };
  });
}
