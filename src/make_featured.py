import json
d=json.load(open('userdata/backup.json'))
import os
# auto-notes filled in by genfeat.py (names / evals / traps the files didn't have yet)
FA=json.load(open('userdata/featauto.json')) if os.path.exists('userdata/featauto.json') else {}
out=[]
for f in d['files']:
    N=f['tree']['nodes']; order=[]; idx={}
    def walk(i):
        idx[i]=len(order); order.append(i)
        for c in N[i]['children']: walk(c)
    walk('root')
    nodes=[]
    for i in order[1:]:
        n=N[i]; rec=[idx[n['parent']], n['uci']]
        extra={}
        if n.get('note'): extra['n']=n['note']
        a={k:v for k,v in (n.get('auto') or {}).items() if k in ('name','inherited','eval','trap','why','line') and not (k=='why' and v=='your preference')}
        patch=FA.get(f['name'],{}).get(i)
        if patch:
            if 'name' in patch: a.pop('inherited',None)
            a.update(patch)
        if a: extra['a']=a
        if n.get('prio'): extra['p']=n['prio']
        if extra: rec.append(extra)
        nodes.append(rec)
    desc=(f.get('desc') or '').replace('your Chess.com games','the author\'s Chess.com games').replace('Your preferences:','Author\'s preferences:')
    if desc.strip()=='gambits': desc='Gambit lines.'
    out.append({'name':f['name'],'color':f['color'],'desc':desc,'start':idx.get(f.get('startId'),0),'nodes':nodes, 'rootFen': N['root']['fen']})
js='// Featured repertoire bundled with the app (preloaded for new users, re-addable from the Library)\nconst FEATURED = '+json.dumps(out,separators=(',',':'),ensure_ascii=False)+';\n'
open('featured.js','w').write(js)
print(len(out),'files', len(js)//1024,'KB', sum(len(o['nodes']) for o in out),'nodes')
