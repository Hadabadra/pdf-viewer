# -*- coding: utf-8 -*-
"""#112 — מסנכרן את כרטיס ״מה חדש״ (index.html) ואת PV.version (js/core.js) עם CHANGELOG.md ו-manifest.json.
מוסיף לכרטיס כל גרסה מ-CHANGELOG שעוד אינה בו. הרצה לפני כל שחרור: python3 tools/sync-whatsnew.py"""
import json, re, os, html
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ver = json.load(open(os.path.join(R, 'manifest.json'), encoding='utf8'))['version']
core = os.path.join(R, 'js', 'core.js'); s = open(core, encoding='utf8').read()
s = re.sub(r"PV\.version = '[^']*';", "PV.version = '%s';" % ver, s, count=1); open(core, 'w', encoding='utf8').write(s)
cl = open(os.path.join(R, 'CHANGELOG.md'), encoding='utf8').read()
blocks = re.findall(r'^## (\d+\.\d+\.\d+)[^\n]*\n(.*?)(?=^## |\Z)', cl, re.S | re.M)
ih = os.path.join(R, 'index.html'); h = open(ih, encoding='utf8').read()
have = set(re.findall(r'<span class="version-tag" data-t-skip>([\d.]+)</span>', h))
def md(t):
    t = html.escape(t.strip(), quote=False)
    t = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', t)
    return re.sub(r'\[([^\]]+)\]\((https?://[^)]+)\)', r'<a href="#" data-url="\2">\1</a>', t)
vt = lambda v: tuple(int(x) for x in v.split('.'))
top = max((vt(v) for v in have), default=(0,))
add = ''
for v, body in blocks:
    if v in have or vt(v) <= top: continue   # רק גרסאות חדשות מהעליונה שבכרטיס
    items = [md(re.sub(r'^\s*[*-]\s+', '', l)) for l in body.split('\n') if re.match(r'^\s{0,1}[*-]\s+', l) and not l.strip().startswith('_')]
    if not items: continue
    add += '        <span class="version-tag" data-t-skip>%s</span>\n        <ul>\n%s        </ul>\n' % (v, ''.join('          <li>%s</li>\n' % i for i in items))
if add:
    anchor = re.search(r'(<div class="card" id="whats-new">\s*<h3>.*?</h3>\s*)', h, re.S)
    h = h[:anchor.end()] + add + h[anchor.end():]
    open(ih, 'w', encoding='utf8').write(h)
print('גרסה', ver, '· נוספו לכרטיס:', len(re.findall('version-tag', add)))
