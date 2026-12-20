import sys, importlib, importlib.util
from e2e_lib import *
mods = [m for m in ['e2e_schedule', 'e2e_study', 'e2e_data', 'e2e_ui'] if importlib.util.find_spec(m)]
for m in mods: importlib.import_module(m)
only = sys.argv[1:] or None
res = run_all(only)
import json
json.dump([[r[0], r[1], r[2]] for r in res if r[1] is not None], open('/home/claude/test_results.json', 'w'), ensure_ascii=False, indent=1)
sys.exit(0 if all(r[1] for r in res if r[1] is not None) else 1)
