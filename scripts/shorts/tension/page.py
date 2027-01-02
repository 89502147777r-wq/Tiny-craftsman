import sys;sys.path.insert(0,'.')
from calc import T,X,O,md
import html
H={'М':'мечта','У':'страх','З':'загадка','Б':'боль','П':'вопрос'};EN={'И':'победа','Ш':'шутка','О':'ответ','Н':'не снято'}
G=[T[i] for i in range(6)];nm=['до 1 млн','1–5','5–10','10–20','20+','наши']
c=lambda f:lambda g:f"{sum(map(bool,map(f,g)))} из {len(g)}"
m=lambda k:lambda g:(lambda v:f'{v:.1f}'.replace('.',',').replace(',0',''))(md([r[k] for r in g if r.get(k) is not None]))
rows=[('НАЧАЛО',None),('Первая фраза: мечта или выгода',c(lambda r:r['h']=='М')),('страх, угроза',c(lambda r:r['h']=='У')),('загадка, странность',c(lambda r:r['h']=='З')),('обычная боль',c(lambda r:r['h']=='Б')),('просто вопрос или показ',c(lambda r:r['h']=='П')),
('Говорят «ты»',c(lambda r:r['who']=='ты')),('«Сделай X, и у тебя Y»',c(lambda r:r['prom'])),
('БОЛЬ',None),('Первая беда, секунда',m('b1')),('Начали чинить, секунда',m('f1')),('Бед в ролике',m('n_')),('Одна беда на сколько секунд',m('per')),
('НАПРЯЖЕНИЕ',None),('Беда висит до починки, с',m('hang')),('Самая долгая беда, с',m('peak')),('Передышка от починки до новой беды, с',m('calm')),('Доля ролика под бедой, %',m('open')),('Один враг или судья на весь ролик',c(lambda r:r['foe'])),('Большая проверка ближе к концу',c(lambda r:r['test'])),
('КОНЕЦ',None),('Победа, вещь названа',c(lambda r:r['end']=='И')),('Шутка или поворот',c(lambda r:r['end']=='Ш')),('Ответ на загадку',c(lambda r:r['end']=='О')),('Напряжение не снято',c(lambda r:r['end']=='Н'))]
def vv(r):return (f"{r['v']:.1f} млн" if r['v']>=1 else f"{r['v']*1000:.0f} тыс.").replace('.0 ',' ').replace('.',',',1) if r in X else (f"{r['v']:.1f} тыс." if r['v']>=1 else '238').replace('.',',',1)
def tab(rs,own):
    o='<div class=s><table><tr><th class=l>Ролик<th>Просмотры'+('<th>Вход, %' if own else '')+'<th class=w>Первая фраза (смысл)<th>Крючок<th>Кому<th>Беда → починка, секунды<th>Передышка<th>Конец</tr>'
    for r in rs:
        p=', '.join(f'{a}→{b}' for a,b in r['p']) or ('бед нет' if r['k']=='BG' else 'не размечено')
        o+=f"<tr><td class=l>{html.escape(r['n'])}<td>{vv(r)}"+(f"<td>{str(r['inn']).replace('.',',')}" if own else '')+f"<td class=w>{html.escape(r['ph'])}<td>{H[r['h']]}<td>{r['who'] if r['who']!='он' else 'про него'}<td class=w>{p}<td>{('%.1f с'%r['calm']).replace('.',',') if r.get('calm') is not None else '—'}<td>{EN[r['end']]}"
    return o+'</table></div>'
b='<div class=s><table><tr><th class=l>Показатель'+''.join(f'<th>{a}<br><small>{len(g[1])} рол.</small>' for a,g in zip(nm,G))+'</tr>'
for t,f in rows:
    b+=f'<tr class=h><td colspan=7>{t}' if f is None else f'<tr><td class=l>{t}'+''.join(f'<td{" class=o" if i==5 else ""}>{f(g[1])}' for i,g in enumerate(G))
b+='</table></div>'
S=sorted(X,key=lambda r:-r['v'])
open('/tmp/svodnaya.html','w').write('''<!DOCTYPE html><html lang=ru><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Чужие и наши: боль, интрига, напряжение</title><style>
:root{--b:#fff;--t:#1d2329;--l:#d9dee3;--h:#eef1f4;--o:#fff3d6}@media(prefers-color-scheme:dark){:root{--b:#14181c;--t:#e6eaee;--l:#333b43;--h:#222930;--o:#3b3118}}
body{margin:0;padding:16px;background:var(--b);color:var(--t);font:15px/1.4 system-ui,sans-serif}h1{font-size:21px;margin:0 0 8px}h2{font-size:17px;margin:26px 0 8px}p{max-width:70ch}.s{overflow-x:auto}table{border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}th,td{border-bottom:1px solid var(--l);padding:6px 8px;text-align:center;vertical-align:top;white-space:nowrap}.l{text-align:left;white-space:normal;min-width:118px;position:sticky;left:0;background:var(--b)}.w{text-align:left;white-space:normal;min-width:190px}.h td{background:var(--h);text-align:left;font-weight:600}.o{background:var(--o)}</style>
<h1>Чужие и наши: боль, интрига, напряжение</h1><p>52 чужих ролика с известными просмотрами (YouTube, 2 января 2027) и 19 наших. Там, где числа в секундах, стоит середина по столбцу. Разметка моя, по тексту озвучки и записям о кадрах, сделана с известными просмотрами.</p>'''+b+'<h2>Каждый чужой ролик</h2><p>«4→8» значит: беда на 4-й секунде, чинить начали на 8-й.</p>'+tab(S,0)+'<h2>Каждый наш ролик</h2>'+tab(sorted(O,key=lambda r:-r['inn']),1)+'</html>')
# markdown
M='| Показатель | '+' | '.join(f'{a} ({len(g[1])})' for a,g in zip(nm,G))+' |\n|'+'---|'*7+'\n'
for t,f in rows:M+=f'| **{t}** |'+' |'*6+'\n' if f is None else f'| {t} | '+' | '.join(f(g[1]) for g in G)+' |\n'
open('/tmp/table.md','w').write(M);print(M)
