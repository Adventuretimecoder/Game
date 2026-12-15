"""Generates original room backgrounds (1280x720 SVG) + app/src/world/rooms.json. Run: python3 tools/gen_rooms.py"""
import json, os
OUT = os.path.join(os.path.dirname(__file__), '..', 'app', 'public', 'assets', 'rooms')
os.makedirs(OUT, exist_ok=True)
OL = '#22182B'
S = f'stroke="{OL}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"'
s3 = f'stroke="{OL}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"'

def tree(x, y, k=1.0):
    return (f'<g transform="translate({x},{y}) scale({k})"><rect x="-9" y="-10" width="18" height="34" fill="#7A4A2A" {s3}/>'
            f'<path d="M0 -150 L52 -60 L30 -62 L66 -6 L-66 -6 L-30 -62 L-52 -60 Z" fill="#2E8B6E" {S}/>'
            f'<path d="M0 -150 L22 -112 Q8 -104 -4 -112 Q-14 -100 -22 -112 Z M-46 -62 Q-30 -54 -14 -62 Q0 -52 14 -62 Q30 -54 46 -62 L30 -62 Z M-62 -8 Q-40 2 -20 -8 Q0 4 20 -8 Q40 2 62 -8 Z" fill="#F4FAFF" {s3}/>'
            f'<path d="M8 -120 L28 -80 M12 -40 L40 -14" stroke="#24705A" stroke-width="4"/></g>')

def snowbank(x, y, w, h):
    return f'<path d="M{x} {y} Q{x+w*.2} {y-h} {x+w*.45} {y-h*.6} Q{x+w*.7} {y-h*1.1} {x+w} {y} Z" fill="#FFFFFF" {s3}/>'

def lamp(x, y):
    return (f'<g transform="translate({x},{y})"><rect x="-5" y="-130" width="10" height="130" fill="#E5484D" {s3}/>'
            + ''.join(f'<path d="M-5 {-120+i*24} L5 {-112+i*24}" stroke="#fff" stroke-width="4"/>' for i in range(5)) +
            f'<path d="M-16 -150 L16 -150 L12 -128 L-12 -128 Z" fill="#FFE9A8" {s3}/><path d="M-20 -150 L0 -166 L20 -150 Z" fill="#3A3D5C" {s3}/>'
            f'<ellipse cx="0" cy="2" rx="16" ry="5" fill="#000" opacity=".12"/></g>')

def sign(x, y, text, arrow='→', color='#8B5E3C'):
    return (f'<g transform="translate({x},{y})"><rect x="-5" y="-70" width="10" height="72" fill="{color}" {s3}/>'
            f'<path d="M-70 -92 L56 -92 L74 -74 L56 -56 L-70 -56 Z" fill="#C8955D" {S}/>'
            f'<text x="-4" y="-67" font-family="Fredoka,Arial" font-weight="600" font-size="19" fill="{OL}" text-anchor="middle">{text} {arrow}</text></g>')

def sky(top='#8FD0F2', bot='#DDF2FC', h=320):
    return (f'<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{top}"/><stop offset="1" stop-color="{bot}"/></linearGradient></defs>'
            f'<rect width="1280" height="{h}" fill="url(#sky)"/>'
            '<g fill="#fff" opacity=".9"><ellipse cx="180" cy="80" rx="70" ry="22"/><ellipse cx="230" cy="66" rx="44" ry="24"/><ellipse cx="980" cy="60" rx="80" ry="22"/><ellipse cx="1030" cy="46" rx="46" ry="24"/></g>')

def mountains(y=300):
    return (f'<path d="M-20 {y} L140 {y-150} L260 {y-60} L420 {y-190} L560 {y-70} L700 {y-170} L860 {y-50} L1000 {y-200} L1140 {y-80} L1300 {y-140} L1300 {y} Z" fill="#B7D3E8" {s3}/>'
            f'<path d="M140 {y-150} L170 {y-106} L150 {y-112} L128 {y-98} L110 {y-110} Z M420 {y-190} L456 {y-140} L430 {y-146} L404 {y-130} L386 {y-146} Z M700 {y-170} L732 {y-126} L708 {y-132} L686 {y-120} L668 {y-130} Z M1000 {y-200} L1038 {y-146} L1010 {y-152} L986 {y-136} L964 {y-150} Z" fill="#fff" {s3}/>')

def svg(inner):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">{inner}</svg>'

ROOMS = {}

# ---------- Town Square
t = '<rect width="1280" height="720" fill="#F4FAFF"/>' + sky() + mountains(300)
t += f'<path d="M0 270 Q320 240 640 262 Q960 284 1280 256 L1280 720 L0 720 Z" fill="#F4FAFF" {S}/>'
t += '<g fill="#DDEBF6"><ellipse cx="300" cy="600" rx="180" ry="30"/><ellipse cx="1000" cy="640" rx="200" ry="34"/><ellipse cx="640" cy="360" rx="120" ry="14"/></g>'
t += '<path d="M560 432 Q612 340 632 268 L700 268 Q724 340 790 432 Z" fill="#E3EEF7"/>'
t += tree(90, 300, .9) + tree(1200, 290, .9) + tree(1150, 330, .7) + tree(40, 340, .7)
# cafe
t += (f'<rect x="80" y="200" width="300" height="220" fill="#B57A45" {S}/>'
      + ''.join(f'<path d="M80 {222+i*22} L380 {222+i*22}" stroke="#8E5A2E" stroke-width="3"/>' for i in range(9)) +
      f'<path d="M60 206 L230 120 L400 206 Z" fill="#7A4A2A" {S}/><path d="M60 206 Q100 186 140 196 Q190 178 230 190 Q280 176 320 194 Q370 182 400 206 L230 120 Z" fill="#fff" {s3}/>'
      f'<path d="M96 262 L364 262 L354 296 L106 296 Z" fill="#E5484D" {s3}/>' + ''.join(f'<path d="M{110+i*44} 262 L{132+i*44} 262 L{128+i*44} 296 L{114+i*44} 296 Z" fill="#fff"/>' for i in range(6)) +
      f'<rect x="110" y="310" width="90" height="64" rx="6" fill="#BFE6FF" {s3}/><path d="M155 310 V374 M110 342 H200" stroke="{OL}" stroke-width="3"/>'
      f'<rect x="244" y="318" width="80" height="102" rx="8" fill="#6B3E1F" {S}/><circle cx="310" cy="372" r="5" fill="#FFD23F" {s3}/>'
      f'<rect x="150" y="224" width="180" height="30" rx="8" fill="#FFF4E0" {s3}/><text x="240" y="246" font-family="Fredoka,Arial" font-weight="600" font-size="22" fill="#6B3E1F" text-anchor="middle">Cocoa Café</text>')
# boutique
t += (f'<rect x="900" y="200" width="300" height="220" fill="#F7A8C4" {S}/>'
      f'<path d="M880 210 L1220 210 L1180 150 L920 150 Z" fill="#14B8A6" {S}/>' + ''.join(f'<path d="M{930+i*40} 152 L{915+i*40} 208" stroke="#0E8C7E" stroke-width="4"/>' for i in range(8)) +
      f'<path d="M920 152 Q980 140 1040 150 Q1110 138 1180 152 L1170 160 Q1100 150 1040 160 Q980 150 930 160 Z" fill="#fff" {s3}/>'
      f'<rect x="930" y="270" width="140" height="110" rx="6" fill="#BFE6FF" {S}/><path d="M980 300 L1000 290 L1020 300 L1036 292 L1050 310 L1038 318 L1036 360 L984 360 L984 318 L970 310 Z" fill="#E5484D" {s3}/>'
      f'<rect x="1096" y="318" width="80" height="102" rx="8" fill="#14B8A6" {S}/><circle cx="1110" cy="372" r="5" fill="#FFD23F" {s3}/>'
      f'<rect x="940" y="224" width="240" height="32" rx="8" fill="#fff" {s3}/><text x="1060" y="247" font-family="Fredoka,Arial" font-weight="600" font-size="19" fill="#B83273" text-anchor="middle">Snowflake Boutique</text>')
# fountain
t += (f'<ellipse cx="640" cy="520" rx="150" ry="48" fill="#C9DDEB" {S}/><ellipse cx="640" cy="508" rx="124" ry="34" fill="#A9DDF7" {s3}/>'
      f'<path d="M560 500 L600 520 M650 492 L700 516 M600 506 L640 498" stroke="#fff" stroke-width="3"/>'
      f'<path d="M618 506 L626 446 L654 446 L662 506 Z" fill="#DCE8F2" {S}/><ellipse cx="640" cy="446" rx="52" ry="14" fill="#C9DDEB" {S}/><ellipse cx="640" cy="440" rx="20" ry="16" fill="#fff" {s3}/>')
t += lamp(470, 480) + lamp(820, 480)
t += f'<g transform="translate(260,560)"><rect x="-60" y="-18" width="120" height="12" rx="4" fill="#A86B3C" {s3}/><rect x="-60" y="-40" width="120" height="12" rx="4" fill="#A86B3C" {s3}/><rect x="-54" y="-6" width="8" height="22" fill="#5B3A1E"/><rect x="46" y="-6" width="8" height="22" fill="#5B3A1E"/><path d="M-62 -42 Q0 -52 62 -42" stroke="#fff" stroke-width="6" fill="none"/></g>'
t += snowbank(0, 720, 240, 70) + snowbank(1050, 720, 230, 60)
t += sign(760, 300, 'Ski Village', '↑') + sign(1190, 620, 'Dock')
ROOMS['town_square'] = dict(name='Town Square', bg='town_square', capacity=80,
    walk=[[30, 432], [560, 430], [612, 300], [712, 300], [760, 430], [1250, 432], [1275, 715], [5, 715]],
    spawn=[640, 620],
    hotspots=[dict(id='door_cafe', label='Cocoa Café', x=244, y=318, w=80, h=110, action='door', to='cocoa_cafe', spawn=[640, 640]),
              dict(id='door_boutique', label='Snowflake Boutique', x=1096, y=318, w=80, h=110, action='door', to='boutique', spawn=[640, 640]),
              dict(id='path_ski', label='Ski Village', x=590, y=270, w=130, h=60, action='door', to='ski_village', spawn=[640, 660]),
              dict(id='path_dock', label='Dock', x=1180, y=560, w=100, h=150, action='door', to='dock', spawn=[120, 560])])

# ---------- Cocoa Cafe
c = f'<rect width="1280" height="720" fill="#D9BB8C"/><rect width="1280" height="360" fill="#B97B47"/>' + ''.join(f'<path d="M{i*64} 0 V360" stroke="#9C6436" stroke-width="4"/>' for i in range(21))
c += f'<rect y="250" width="1280" height="110" fill="#8E5A2E"/><path d="M0 250 H1280" stroke="{OL}" stroke-width="4"/>'
for i in range(10):
    for j in range(6):
        x0 = i*128 - (j*18); c += f'<path d="M{i*128 - j*24} {360+j*60} L{i*128+64 - j*24} {360+j*60} L{i*128+64 - (j+1)*24} {420+j*60} L{i*128 - (j+1)*24} {420+j*60} Z" fill="{"#EBD6B0" if (i+j)%2 else "#D9BB8C"}"/>'
c += f'<path d="M0 360 H1280" stroke="{OL}" stroke-width="4"/>'
c += (f'<rect x="120" y="70" width="220" height="150" rx="10" fill="#BFE6FF" {S}/><path d="M120 170 Q230 140 340 170 L340 220 L120 220 Z" fill="#fff"/><path d="M230 70 V220 M120 145 H340" stroke="{OL}" stroke-width="4"/>'
      f'<g fill="#fff"><circle cx="160" cy="100" r="4"/><circle cx="300" cy="110" r="5"/><circle cx="210" cy="125" r="3"/><circle cx="270" cy="90" r="3"/></g>')
c += (f'<rect x="460" y="60" width="300" height="150" rx="10" fill="#2F3B2C" {S}/><text x="610" y="100" font-family="Fredoka,Arial" font-weight="600" font-size="28" fill="#FFF4E0" text-anchor="middle">Menu</text>'
      f'<text x="610" y="140" font-family="Fredoka,Arial" font-size="20" fill="#FFE27A" text-anchor="middle">Hot Cocoa · 5</text><text x="610" y="172" font-family="Fredoka,Arial" font-size="20" fill="#FFE27A" text-anchor="middle">Marshmallow Mug · 8</text>')
c += (f'<rect x="900" y="110" width="260" height="250" fill="#C9C1B5" {S}/>' + ''.join(f'<path d="M900 {140+i*30} H1160" stroke="#A89F92" stroke-width="3"/>' for i in range(7)) +
      f'<rect x="950" y="230" width="160" height="130" rx="70" fill="#3A2418" {S}/><path d="M990 360 Q1000 280 1030 300 Q1040 250 1060 300 Q1080 280 1072 360 Z" fill="#FF8C3A" {s3}/><path d="M1010 360 Q1018 316 1030 330 Q1040 300 1052 360 Z" fill="#FFD23F"/>'
      f'<rect x="880" y="96" width="300" height="20" rx="4" fill="#8E5A2E" {S}/>')
c += (f'<path d="M40 330 L420 330 L440 470 L20 470 Z" fill="#8E5A2E" {S}/><rect x="20" y="318" width="420" height="22" rx="6" fill="#C8955D" {S}/>'
      f'<rect x="90" y="266" width="70" height="56" rx="8" fill="#6B7280" {s3}/><rect x="104" y="280" width="40" height="18" rx="3" fill="#BFE6FF" {s3}/>'
      + ''.join(f'<g transform="translate({220+i*56},300)"><rect x="-14" y="-6" width="28" height="26" rx="5" fill="{col}" {s3}/><path d="M14 0 Q26 6 14 14" fill="none" {s3}/><ellipse cx="0" cy="-6" rx="12" ry="4" fill="#5A3A22"/></g>' for i, col in enumerate(['#E5484D', '#3B82F6', '#FFD23F'])))
for x, y in [(560, 520), (900, 560)]:
    c += (f'<ellipse cx="{x}" cy="{y+70}" rx="80" ry="12" fill="#000" opacity=".12"/><rect x="{x-6}" y="{y}" width="12" height="70" fill="#5B3A1E" {s3}/>'
          f'<ellipse cx="{x}" cy="{y}" rx="80" ry="24" fill="#C8955D" {S}/><ellipse cx="{x-20}" cy="{y-6}" rx="12" ry="5" fill="#fff" {s3}/>'
          f'<rect x="{x-130}" y="{y+10}" width="40" height="50" rx="8" fill="#E5484D" {s3}/><rect x="{x+90}" y="{y+10}" width="40" height="50" rx="8" fill="#E5484D" {s3}/>')
c += f'<rect x="560" y="680" width="160" height="40" rx="8" fill="#6B3E1F" {S}/><text x="640" y="708" font-family="Fredoka,Arial" font-weight="600" font-size="18" fill="#FFF4E0" text-anchor="middle">EXIT</text>'
ROOMS['cocoa_cafe'] = dict(name='Cocoa Café', bg='cocoa_cafe', capacity=40,
    walk=[[30, 480], [1250, 400], [1275, 715], [5, 715]], spawn=[640, 640],
    hotspots=[dict(id='exit', label='Town Square', x=560, y=670, w=160, h=50, action='door', to='town_square', spawn=[284, 470]),
              dict(id='counter', label='Cocoa counter', x=20, y=260, w=420, h=210, action='info', text='Fresh cocoa is coming soon!')])

# ---------- Boutique
b = f'<rect width="1280" height="380" fill="#FBD3E2"/>' + ''.join(f'<path d="M{i*80} 0 V380" stroke="#F6B8CF" stroke-width="18"/>' for i in range(17))
b += f'<rect y="380" width="1280" height="340" fill="#E8C39A"/>' + ''.join(f'<path d="M0 {400+i*40} H1280" stroke="#D3A877" stroke-width="3"/>' for i in range(8)) + f'<path d="M0 380 H1280" stroke="{OL}" stroke-width="4"/>'
for rx in (120, 760):
    b += f'<rect x="{rx}" y="120" width="360" height="10" rx="5" fill="#8B8F99" {s3}/><rect x="{rx}" y="130" width="8" height="250" fill="#8B8F99" {s3}/><rect x="{rx+352}" y="130" width="8" height="250" fill="#8B8F99" {s3}/>'
    for i, col in enumerate(['#E5484D', '#3B82F6', '#22C55E', '#F5C518', '#8B5CF6', '#14B8A6']):
        x = rx+30+i*56
        b += f'<path d="M{x} 130 L{x+8} 126 M{x+8} 126 L{x+16} 130" stroke="{OL}" stroke-width="3"/><path d="M{x-14} 146 L{x+8} 134 L{x+30} 146 L{x+24} 156 L{x+24} 220 L{x-8} 220 L{x-8} 156 Z" fill="{col}" {s3}/>'
b += (f'<rect x="560" y="80" width="160" height="260" rx="80" fill="#BFE6FF" {S}/><path d="M590 140 L640 110 M600 200 L680 140" stroke="#fff" stroke-width="8" stroke-linecap="round"/>'
      f'<rect x="900" y="420" width="300" height="110" rx="10" fill="#14B8A6" {S}/><rect x="890" y="410" width="320" height="22" rx="8" fill="#0E8C7E" {S}/><rect x="1080" y="360" width="80" height="54" rx="6" fill="#F5C518" {s3}/><rect x="1092" y="370" width="56" height="16" fill="#1E3A5F"/>'
      f'<text x="1050" y="490" font-family="Fredoka,Arial" font-weight="600" font-size="24" fill="#fff" text-anchor="middle">SHOP</text>')
b += f'<rect x="560" y="680" width="160" height="40" rx="8" fill="#B83273" {S}/><text x="640" y="708" font-family="Fredoka,Arial" font-weight="600" font-size="18" fill="#fff" text-anchor="middle">EXIT</text>'
ROOMS['boutique'] = dict(name='Snowflake Boutique', bg='boutique', capacity=40,
    walk=[[30, 420], [880, 420], [880, 540], [1250, 540], [1275, 715], [5, 715]], spawn=[640, 640],
    hotspots=[dict(id='exit', label='Town Square', x=560, y=670, w=160, h=50, action='door', to='town_square', spawn=[1136, 470]),
              dict(id='shop', label='Boutique shop', x=890, y=360, w=320, h=170, action='shop', shop='boutique')])

# ---------- Ski Village
k = '<rect width="1280" height="720" fill="#F4FAFF"/>' + sky('#7CC3EC', '#E2F4FD', 360)
k += f'<path d="M-20 420 L300 80 L520 260 L760 40 L1100 300 L1300 180 L1300 420 Z" fill="#E9F3FA" {S}/><path d="M300 80 L360 150 L320 140 L290 160 L260 130 Z M760 40 L830 120 L780 110 L750 130 L716 100 Z" fill="#fff" {s3}/>'
k += f'<path d="M0 400 Q640 360 1280 400 L1280 720 L0 720 Z" fill="#F4FAFF" {S}/>'
k += ''.join(f'<rect x="{x}" y="{y}" width="12" height="{h}" fill="#6B7280" {s3}/><rect x="{x-20}" y="{y}" width="52" height="8" fill="#6B7280" {s3}/>' for x, y, h in [(560, 180, 230), (760, 110, 180), (960, 60, 160)])
k += f'<path d="M566 184 L766 114 L966 64" stroke="{OL}" stroke-width="3" fill="none"/>' + ''.join(f'<g transform="translate({x},{y})"><path d="M0 0 V16" stroke="{OL}" stroke-width="3"/><rect x="-16" y="16" width="32" height="14" rx="4" fill="#E5484D" {s3}/></g>' for x, y in [(660, 150), (860, 90)])
k += (f'<rect x="60" y="300" width="320" height="180" fill="#8B5E3C" {S}/>' + ''.join(f'<path d="M60 {316+i*22} H380" stroke="#6E4628" stroke-width="5"/>' for i in range(8)) +
      f'<path d="M40 306 L220 200 L400 306 Z" fill="#3A3D5C" {S}/><path d="M40 306 Q130 280 220 296 Q310 280 400 306 L220 200 Z" fill="#fff" {s3}/>'
      f'<rect x="180" y="380" width="80" height="100" rx="8" fill="#5B3A1E" {S}/><rect x="90" y="360" width="64" height="50" rx="5" fill="#FFE9A8" {s3}/><rect x="286" y="360" width="64" height="50" rx="5" fill="#FFE9A8" {s3}/>'
      f'<rect x="130" y="320" width="180" height="30" rx="8" fill="#FFF4E0" {s3}/><text x="220" y="342" font-family="Fredoka,Arial" font-weight="600" font-size="20" fill="#3A3D5C" text-anchor="middle">Ski Lodge</text>')
k += (f'<rect x="900" y="400" width="12" height="120" fill="#E5484D" {s3}/><rect x="1120" y="400" width="12" height="120" fill="#E5484D" {s3}/><rect x="890" y="390" width="252" height="40" rx="6" fill="#3B82F6" {S}/>'
      f'<text x="1016" y="418" font-family="Fredoka,Arial" font-weight="600" font-size="22" fill="#fff" text-anchor="middle">SLED RACE</text>'
      f'<path d="M960 540 L1080 540 Q1100 540 1096 552 L948 552 Q940 540 960 540 Z" fill="#E5484D" {s3}/>')
k += (f'<g transform="translate(720,560)"><circle cy="0" r="40" fill="#fff" {S}/><circle cy="-58" r="30" fill="#fff" {S}/><circle cy="-104" r="22" fill="#fff" {S}/>'
      f'<path d="M0 -102 L24 -96 L0 -92 Z" fill="#FF8C3A" {s3}/><circle cx="-8" cy="-110" r="3" fill="{OL}"/><circle cx="8" cy="-110" r="3" fill="{OL}"/><path d="M-20 -80 Q0 -70 20 -80" stroke="#E5484D" stroke-width="8" fill="none"/></g>')
k += tree(480, 470, .8) + tree(1220, 470, .9) + snowbank(0, 720, 220, 60)
k += f'<path d="M560 720 Q600 660 640 640 Q680 660 720 720 Z" fill="#E6EFF7" {s3}/>' + sign(560, 700, 'Town', '↓')
ROOMS['ski_village'] = dict(name='Ski Village', bg='ski_village', capacity=60,
    walk=[[30, 500], [400, 490], [400, 430], [1250, 430], [1275, 715], [5, 715]], spawn=[640, 660],
    hotspots=[dict(id='path_town', label='Town Square', x=560, y=650, w=170, h=70, action='door', to='town_square', spawn=[650, 340]),
              dict(id='sled', label='Sled Race', x=890, y=390, w=252, h=170, action='game', game='sled'),
              dict(id='lodge', label='Ski Lodge', x=180, y=380, w=80, h=100, action='info', text='The Ski Lodge opens soon!')])

# ---------- Dock
d = sky('#86CBF0', '#E6F6FD', 260)
d += f'<rect y="250" width="1280" height="200" fill="#3E9ED6"/><path d="M0 250 H1280" stroke="{OL}" stroke-width="4"/>' + ''.join(f'<path d="M{x} {y} q14 -8 28 0 q14 8 28 0" stroke="#BFE6FF" stroke-width="4" fill="none"/>' for x, y in [(80, 300), (300, 340), (520, 290), (760, 360), (980, 310), (200, 410), (640, 420), (1100, 400)])
d += (f'<path d="M1060 260 Q1140 200 1250 260 Z" fill="#8B8F99" {S}/><path d="M1130 250 L1142 120 L1178 120 L1190 250 Z" fill="#fff" {S}/><path d="M1134 210 L1186 210 L1183 180 L1137 180 Z M1139 150 L1181 150 L1180 130 L1140 130 Z" fill="#E5484D"/>'
      f'<rect x="1136" y="96" width="48" height="26" fill="#FFE9A8" {S}/><path d="M1128 98 L1160 72 L1192 98 Z" fill="#E5484D" {S}/>')
d += (f'<g transform="translate(300,330)"><path d="M-90 0 L90 0 L64 40 L-64 40 Z" fill="#E5484D" {S}/><rect x="-4" y="-110" width="8" height="110" fill="#8B5E3C" {s3}/><path d="M6 -104 L70 -20 L6 -20 Z" fill="#fff" {S}/></g>')
d += f'<path d="M0 440 Q640 420 1280 440 L1280 720 L0 720 Z" fill="#F3DDB0" {S}/>' + ''.join(f'<circle cx="{x}" cy="{y}" r="3" fill="#D8BC8E"/>' for x, y in [(900, 600), (1000, 650), (1150, 560), (820, 690), (1200, 680)])
d += f'<path d="M80 720 L120 440 L520 440 L560 720 Z" fill="#B57A45" {S}/>' + ''.join(f'<path d="M{80+i*12} {720-i*0} L{120+i*10} 440" stroke="#8E5A2E" stroke-width="0"/>' for i in range(1))
d += ''.join(f'<path d="M{122-i*2.5} {470+i*32} H{518+i*2.5}" stroke="#8E5A2E" stroke-width="4"/>' for i in range(8))
d += f'<path d="M120 440 L520 440 L520 300 L120 300 Z" fill="#B57A45" {S}/>' + ''.join(f'<path d="M120 {320+i*24} H520" stroke="#8E5A2E" stroke-width="4"/>' for i in range(5)) + ''.join(f'<rect x="{x}" y="440" width="14" height="40" fill="#6E4628" {s3}/>' for x in (120, 250, 380, 506))
d += (f'<g transform="translate(420,320)"><rect x="-30" y="-10" width="60" height="30" rx="4" fill="#3B82F6" {s3}/><path d="M-30 -10 L30 -10" stroke="#fff" stroke-width="3"/></g>'
      f'<g transform="translate(200,300)"><path d="M0 0 L0 -60 L40 -86" stroke="#8B5E3C" stroke-width="6" fill="none"/><path d="M40 -86 Q46 -40 44 20" stroke="#fff" stroke-width="2" fill="none"/></g>'
      f'<rect x="240" y="276" width="160" height="34" rx="8" fill="#FFF4E0" {s3}/><text x="320" y="300" font-family="Fredoka,Arial" font-weight="600" font-size="20" fill="#1E3A5F" text-anchor="middle">Fishing Pier</text>')
d += f'<g transform="translate(1000,560)"><ellipse rx="60" ry="14" fill="#000" opacity=".1" cy="40"/><path d="M-50 30 L50 30 L40 -20 L-40 -20 Z" fill="#8B5E3C" {S}/><path d="M-50 -20 L50 -20" stroke="{OL}" stroke-width="4"/><text y="14" font-family="Fredoka,Arial" font-size="16" fill="#FFF4E0" text-anchor="middle">CRATES</text></g>'
d += sign(70, 640, 'Town', '←')
ROOMS['dock'] = dict(name='Dock', bg='dock', capacity=50,
    walk=[[120, 300], [520, 300], [520, 440], [1250, 450], [1275, 715], [5, 715], [80, 440]], spawn=[120, 560],
    hotspots=[dict(id='path_town', label='Town Square', x=0, y=560, w=110, h=160, action='door', to='town_square', spawn=[1160, 600]),
              dict(id='fishing', label='Ice Fishing', x=160, y=270, w=320, h=90, action='game', game='fishing')])

for key, body in [('town_square', t), ('cocoa_cafe', c), ('boutique', b), ('ski_village', k), ('dock', d)]:
    open(os.path.join(OUT, key + '.svg'), 'w').write(svg(body))
jpath = os.path.join(os.path.dirname(__file__), '..', 'app', 'src', 'world', 'rooms.json')
os.makedirs(os.path.dirname(jpath), exist_ok=True)
json.dump(ROOMS, open(jpath, 'w'), indent=1)
print('rooms:', list(ROOMS))
