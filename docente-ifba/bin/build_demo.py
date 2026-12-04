import json
from pathlib import Path
p=Path(__file__).resolve().parents[1]
rs=[]
for kind,filename in [('efetivo','efetivos'),('substituto','substitutos')]:
    for r in json.loads((p/'data'/f'{filename}.json').read_text()):
        r['matricula']=str(r['matricula'])
        rs.append(dict(id=kind+':'+r['matricula'],type=kind,registration=r['matricula'],source=r,overrides={},version=1,missing=0))
s={'records':rs,'config':{'models':[{'id':'proen','name':'Organização PROEN','areas':[],'mapping':{},'assignments':{}}],'aliases':{}},'configVersion':1,'audit':[]}
html=(p/'public/index.html').read_text().replace('<link rel="stylesheet" href="style.css">','<style>'+(p/'public/style.css').read_text()+'</style>').replace('<script src="app.js"></script>','<script>window.DEMO_SEED='+json.dumps(s,ensure_ascii=False).replace('</','<\\/')+';</script><script>'+(p/'public/app.js').read_text().replace('</','<\\/')+'</script>')
(p/'abrir-demonstracao.html').write_text(html)
