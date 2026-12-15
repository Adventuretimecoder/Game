"""Writes migrations pulled from Supabase (saved tool output) into supabase/migrations, skipping ones already saved."""
import json, sys, os, glob
raw = json.load(open(sys.argv[1]))['result']
arr = json.loads(raw[raw.index('['):raw.rindex(']') + 1])
for m in arr:
    if glob.glob(f"supabase/migrations/*_{m['name']}.sql"): continue
    n = len(glob.glob('supabase/migrations/*.sql')) + 1
    path = f"supabase/migrations/{n:04d}_{m['name']}.sql"
    open(path, 'w').write(f"-- {m['name']} (applied {m['version']})\n" + m['sql'] + ';\n')
    print('wrote', path)
