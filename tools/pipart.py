import os, colorsys
OL='#22182B'; CR='#FFF4E0'; CRS='#E9D6B4'; FOOT='#FF8C3A'; FOOTS='#D2621C'
BEAK='#FF7A2F'; BEAKS='#D9581A'; BAND='#4A4E5A'; STRIPE='#FFC93C'; CHEEK='#FF9EB0'
def shade(h,k):
    h=h.lstrip('#'); r,g,b=[int(h[i:i+2],16) for i in (0,2,4)]
    return '#%02x%02x%02x'%tuple(max(0,min(255,int(v*k))) for v in (r,g,b))
def mirror(s): return f'<g transform="translate(200,0) scale(-1,1)">{s}</g>'
SW='stroke="%s" stroke-linejoin="round" stroke-linecap="round"'%OL
def foot(x=0,y=0,rot=0):
    return f'<g transform="translate({x},{y}) rotate({rot} 72 210)"><path d="M74 200 C62 202 52 208 50 218 C56 217 60 215 64 213 C63 220 66 225 72 226 C75 221 76 217 76 214 C80 218 86 220 92 218 C89 208 84 202 74 200 Z" fill="{FOOT}" {SW} stroke-width="3"/><path d="M64 213 C66 210 70 208 74 208 M76 214 C78 211 80 209 84 209" fill="none" stroke="{FOOTS}" stroke-width="2"/></g>'
BODY="M100 26 C134 26 154 56 154 92 C154 104 152 112 156 124 C166 156 160 206 100 210 C40 206 34 156 44 124 C48 112 46 104 46 92 C46 56 66 26 100 26 Z"
def wing(c,dark,rot=0):
    return f'<g transform="rotate({rot} 50 110)"><path d="M50 106 C30 118 20 150 26 178 L35 169 L39 180 L47 167 L54 174 C60 150 60 126 50 106 Z" fill="{dark}" {SW} stroke-width="3.5"/><path d="M42 132 Q48 146 45 162 M50 128 Q55 142 53 156" fill="none" stroke="{OL}" stroke-opacity=".45" stroke-width="2"/></g>'
def eye(cx,cy,mood='normal'):
    if mood=='happy':
        return f'<path d="M{cx-11} {cy+2} Q{cx} {cy-12} {cx+11} {cy+2}" fill="none" stroke="{OL}" stroke-width="4.5"/><path d="M{cx-12} {cy-14} Q{cx-2} {cy-21} {cx+10} {cy-15}" fill="none" stroke="{OL}" stroke-width="4" stroke-linecap="round"/>'
    return (f'<ellipse cx="{cx}" cy="{cy}" rx="11" ry="13.5" fill="#fff" {SW} stroke-width="2.5"/>'
            f'<circle cx="{cx+2}" cy="{cy+2}" r="7.2" fill="#5A3A22"/><circle cx="{cx+2}" cy="{cy+2}" r="4" fill="#120B08"/>'
            f'<circle cx="{cx+4.5}" cy="{cy-1.5}" r="2.6" fill="#fff"/><circle cx="{cx-1}" cy="{cy+6}" r="1.2" fill="#fff"/>'
            f'<path d="M{cx-12} {cy-5} Q{cx} {cy-17} {cx+12} {cy-5}" fill="none" stroke="{OL}" stroke-width="3.5"/>'
            f'<path d="M{cx-12} {cy-21} Q{cx-2} {cy-27} {cx+10} {cy-21}" fill="none" stroke="{OL}" stroke-width="4" stroke-linecap="round"/>')
def cheek(cx,cy):
    return f'<ellipse cx="{cx}" cy="{cy}" rx="8" ry="5" fill="{CHEEK}" opacity=".85"/><path d="M{cx-5} {cy+2} l3 -4 M{cx-1} {cy+2} l3 -4 M{cx+3} {cy+2} l3 -4" stroke="#E06A84" stroke-width="1.5" stroke-linecap="round"/>'
def tuft(c):
    return f'<path d="M93 32 Q84 12 97 5 Q93 17 101 28 Z" fill="{c}" {SW} stroke-width="3"/><path d="M100 30 Q104 6 119 9 Q107 15 108 30 Z" fill="{c}" {SW} stroke-width="3"/><path d="M86 36 Q76 24 82 16 Q84 26 92 34 Z" fill="{c}" {SW} stroke-width="3"/>'
def front(c,mood='normal',walk=False,wave=False):
    d=shade(c,.78); dd=shade(c,.66); uid='f'+c[1:]+mood+str(walk)+str(wave)
    s=f'<defs><clipPath id="b{uid}"><path d="{BODY}"/></clipPath><clipPath id="y{uid}"><path d="M64 130 Q70 120 78 127 Q86 116 94 125 Q100 117 106 125 Q114 116 122 127 Q130 120 136 130 C146 160 140 198 100 202 C60 198 54 160 64 130 Z"/></clipPath></defs>'
    s+='<ellipse cx="100" cy="222" rx="60" ry="9" fill="#000" opacity=".14"/>'
    s+=f'<path d="M60 186 L42 206 L68 197 Z" fill="{dd}" {SW} stroke-width="3"/><path d="M140 186 L158 206 L132 197 Z" fill="{dd}" {SW} stroke-width="3"/>'
    s+= foot(0,-9 if walk else 0, -10 if walk else 0) + mirror(foot())
    s+=f'<path d="{BODY}" fill="{c}" {SW} stroke-width="4"/>'
    s+=f'<g clip-path="url(#b{uid})"><path d="M132 26 C172 60 174 182 118 216 L214 216 L214 16 Z" fill="{d}"/><path d="M40 196 Q100 226 160 196 L160 230 L40 230 Z" fill="{dd}" opacity=".5"/></g>'
    s+=f'<path d="{BODY}" fill="none" {SW} stroke-width="4"/>'
    s+='<path d="M64 60 C68 44 80 36 94 33 C82 41 75 50 73 63 Z" fill="#fff" opacity=".55"/>'
    s+=tuft(c)
    belly="M64 130 Q70 120 78 127 Q86 116 94 125 Q100 117 106 125 Q114 116 122 127 Q130 120 136 130 C146 160 140 198 100 202 C60 198 54 160 64 130 Z"
    s+=f'<path d="{belly}" fill="{CR}"/><g clip-path="url(#y{uid})"><path d="M118 120 C150 140 150 200 104 206 L150 206 L150 120 Z" fill="{CRS}"/></g><path d="{belly}" fill="none" {SW} stroke-width="3"/>'
    s+=f'<path d="M86 150 q5 5 10 0 M104 160 q5 5 10 0 M88 174 q5 5 10 0 M110 182 q5 5 10 0" fill="none" stroke="#CDB58A" stroke-width="2.5" stroke-linecap="round"/>'
    s+= (wing(c,d,115) if wave else wing(c,d,8 if walk else 0)) + mirror(wing(c,dd,-8 if walk else 0))
    s+=f'<path d="M58 76 C56 56 76 46 100 54 C124 46 144 56 142 76 C144 98 124 110 100 110 C76 110 56 98 58 76 Z" fill="{CR}" {SW} stroke-width="3"/>'
    s+=eye(82,78,mood)+eye(118,78,mood)+cheek(68,98)+cheek(132,98)
    s+=f'<path d="M80 89 Q100 80 120 89 L113 117 Q100 128 87 117 Z" fill="{BEAK}" {SW} stroke-width="3"/>'
    s+=f'<path d="M81 90 Q100 81 119 90 L117 98 Q100 91 83 98 Z" fill="{BAND}"/><path d="M85 106 Q100 99 115 106 L113 112 Q100 106 87 112 Z" fill="{STRIPE}"/>'
    s+=f'<path d="M101 99 L106 116" stroke="{BEAKS}" stroke-width="2"/><path d="M80 89 Q100 80 120 89 L113 117 Q100 128 87 117 Z" fill="none" {SW} stroke-width="3"/><path d="M88 116 Q100 122 112 116" fill="none" stroke="{OL}" stroke-width="2.5"/>'
    return s
SBODY="M96 26 C128 26 148 58 146 96 C150 120 158 150 152 176 C146 200 124 212 96 210 C56 208 40 180 44 140 C46 116 52 104 52 90 C52 54 66 26 96 26 Z"
def side(c):
    d=shade(c,.78); dd=shade(c,.66); uid='s'+c[1:]
    s=f'<defs><clipPath id="b{uid}"><path d="{SBODY}"/></clipPath></defs><ellipse cx="100" cy="222" rx="58" ry="9" fill="#000" opacity=".14"/>'
    s+=f'<path d="M52 176 L24 190 L52 196 Z" fill="{dd}" {SW} stroke-width="3"/>'
    s+=f'<g transform="translate(14,0)">{foot()}</g>'
    s+=f'<path d="{SBODY}" fill="{c}"/><g clip-path="url(#b{uid})"><path d="M40 60 C30 120 50 200 100 216 L20 216 L20 40 Z" fill="{d}"/></g><path d="{SBODY}" fill="none" {SW} stroke-width="4"/>'
    s+='<path d="M70 56 C74 42 84 34 96 32 C86 40 80 48 78 60 Z" fill="#fff" opacity=".55"/>'+tuft(c)
    s+=f'<path d="M116 118 C142 124 152 162 142 190 C134 206 112 208 102 198 C114 172 114 142 116 118 Z" fill="{CR}" {SW} stroke-width="3"/><path d="M122 150 q4 5 9 0 M118 172 q4 5 9 0" fill="none" stroke="#CDB58A" stroke-width="2.5" stroke-linecap="round"/>'
    s+=f'<g transform="translate(34,0)">{foot(0,0,-6)}</g>'
    s+=f'<path d="M104 58 C110 44 136 44 142 64 C148 86 134 102 116 100 C104 98 98 76 104 58 Z" fill="{CR}" {SW} stroke-width="3"/>'
    s+=f'<ellipse cx="124" cy="72" rx="9" ry="12.5" fill="#fff" {SW} stroke-width="2.5"/><circle cx="127" cy="74" r="6.3" fill="#5A3A22"/><circle cx="127" cy="74" r="3.4" fill="#120B08"/><circle cx="129" cy="70.5" r="2.3" fill="#fff"/><path d="M113 66 Q124 56 135 66" fill="none" stroke="{OL}" stroke-width="3.5"/><path d="M112 52 Q123 46 134 52" fill="none" stroke="{OL}" stroke-width="4" stroke-linecap="round"/>'
    s+=cheek(114,92)
    s+=f'<path d="M138 72 L180 91 L140 106 Q133 89 138 72 Z" fill="{BEAK}" {SW} stroke-width="3"/><path d="M139 73 Q134 89 141 105 L149 102 Q144 89 147 76 Z" fill="{BAND}"/><path d="M157 80 L163 83 L163 98 L157 100 Q154 90 157 80 Z" fill="{STRIPE}"/><path d="M138 72 L180 91 L140 106 Q133 89 138 72 Z" fill="none" {SW} stroke-width="3"/><path d="M141 97 L174 93" stroke="{OL}" stroke-width="2.5"/>'
    s+=f'<path d="M76 104 C98 110 110 140 102 174 L94 165 L89 176 L81 163 L74 170 C62 146 62 120 76 104 Z" fill="{d}" {SW} stroke-width="3.5"/><path d="M80 126 Q88 140 86 156" fill="none" stroke="{OL}" stroke-opacity=".45" stroke-width="2"/>'
    return s
def back(c):
    d=shade(c,.78); dd=shade(c,.66); uid='k'+c[1:]
    s=f'<defs><clipPath id="b{uid}"><path d="{BODY}"/></clipPath></defs><ellipse cx="100" cy="222" rx="60" ry="9" fill="#000" opacity=".14"/>'
    s+=foot()+mirror(foot())
    s+=f'<path d="{BODY}" fill="{c}"/><g clip-path="url(#b{uid})"><path d="M132 26 C172 60 174 182 118 216 L214 216 L214 16 Z" fill="{d}"/></g><path d="{BODY}" fill="none" {SW} stroke-width="4"/>'
    s+='<path d="M64 60 C68 44 80 36 94 33 C82 41 75 50 73 63 Z" fill="#fff" opacity=".45"/>'+tuft(c)
    s+=f'<path d="M80 120 q10 8 20 0 q10 8 20 0 M86 146 q7 6 14 0 q7 6 14 0" fill="none" stroke="{dd}" stroke-width="3" stroke-linecap="round"/>'
    s+=f'<path d="M80 196 L100 222 L120 196 Q100 206 80 196 Z" fill="{dd}" {SW} stroke-width="3"/>'
    s+=wing(c,d)+mirror(wing(c,dd))
    return s
IT={
'beanie':f'<path d="M54 64 C52 20 148 20 146 64 Z" fill="#2FA36B" {SW} stroke-width="3.5"/><path d="M72 30 L74 62 M88 24 L89 62 M104 23 L104 62 M120 26 L120 62 M134 34 L132 62" stroke="#1F7A4E" stroke-width="2.5"/><rect x="50" y="58" width="100" height="18" rx="8" fill="#F3EFE6" {SW} stroke-width="3.5"/><path d="M60 62 v10 M70 62 v10 M80 62 v10 M90 62 v10 M100 62 v10 M110 62 v10 M120 62 v10 M130 62 v10 M140 62 v10" stroke="#CFC6B4" stroke-width="2"/><circle cx="100" cy="16" r="13" fill="#F3EFE6" {SW} stroke-width="3.5"/><path d="M94 12 l4 4 M102 9 l3 5 M95 20 l5 1" stroke="#CFC6B4" stroke-width="2"/>',
'scarf':f'<path d="M50 112 Q100 134 150 112 L152 128 Q100 150 48 128 Z" fill="#D93B45" {SW} stroke-width="3.5"/><path d="M66 120 L64 136 M84 125 L83 141 M116 125 L117 141 M134 120 L136 136" stroke="#F6E7C8" stroke-width="5"/><path d="M118 130 L130 132 L126 182 L112 180 Z" fill="#D93B45" {SW} stroke-width="3.5"/><path d="M114 160 L127 162 M113 170 L126 172" stroke="#F6E7C8" stroke-width="5"/><path d="M112 180 l-2 8 M116 181 l-1 8 M120 181 l0 8 M124 182 l1 8" stroke="{OL}" stroke-width="2.5"/>',
'glasses':f'<circle cx="82" cy="78" r="16" fill="#BFE6FF" fill-opacity=".25" stroke="#5B3A1E" stroke-width="4.5"/><circle cx="118" cy="78" r="16" fill="#BFE6FF" fill-opacity=".25" stroke="#5B3A1E" stroke-width="4.5"/><path d="M98 76 Q100 72 102 76" fill="none" stroke="#5B3A1E" stroke-width="4"/><path d="M72 70 l6 -5 M108 70 l6 -5" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
'boots':f'<path d="M50 200 C50 190 58 186 74 188 C86 188 94 194 94 206 L94 222 L48 222 Z" fill="#7A4A2A" {SW} stroke-width="3.5"/><path d="M150 200 C150 190 142 186 126 188 C114 188 106 194 106 206 L106 222 L152 222 Z" fill="#7A4A2A" {SW} stroke-width="3.5"/><path d="M48 214 h46 M106 214 h46" stroke="#3E2516" stroke-width="5"/><path d="M60 196 l12 6 M62 202 l12 -6 M140 196 l-12 6 M138 202 l-12 -6" stroke="#F3E3C3" stroke-width="2.5"/>',
}
