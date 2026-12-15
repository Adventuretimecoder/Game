import Phaser from 'phaser';
import ROOMS from './rooms.json';
import { COLORS, ITEM_ART, itemSlotOrder } from '../state';

export type Room = { name: string; bg: string; capacity: number; walk: number[][]; spawn: number[]; hotspots: Hotspot[] };
export type Hotspot = { id: string; label: string; x: number; y: number; w: number; h: number; action: string; to?: string; spawn?: number[]; text?: string; shop?: string; game?: string };
export const ROOM_DATA = ROOMS as unknown as Record<string, Room>;

const VIEWS = ['front', 'front_walk', 'back', 'side', 'side_walk', 'wave', 'happy'];
const PIP_W = 100, PIP_H = 120, SPEED = 260;

class Pip {
  c: Phaser.GameObjects.Container; body: Phaser.GameObjects.Image; layers: Phaser.GameObjects.Image[] = [];
  tag: Phaser.GameObjects.Container; bubble?: Phaser.GameObjects.Container; bubbleT?: Phaser.Time.TimerEvent;
  color = 'sky'; items: string[] = []; view = 'front'; flip = false; moving = false; walkT = 0; frame = 0; pose = ''; poseT = 0;
  tween?: Phaser.Tweens.Tween;
  constructor(public scene: Phaser.Scene, public id: string, public name: string, x: number, y: number, isMe: boolean) {
    this.c = scene.add.container(x, y);
    const shadow = scene.add.ellipse(0, -4, 64, 14, 0x1e3a5f, 0.18);
    this.body = scene.add.image(0, 0, 'pip_sky_front').setOrigin(0.5, 0.94);
    const label = scene.add.text(0, 0, name, { fontFamily: 'Nunito', fontStyle: '800', fontSize: '15px', color: isMe ? '#ffffff' : '#1E3A5F' }).setOrigin(0.5);
    const bg = scene.add.graphics();
    const w = label.width + 18;
    bg.fillStyle(isMe ? 0x3b82f6 : 0xffffff, 1).fillRoundedRect(-w / 2, -12, w, 24, 12);
    if (!isMe) bg.lineStyle(2.5, 0x1e3a5f).strokeRoundedRect(-w / 2, -12, w, 24, 12);
    this.tag = scene.add.container(0, 18, [bg, label]);
    this.c.add([shadow, this.body, this.tag]);
    this.c.setSize(PIP_W, PIP_H).setInteractive(new Phaser.Geom.Rectangle(-PIP_W / 2, -PIP_H, PIP_W, PIP_H), Phaser.Geom.Rectangle.Contains);
  }
  setLook(color: string, items: string[]) {
    this.color = COLORS[color] ? color : 'sky';
    this.items = items.filter((i) => ITEM_ART.includes(i)).sort((a, b) => itemSlotOrder(a) - itemSlotOrder(b));
    this.layers.forEach((l) => l.destroy());
    this.layers = this.items.map((i) => this.scene.add.image(0, 0, `item_${i}_front`).setOrigin(0.5, 0.94));
    this.c.addAt(this.layers, 2);
    this.render();
  }
  render() {
    const base = this.pose || (this.moving && this.frame ? (this.view === 'side' ? 'side_walk' : this.view === 'front' ? 'front_walk' : this.view) : this.view);
    this.body.setTexture(`pip_${this.color}_${base}`).setFlipX(this.flip);
    const itemView = base.startsWith('side') ? 'side' : base === 'back' ? 'back' : 'front';
    this.layers.forEach((l, idx) => l.setTexture(`item_${this.items[idx]}_${itemView}`).setFlipX(this.flip));
    this.body.y = this.moving && this.view === 'back' && this.frame ? -3 : 0;
  }
  walkTo(x: number, y: number, onDone?: () => void) {
    const dx = x - this.c.x, dy = y - this.c.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) { onDone?.(); return; }
    this.pose = '';
    if (Math.abs(dx) > Math.abs(dy) * 0.7) { this.view = 'side'; this.flip = dx < 0; } else { this.view = dy < 0 ? 'back' : 'front'; this.flip = false; }
    this.moving = true; this.tween?.stop();
    this.tween = this.scene.tweens.add({ targets: this.c, x, y, duration: (dist / SPEED) * 1000, ease: 'Linear',
      onUpdate: () => this.c.setDepth(this.c.y),
      onComplete: () => { this.moving = false; this.view = 'front'; this.flip = false; this.render(); onDone?.(); } });
  }
  tick(dt: number) {
    if (this.moving) { this.walkT += dt; if (this.walkT > 150) { this.walkT = 0; this.frame ^= 1; this.render(); } }
    if (this.pose && (this.poseT -= dt) <= 0) { this.pose = ''; this.render(); }
  }
  doPose(p: string, ms = 2200) { if (this.moving) return; this.pose = p; this.poseT = ms; this.render(); }
  say(text: string) {
    this.bubble?.destroy(); this.bubbleT?.remove();
    const t = this.scene.add.text(0, 0, text, { fontFamily: 'Nunito', fontStyle: '700', fontSize: '16px', color: '#1E3A5F', wordWrap: { width: 220 }, align: 'center' }).setOrigin(0.5);
    const w = Math.max(60, t.width + 26), hh = t.height + 16;
    const g = this.scene.add.graphics();
    g.fillStyle(0xffffff).fillRoundedRect(-w / 2, -hh / 2, w, hh, 14).lineStyle(3, 0x1e3a5f).strokeRoundedRect(-w / 2, -hh / 2, w, hh, 14);
    g.fillStyle(0xffffff).fillTriangle(-8, hh / 2 - 2, 8, hh / 2 - 2, 0, hh / 2 + 10).lineStyle(3, 0x1e3a5f).lineBetween(-8, hh / 2, 0, hh / 2 + 10).lineBetween(8, hh / 2, 0, hh / 2 + 10);
    this.bubble = this.scene.add.container(0, -PIP_H - hh / 2 - 6, [g, t]);
    this.c.add(this.bubble);
    this.bubbleT = this.scene.time.delayedCall(6500, () => { this.bubble?.destroy(); this.bubble = undefined; });
  }
  emoji(e: string) {
    const t = this.scene.add.text(0, -PIP_H - 10, e, { fontSize: '40px' }).setOrigin(0.5);
    this.c.add(t);
    this.scene.tweens.add({ targets: t, y: -PIP_H - 70, alpha: 0, duration: 1800, onComplete: () => t.destroy() });
  }
  destroy() { this.tween?.stop(); this.c.destroy(); }
}

export interface WorldHooks {
  onMoveStart(x: number, y: number): void;
  onMoveEnd(x: number, y: number): void;
  onHotspot(h: Hotspot): void;
  onPlayerTap(id: string): void;
  ready(): void;
}

export class WorldScene extends Phaser.Scene {
  hooks!: WorldHooks;
  room!: Room; roomId = '';
  bg?: Phaser.GameObjects.Image; poly!: Phaser.Geom.Polygon;
  pips = new Map<string, Pip>(); meId = '';
  hotspotObjs: Phaser.GameObjects.GameObject[] = [];
  constructor() { super('world'); }

  preload() {
    const s = this.load;
    s.on('progress', (p: number) => window.dispatchEvent(new CustomEvent('load-progress', { detail: p })));
    for (const color of Object.keys(COLORS)) for (const v of VIEWS) s.svg(`pip_${color}_${v}`, `assets/pips/${color}_${v}.svg`, { width: PIP_W, height: PIP_H });
    for (const it of ITEM_ART) for (const v of ['', '_side', '_back']) s.svg(`item_${it}${v || '_front'}`, `assets/items/${it}${v}.svg`, { width: PIP_W, height: PIP_H });
    for (const r of Object.keys(ROOM_DATA)) s.svg(`room_${r}`, `assets/rooms/${r}.svg`, { width: 1280, height: 720 });
  }
  create() {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length) return;
      const me = this.pips.get(this.meId); if (!me) return;
      const [x, y] = this.clampToWalk(me.c.x, me.c.y, p.worldX, p.worldY);
      this.walkMe(x, y);
    });
    this.hooks.ready();
  }
  update(_: number, dt: number) { this.pips.forEach((p) => p.tick(dt)); }

  loadRoom(id: string, spawn?: number[]) {
    this.roomId = id; this.room = ROOM_DATA[id];
    this.pips.forEach((p, k) => { if (k !== this.meId) { p.destroy(); this.pips.delete(k); } });
    this.bg?.destroy(); this.hotspotObjs.forEach((o) => o.destroy()); this.hotspotObjs = [];
    this.bg = this.add.image(0, 0, `room_${id}`).setOrigin(0).setDepth(-10);
    this.poly = new Phaser.Geom.Polygon(this.room.walk.flat());
    for (const hs of this.room.hotspots) {
      const z = this.add.zone(hs.x + hs.w / 2, hs.y + hs.h / 2, hs.w, hs.h).setInteractive({ useHandCursor: true });
      z.on('pointerdown', () => this.goToHotspot(hs));
      this.hotspotObjs.push(z);
    }
    const me = this.pips.get(this.meId);
    const [sx, sy] = spawn ?? this.room.spawn;
    if (me) { me.tween?.stop(); me.moving = false; me.view = 'front'; me.render(); me.c.setPosition(sx, sy).setDepth(sy); }
    this.cameras.main.fadeIn(250, 30, 58, 95);
    return [sx, sy];
  }
  addPip(id: string, name: string, x: number, y: number, color: string, items: string[], isMe = false) {
    this.pips.get(id)?.destroy();
    const p = new Pip(this, id, name, x, y, isMe);
    p.setLook(color, items); p.c.setDepth(y);
    p.c.on('pointerdown', () => { if (!isMe) this.hooks.onPlayerTap(id); });
    this.pips.set(id, p);
    if (isMe) this.meId = id;
    return p;
  }
  removePip(id: string) { this.pips.get(id)?.destroy(); this.pips.delete(id); }
  pip(id: string) { return this.pips.get(id); }
  walkMe(x: number, y: number, then?: () => void) {
    const me = this.pips.get(this.meId); if (!me) return;
    this.hooks.onMoveStart(x, y);
    me.walkTo(x, y, () => { this.hooks.onMoveEnd(me.c.x, me.c.y); then?.(); });
  }
  goToHotspot(hs: Hotspot) {
    const me = this.pips.get(this.meId); if (!me) return;
    const tx = hs.x + hs.w / 2, ty = Math.min(hs.y + hs.h + 20, 700);
    const [x, y] = this.clampToWalk(me.c.x, me.c.y, tx, ty);
    this.walkMe(x, y, () => this.hooks.onHotspot(hs));
  }
  /** Returns the furthest walkable point on the line from (x0,y0) toward (x1,y1). */
  clampToWalk(x0: number, y0: number, x1: number, y1: number) {
    if (this.poly.contains(x1, y1)) return [x1, y1];
    let lx = x0, ly = y0;
    for (let i = 1; i <= 60; i++) {
      const x = x0 + ((x1 - x0) * i) / 60, y = y0 + ((y1 - y0) * i) / 60;
      if (this.poly.contains(x, y)) { lx = x; ly = y; } else break;
    }
    return [lx, ly];
  }
}
