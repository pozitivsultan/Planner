#!/usr/bin/env python3
"""Генерирует sw.js: список файлов для офлайн-кэша и версия-хэш. Запускать после любых правок приложения."""
import os, json, hashlib, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
skip_dirs = {'tools', 'tests', 'docs', 'optional', 'node_modules', '.git'}
skip_files = {'main','sw.js','test_results.json', 'README.md', 'package.json'}
files = []
for dp, dn, fn in os.walk(root):
    dn[:] = [d for d in dn if d not in skip_dirs]
    for f in fn:
        p = pathlib.Path(dp) / f
        rel = p.relative_to(root).as_posix()
        if f in skip_files or f.endswith(('.md', '.txt', '.zip')) and not rel.startswith('fonts/'):
            continue
        if rel.startswith('fonts/') and f.endswith('.txt'):
            continue
        files.append(rel)
files.sort()
h = hashlib.sha256()
for rel in files:
    h.update(rel.encode()); h.update((root / rel).read_bytes())
version = h.hexdigest()[:12]
tpl = (root / 'tools' / 'sw.template.js').read_text(encoding='utf-8')
out = tpl.replace('__VERSION__', version).replace('__PRECACHE__', json.dumps(['./'] + files, ensure_ascii=False, indent=1))
(root / 'sw.js').write_text(out, encoding='utf-8')
print('sw.js: версия', version, 'файлов', len(files))
