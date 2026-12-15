"""Writes migrations pulled from Supabase (saved tool output) into supabase/migrations."""
import json, re, sys, os
raw = json.load(open(sys.argv[1]))['result']
arr = json.loads(raw[raw.index('['):raw.rindex(']') + 1])
for i, m in enumerate(arr, 1):
    path = f"supabase/migrations/{i:04d}_{m['name']}.sql"
    if os.path.exists(path) or (i == 1 and os.path.exists('supabase/migrations/0001_core.sql')): continue
    open(path, 'w').write(f"-- {m['name']} (applied {m['version']})\n" + m['sql'] + ';\n')
    print('wrote', path)
