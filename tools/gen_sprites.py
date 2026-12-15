"""Generates all Pip + item sprite SVGs into app/public/assets. Run: python3 tools/gen_sprites.py"""
import os,sys
sys.path.insert(0,os.path.dirname(__file__))
import importlib.util
spec=importlib.util.spec_from_file_location('pipart',os.path.join(os.path.dirname(__file__),'pipart.py'));P=importlib.util.module_from_spec(spec);spec.loader.exec_module(P)
OUT=os.path.join(os.path.dirname(__file__),'..','app','public','assets')
os.makedirs(OUT+'/pips',exist_ok=True);os.makedirs(OUT+'/items',exist_ok=True)
COLORS={'sky':'#3B82F6','berry':'#E5484D','mint':'#22C55E','sunny':'#F5C518','grape':'#8B5CF6','bubblegum':'#F472B6','tangerine':'#F97316','lagoon':'#14B8A6','midnight':'#3A3D5C','cocoa':'#8B5E3C'}
def svg(inner): return f'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="240" viewBox="0 0 200 240">{inner}</svg>'
def walkside(c):
    s=P.side(c)
    return s.replace('<g transform="translate(34,0)">','<g transform="translate(40,-8)">',1)
for k,c in COLORS.items():
    files={'front':P.front(c),'front_walk':P.front(c,walk=True),'back':P.back(c),'side':P.side(c),'side_walk':walkside(c),'wave':P.front(c,wave=True),'happy':P.front(c,'happy')}
    for n,s in files.items(): open(f'{OUT}/pips/{k}_{n}.svg','w').write(svg(s))
SW=P.SW; OL=P.OL
base=P.IT
crown=f'<path d="M62 54 L70 18 L86 40 L100 8 L114 40 L130 18 L138 54 Z" fill="#FFD23F" {SW} stroke-width="3.5"/><rect x="60" y="50" width="80" height="12" rx="4" fill="#F5B700" {SW} stroke-width="3.5"/><circle cx="100" cy="36" r="5" fill="#E5484D" {SW} stroke-width="2"/><circle cx="80" cy="56" r="3" fill="#3B82F6"/><circle cx="120" cy="56" r="3" fill="#22C55E"/><path d="M76 26 l6 10" stroke="#fff" stroke-width="3" stroke-linecap="round"/>'
phones=f'<path d="M50 84 Q100 -6 150 84" fill="none" stroke="#3A3A4A" stroke-width="9" stroke-linecap="round"/><path d="M50 84 Q100 -6 150 84" fill="none" stroke="{OL}" stroke-width="2"/><rect x="36" y="72" width="22" height="34" rx="9" fill="#7C3AED" {SW} stroke-width="3.5"/><rect x="142" y="72" width="22" height="34" rx="9" fill="#7C3AED" {SW} stroke-width="3.5"/>'
flowers=f'<path d="M56 56 Q100 34 144 56" fill="none" stroke="#3FA34D" stroke-width="5"/>'+''.join(f'<g transform="translate({x},{y})"><circle r="9" fill="{col}" {SW} stroke-width="2.5"/><circle r="3.5" fill="#FFE27A"/></g>' for x,y,col in [(60,54,'#FF7AB6'),(80,42,'#7CC8FF'),(100,38,'#FFD23F'),(120,42,'#7CC8FF'),(140,54,'#FF7AB6')])
partyhat=f'<path d="M78 56 L100 -2 L122 56 Z" fill="#8B5CF6" {SW} stroke-width="3.5"/><path d="M86 36 L114 36 M82 48 L118 48 M92 22 L108 22" stroke="#FFD23F" stroke-width="5"/><circle cx="100" cy="-2" r="7" fill="#F472B6" {SW} stroke-width="2.5"/>'
bow=f'<path d="M100 124 L72 110 L72 140 Z M100 124 L128 110 L128 140 Z" fill="#8B5CF6" {SW} stroke-width="3"/><circle cx="100" cy="124" r="7" fill="#6D4BC4" {SW} stroke-width="2.5"/>'
ITEMS={
 'beanie_green':('head',base['beanie']),
 'beanie_blue':('head',base['beanie'].replace('#2FA36B','#3B6FD8').replace('#1F7A4E','#2A4FA0')),
 'beanie_red':('head',base['beanie'].replace('#2FA36B','#D93B45').replace('#1F7A4E','#A8262F')),
 'crown_gold':('head',crown),'crown_silver':('head',crown.replace('#FFD23F','#D5DCE4').replace('#F5B700','#AAB4C0')),
 'flower_crown':('head',flowers),'party_hat':('head',partyhat),'headphones':('head',phones),
 'glasses_round':('face',base['glasses']),
 'scarf_red':('neck',base['scarf']),'scarf_green':('neck',base['scarf'].replace('#D93B45','#2F7D5B')),'bow_tie':('neck',bow),
 'boots_brown':('feet',base['boots']),'boots_blue':('feet',base['boots'].replace('#7A4A2A','#2F5DA8').replace('#3E2516','#1C3A6E')),
}
for k,(slot,art) in ITEMS.items():
    open(f'{OUT}/items/{k}.svg','w').write(svg(art))
    side=f'<g transform="translate(6,-4)">{art}</g>' if slot in('head',) else (art if slot=='feet' else '')
    open(f'{OUT}/items/{k}_side.svg','w').write(svg(side))
    back=art if slot in ('head','feet') else (f'<path d="M50 112 Q100 134 150 112 L152 128 Q100 150 48 128 Z" fill="#D93B45" {SW} stroke-width="3.5"/>'.replace('#D93B45','#2F7D5B' if 'green' in k else '#D93B45') if k.startswith('scarf') else '')
    open(f'{OUT}/items/{k}_back.svg','w').write(svg(back))
print(len(COLORS)*7,'pip sprites,',len(ITEMS),'items')
