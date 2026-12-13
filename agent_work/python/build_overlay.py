import json, base64, subprocess, sys

d = json.load(open('design.json'))
PX = 15.9; OX = 648.0; OY = 476.0; W = 1280; H = 1069
b64 = base64.b64encode(open('image-b79995f2.jpg','rb').read()).decode()

def make(ysc, out_svg, out_png, label):
    paths = ''
    for t in d['teeth']:
        paths += ('<path d="%s" fill="none" stroke="#00e5ff" stroke-width="1.1" '
                  'stroke-opacity="0.95" vector-effect="non-scaling-stroke"/>' % t['path'])
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}">
<image href="data:image/jpeg;base64,{b64}" x="0" y="0" width="{W}" height="{H}"/>
<g transform="translate({OX} {OY}) scale({PX} {PX*ysc})">{paths}</g>
<text x="24" y="{H-24}" font-family="monospace" font-size="22" fill="#00e5ff">{label}</text>
</svg>'''
    open(out_svg,'w').write(svg)
    subprocess.run(['google-chrome','--headless','--disable-gpu','--no-sandbox',
                    '--hide-scrollbars','--force-device-scale-factor=1',
                    f'--window-size={W},{H}',
                    f'--screenshot={out_png}', out_svg],
                   check=True, capture_output=True)
    print('wrote', out_png)

# A: design at its true 11.0 mm central length (shows the crown-lengthening ask)
make(1.0, 'ov_a.svg', 'overlay_a.png', 'design at true length 11.0mm')
# B: same design compressed to his actual 8.3mm crown (no surgery)
make(8.3/11.0, 'ov_b.svg', 'overlay_b.png', 'design compressed to his 8.3mm crown')
