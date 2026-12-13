import re, html
raw = open('/downloads/capture-protocol-724451a3.md').read().split('\n')

def fmt(t):
    return re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', html.escape(t))

blocks = []          # (kind, payload)
lst = None           # dict(kind, items=[[lines]])
para = None

def end_list():
    global lst
    if lst: blocks.append((lst['kind'], lst['items'])); lst = None

def end_para():
    global para
    if para is not None: blocks.append(('p', para)); para = None

for ln in raw:
    if not ln.strip():
        end_list(); end_para(); continue
    s = ln.strip()
    indented = ln[:1] in (' ', '\t')
    if s.startswith('# '):
        end_list(); end_para(); blocks.append(('h1', s[2:])); continue
    if s.startswith('## '):
        end_list(); end_para(); blocks.append(('h2', s[3:])); continue
    m_ul = re.match(r'^[-*]\s+(.*)$', s)
    m_ol = re.match(r'^\d+\.\s+(.*)$', s)
    if m_ul or m_ol:
        k = 'ul' if m_ul else 'ol'
        if lst and lst['kind'] != k: end_list()
        if not lst: end_para(); lst = {'kind': k, 'items': []}
        lst['items'].append([ (m_ul or m_ol).group(1) ])
        continue
    if indented and lst:
        lst['items'][-1].append(s); continue
    end_list()
    if para is None: para = [s]
    else: para.append(s)
end_list(); end_para()

out = []
for k, v in blocks:
    if k in ('h1','h2'): out.append(f'<{k}>{fmt(v)}</{k}>')
    elif k == 'p': out.append('<p>'+fmt(' '.join(v))+'</p>')
    else:
        items = ''.join(f'<li>{fmt(" ".join(it))}</li>' for it in v)
        out.append(f'<{k}>{items}</{k}>')

doc = """<!doctype html><html><head><meta charset="utf-8"><style>
@page { size:A4; margin:16mm 18mm 15mm }
body { font-family:"DejaVu Sans",sans-serif; font-size:9.3pt; line-height:1.52; color:#161c24 }
h1 { font-size:16.5pt; margin:0 0 3.5mm; line-height:1.25; color:#0b0f14 }
h2 { font-size:8.8pt; letter-spacing:1.6px; text-transform:uppercase; color:#5b6b80;
     margin:6mm 0 2mm; padding-bottom:1.3mm; border-bottom:1px solid #ccd4de; font-weight:700;
     page-break-after:avoid }
p { margin:0 0 2.3mm }
ul, ol { margin:0 0 2.4mm; padding-left:5.5mm }
li { margin-bottom:1.5mm }
strong { color:#0b0f14 }
</style></head><body>""" + "\n".join(out) + "</body></html>"
open('/downloads/protocol.html','w').write(doc)
print('blocks', len(blocks), [k for k,_ in blocks])
