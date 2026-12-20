// Минимальный ZIP (без сжатия для записи; чтение — stored и deflate). Потоковый CRC32, без загрузки файлов в память.
const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crcUpdate(crc, bytes) { for (let i = 0; i < bytes.length; i++) crc = TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8); return crc; }
export const crcOfBytes = (u8) => (crcUpdate(0xffffffff, u8) ^ 0xffffffff) >>> 0;
export async function crcOfBlob(blob) {
  let crc = 0xffffffff;
  const r = blob.stream().getReader();
  for (;;) { const { done, value } = await r.read(); if (done) break; crc = crcUpdate(crc, value); }
  return (crc ^ 0xffffffff) >>> 0;
}
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: false });
const LIMIT = 0xfffffffe;

function dosDateTime(d = new Date()) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return [time, date];
}

/** entries: [{name, data: string|Uint8Array|Blob}] → Blob */
export async function makeZip(entries, onProgress) {
  if (entries.length > 65000) throw new Error('Слишком много файлов для одного ZIP-архива.');
  const parts = [], central = [];
  let offset = 0;
  const [dt, dd] = dosDateTime();
  let i = 0;
  for (const e of entries) {
    const nameB = enc.encode(e.name);
    const data = typeof e.data === 'string' ? enc.encode(e.data) : e.data;
    const size = data.size ?? data.length;
    if (size > LIMIT || offset > LIMIT) throw new Error('Файл или архив больше 4 ГБ — формат ZIP64 не поддерживается.');
    const crc = data instanceof Blob ? await crcOfBlob(data) : crcOfBytes(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true);
    h.setUint16(26, nameB.length, true); h.setUint16(28, 0, true);
    parts.push(h.buffer, nameB, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true);
    c.setUint16(28, nameB.length, true); c.setUint32(42, offset, true);
    central.push(c.buffer, nameB);
    offset += 30 + nameB.length + size;
    onProgress?.(++i, entries.length);
  }
  const cdSize = central.reduce((s, p) => s + (p.byteLength ?? p.length), 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true); eocd.setUint16(8, entries.length, true); eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, cdSize, true); eocd.setUint32(16, offset, true);
  return new Blob([...parts, ...central, eocd.buffer], { type: 'application/zip' });
}

/** Чтение ZIP из Blob/File. */
export async function readZip(blob) {
  if (blob.size < 22) throw new Error('Файл слишком мал и не является ZIP-архивом.');
  const tailLen = Math.min(blob.size, 65557);
  const tail = new DataView(await blob.slice(blob.size - tailLen).arrayBuffer());
  let p = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { p = i; break; }
  if (p < 0) throw new Error('Не найден каталог ZIP: файл повреждён или это не ZIP-архив.');
  const total = tail.getUint16(p + 10, true), cdSize = tail.getUint32(p + 12, true), cdOff = tail.getUint32(p + 16, true);
  if (total === 0xffff || cdOff === 0xffffffff) throw new Error('ZIP64 не поддерживается.');
  if (cdOff + cdSize > blob.size) throw new Error('Каталог ZIP выходит за пределы файла: архив обрезан.');
  const cd = new DataView(await blob.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const entries = new Map();
  let q = 0;
  for (let i = 0; i < total; i++) {
    if (cd.getUint32(q, true) !== 0x02014b50) throw new Error('Повреждён каталог ZIP.');
    const flags = cd.getUint16(q + 8, true), method = cd.getUint16(q + 10, true), crc = cd.getUint32(q + 16, true);
    const csize = cd.getUint32(q + 20, true), size = cd.getUint32(q + 24, true);
    const nl = cd.getUint16(q + 28, true), el = cd.getUint16(q + 30, true), cl = cd.getUint16(q + 32, true), off = cd.getUint32(q + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, q + 46, nl));
    entries.set(name, { name, flags, method, crc, csize, size, off });
    q += 46 + nl + el + cl;
  }
  async function dataBlob(name) {
    const e = entries.get(name);
    if (!e) throw new Error(`В архиве нет файла «${name}».`);
    const lh = new DataView(await blob.slice(e.off, e.off + 30).arrayBuffer());
    if (lh.getUint32(0, true) !== 0x04034b50) throw new Error(`Повреждён заголовок «${name}».`);
    const start = e.off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
    const raw = blob.slice(start, start + e.csize);
    if (e.method === 0) return raw;
    if (e.method === 8) {
      if (typeof DecompressionStream === 'undefined') throw new Error('Браузер не умеет распаковывать сжатые ZIP-файлы.');
      return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    }
    throw new Error(`Метод сжатия ${e.method} не поддерживается.`);
  }
  return {
    entries, names: () => [...entries.keys()], has: (n) => entries.has(n), size: (n) => entries.get(n)?.size,
    blob: dataBlob,
    async text(name) { return dec.decode(await (await dataBlob(name)).arrayBuffer()); },
    /** true, если CRC32 содержимого совпадает с записанным. */
    async verify(name) { const e = entries.get(name); if (!e) return false; const b = await dataBlob(name); return b.size === e.size && (await crcOfBlob(b)) === e.crc; },
  };
}
