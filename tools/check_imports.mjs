// Проверка: каждый импортируемый символ действительно экспортируется модулем.
import fs from 'fs'; import path from 'path';
const root = path.resolve(process.argv[2] || '.', 'js');
const files = []; (function walk(d){ for (const f of fs.readdirSync(d,{withFileTypes:true})) f.isDirectory()?walk(path.join(d,f.name)):f.name.endsWith('.js')&&files.push(path.join(d,f.name)); })(root);
const exportsOf = (f) => { const s = fs.readFileSync(f,'utf8'); const out = new Set();
  for (const m of s.matchAll(/export\s+(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z0-9_$]+)/g)) out.add(m[1]);
  for (const m of s.matchAll(/export\s*\{([^}]+)\}/g)) m[1].split(',').forEach(x=>out.add(x.trim().split(/\s+as\s+/).pop()));
  return out; };
let bad = 0;
for (const f of files) {
  const s = fs.readFileSync(f,'utf8');
  for (const m of s.matchAll(/import\s+(?:\*\s+as\s+\w+|\{([^}]*)\}|\w+)?\s*(?:,\s*\{([^}]*)\})?\s*from\s+'(\.[^']+)'/g)) {
    const names = ((m[1]||'')+','+(m[2]||'')).split(',').map(x=>x.trim().split(/\s+as\s+/)[0]).filter(Boolean);
    const target = path.resolve(path.dirname(f), m[3]);
    if (!fs.existsSync(target)) { console.log('MISSING FILE', f, m[3]); bad++; continue; }
    const ex = exportsOf(target);
    for (const n of names) if (!ex.has(n)) { console.log(`${path.relative(root,f)}: '${n}' not exported by ${m[3]}`); bad++; }
  }
}
console.log(bad ? `проблем: ${bad}` : 'импорты согласованы');
process.exit(bad ? 1 : 0);
