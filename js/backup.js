// Полная резервная копия (ZIP: manifest.json + data.json + files/<id>) и восстановление.
import { db, state, MEM_STORES, SCHEMA_VERSION, migrateData, reload, DEFAULT_SETTINGS, saveSettings } from './store.js';
import { getAll, commitOps, STORES, StorageError } from './db.js';
import { makeZip, readZip } from './zip.js';
import { nowISO, todayISO, APP_VERSION } from './util.js';

export const BACKUP_FORMAT = 'academic-planner-backup';
export const BACKUP_VERSION = 1;
const DATA_STORES = MEM_STORES.filter((s) => s !== 'files'); // files хранится отдельно

export async function collectData() {
  const data = {};
  for (const s of MEM_STORES) data[s] = await getAll(db, s);
  data.settings = await getAll(db, 'settings');
  return data;
}

export async function createBackup(onProgress) {
  const data = await collectData();
  const filesMeta = data.files;
  const counts = {};
  for (const [k, v] of Object.entries(data)) counts[k] = v.length;
  const entries = [];
  const blobIds = [];
  const filesManifest = [];
  for (const f of filesMeta) {
    const rec = await new Promise((res, rej) => { const r = db.transaction('blobs').objectStore('blobs').get(f.id); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    if (!rec?.blob) throw new Error(`Не найдено содержимое файла «${f.name}». Копия не создана, чтобы не потерять данные.`);
    filesManifest.push({ id: f.id, name: f.name, type: f.type, size: rec.blob.size, path: `files/${f.id}` });
    entries.push({ name: `files/${f.id}`, data: rec.blob });
    blobIds.push(f.id);
  }
  const manifest = { format: BACKUP_FORMAT, formatVersion: BACKUP_VERSION, schemaVersion: SCHEMA_VERSION, appVersion: APP_VERSION, createdAt: nowISO(), counts, files: filesManifest };
  const blob = await makeZip([{ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) }, { name: 'data.json', data: JSON.stringify(data) }, ...entries], onProgress);
  return { blob, manifest, filename: `academic-planner-backup-${todayISO()}.zip` };
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function exportBackup() {
  const r = await createBackup();
  downloadBlob(r.blob, r.filename);
  await saveSettings({ lastBackupAt: nowISO() });
  return r;
}

/** Проверка архива БЕЗ изменения данных. Возвращает описание состава и список проблем. */
export async function inspectBackup(file) {
  const problems = [];
  let zip;
  try { zip = await readZip(file); } catch (e) { return { ok: false, problems: [e.message] }; }
  if (!zip.has('manifest.json') || !zip.has('data.json')) return { ok: false, problems: ['В архиве нет manifest.json или data.json — это не резервная копия Academic Planner.'] };
  let manifest, data;
  for (const name of ["data.json","manifest.json"]) if (!await zip.verify(name)) return {ok:false,problems:["Повреждён файл "+name]};
  try { manifest = JSON.parse(await zip.text('manifest.json')); data = JSON.parse(await zip.text('data.json')); } catch (e) { return { ok: false, problems: ['Служебные файлы копии повреждены: ' + e.message] }; }
  if (manifest.format !== BACKUP_FORMAT) return { ok: false, problems: ['Неизвестный формат резервной копии.'] };
  if (manifest.formatVersion > BACKUP_VERSION || manifest.schemaVersion > SCHEMA_VERSION) return { ok: false, problems: ['Копия создана более новой версией приложения. Обновите приложение и повторите.'] };
  for (const [k, n] of Object.entries(manifest.counts || {})) if ((data[k] || []).length !== n) problems.push(`Число записей «${k}» не совпадает с манифестом (${(data[k] || []).length} вместо ${n}).`);
  const ids = new Set((data.files || []).map((f) => f.id));
  for (const f of manifest.files || []) {
    if (!zip.has(f.path)) { problems.push(`В архиве нет файла «${f.name}».`); continue; }
    if (!(await zip.verify(f.path))) problems.push(`Файл «${f.name}» повреждён (контрольная сумма не совпала).`);
    ids.delete(f.id);
  }
  for (const id of ids) problems.push('Есть запись о файле без содержимого (id ' + id.slice(0, 8) + ').');
  const summary = {
    createdAt: manifest.createdAt, appVersion: manifest.appVersion, files: (manifest.files || []).length,
    bytes: (manifest.files || []).reduce((s, f) => s + (f.size || 0), 0),
    counts: Object.fromEntries(Object.entries(manifest.counts || {}).filter(([k, v]) => v && !['settings', 'files'].includes(k))),
  };
  return { ok: problems.length === 0, problems, manifest, data, zip, summary };
}

/** Полная замена данных. Одна транзакция: при любой ошибке старые данные остаются нетронутыми. */
export async function restoreBackup(info) {
  if (!info.ok) throw new Error('Копия не прошла проверку.');
  const data = structuredClone(info.data);
  migrateData(data, info.manifest.schemaVersion ?? 0);
  const ops = [['del','meta','changes']];
  for (const s of STORES) if (s !== 'meta') ops.push(['clear', s]);
  for (const s of MEM_STORES) for (const r of data[s] || []) ops.push(['put', s, r]);
  for (const r of data.settings || []) ops.push(['put', 'settings', r]);
  if (!(data.settings || []).length) ops.push(['put', 'settings', DEFAULT_SETTINGS()]);
  for (const f of info.manifest.files || []) ops.push(['put', 'blobs', { id: f.id, blob: await info.zip.blob(f.path) }]);
  ops.push(['put', 'meta', { id: 'schema', value: SCHEMA_VERSION }]);
  await commitOps(db, ops);
  await reload();
}

export function daysSinceBackup() {
  const ref = state.settings.lastBackupAt || state.settings.firstRunAt;
  return ref ? Math.floor((Date.now() - new Date(ref).getTime()) / 86400000) : 0;
}
