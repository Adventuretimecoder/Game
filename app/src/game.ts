import Phaser from 'phaser';
import { WorldScene, ROOM_DATA, Hotspot } from './world/WorldScene';
import { RoomNet, Look } from './net/roomNet';
import { store } from './state';
import { rpc, sb } from './supabase';
import { h, ui, toast, modal, errMsg, pipLayers } from './ui/dom';
import { openAvatarEditor } from './ui/avatar';
import { features } from './features';

const QUICK = ['Hi!', 'Want to be friends?', 'Cool outfit!', 'Follow me!', 'Want to trade?', "Let's go to the Dock!", 'Brb', 'Bye!'];
const EMOTES = ['👋', '😄', '😂', '😮', '😢', '❤️', '⭐', '❄️', '💃', '🎉', '🐟', '☕'];

export class Game {
  scene!: WorldScene; net!: RoomNet; names = new Map<string, string>();
  roomPill = h('span', { class: 'h' }); countEl = h('span', { class: 'hint' }); coinsEl = h('span', { class: 'h' });
  log = h('div', { class: 'chatlog', style: { display: 'none' } });
  input = h('input', { placeholder: 'Say something…', maxLength: 120, enterKeyHint: 'send' });
  menu: HTMLElement | null = null;
  recent: { id: number; user_id: string; body: string; created_at: string }[] = [];

  async start() {
    const me = store.me!;
    this.names.set(me.id, me.username);
    this.net = new RoomNet(me.id, {
      onJoin: (id, x, y) => this.spawnOther(id, x, y),
      onLeave: (id) => this.scene.removePip(id),
      onMove: (id, x, y) => this.scene.pip(id)?.walkTo(x, y),
      onEmote: (id, e) => this.showEmote(id, e),
      onLook: async (id) => { const [l] = await RoomNet.looks([id]); const p = this.scene.pip(id); if (l && p) p.setLook(l.color, l.items); },
      onChat: (m) => { this.remember(m); this.showChat(m.user_id, m.body); },
      onCount: (n) => { this.countEl.textContent = `${n} / ${ROOM_DATA[store.room].capacity}`; },
    });
    await Promise.all(['800 15px Nunito', '700 16px Nunito'].map((f) => document.fonts.load(f))).catch(() => {});
    await new Promise<void>((ready) => {
      const scene = new WorldScene();
      scene.hooks = {
        ready: () => ready(),
        onMoveStart: (x, y) => this.net.move(x, y),
        onMoveEnd: (x, y) => this.net.settle(x, y),
        onHotspot: (hs) => this.hotspot(hs),
        onPlayerTap: (id) => features.playerCard?.(this, id),
      };
      this.scene = scene;
      new Phaser.Game({ type: Phaser.AUTO, parent: 'game', width: 1280, height: 720, backgroundColor: '#1E3A5F',
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH }, scene: [scene], input: { activePointers: 2 } });
    });
    this.buildHud();
    const start = me.restrictions.length ? 'town_square' : (((await sb.from('profiles').select('last_room').eq('id', me.id).single()).data?.last_room as string) || 'town_square');
    await this.goRoom(ROOM_DATA[start] ? start : 'town_square');
    store.on(() => { this.coinsEl.textContent = (store.me?.coins ?? 0).toLocaleString(); });
    store.emit();
  }

  async goRoom(id: string, spawn?: number[]): Promise<void> {
    store.room = id;
    const me = store.me!;
    if (!this.scene.pip(me.id)) {
      await store.refreshInventory();
      this.scene.addPip(me.id, me.username, 640, 600, me.color, store.equippedItemIds(), true);
    }
    const [x, y] = this.scene.loadRoom(id, spawn);
    this.roomPill.textContent = ROOM_DATA[id].name;
    this.log.replaceChildren(); this.recent = [];
    rpc('set_last_room', { p_room: id }).catch(() => {});
    await this.net.join(id, x, y);
    const n = Number(this.countEl.textContent?.split('/')[0] ?? 0);
    if (n > ROOM_DATA[id].capacity && id !== 'town_square') { toast('That room is full right now.'); return this.goRoom('town_square'); }
    try {
      const msgs = await rpc<any[]>('get_room_chat', { p_room: id });
      msgs.reverse().forEach((m) => { this.remember(m); this.addLog(m.username, m.body); });
    } catch { /* chat history is optional */ }
  }

  async spawnOther(id: string, x: number, y: number) {
    const [l] = await RoomNet.looks([id]);
    if (!l) return;
    if (features.isBlocked?.(id)) return;
    this.names.set(id, l.username);
    this.scene.addPip(id, l.username, x, y, l.color, l.items);
  }

  hotspot(hs: Hotspot) {
    if (hs.action === 'door' && hs.to) return this.goRoom(hs.to, hs.spawn);
    if (hs.action === 'shop') return features.shop ? features.shop(this, hs.shop!) : toast('The shop opens soon!');
    if (hs.action === 'game') return features.game ? features.game(this, hs.game!) : toast(`${hs.label} opens soon!`);
    if (hs.action === 'info') return toast(hs.text ?? hs.label);
  }

  showChat(uid: string, body: string) {
    if (features.isBlocked?.(uid)) return;
    this.scene.pip(uid)?.say(body);
    this.addLog(this.names.get(uid) ?? '?', body);
  }
  remember(m: { id: number; user_id: string; body: string; created_at: string }) { this.recent.push(m); if (this.recent.length > 80) this.recent.shift(); }
  addLog(name: string, body: string) {
    this.log.append(h('div', {}, h('b', {}, name + ': '), body));
    while (this.log.childElementCount > 60) this.log.firstChild?.remove();
    this.log.scrollTop = this.log.scrollHeight;
  }
  async send(text: string) {
    const t = text.trim(); if (!t) return;
    try { await rpc('send_chat', { p_room: store.room, p_body: t }); this.input.value = ''; }
    catch (e) { toast(errMsg(e)); }
  }
  showEmote(id: string, e: string) {
    const p = this.scene.pip(id); if (!p) return;
    if (e === '👋') p.doPose('wave'); else if (['😄', '😂', '💃', '🎉', '❤️'].includes(e)) p.doPose('happy');
    p.emoji(e);
  }

  toggleMenu(el: HTMLElement, anchor: HTMLElement) {
    const open = this.menu === el;
    this.menu?.remove(); this.menu = null;
    if (open) return;
    const r = anchor.getBoundingClientRect();
    el.style.left = Math.max(8, Math.min(window.innerWidth - 220, r.left - 60)) + 'px';
    ui.append(el); this.menu = el;
  }

  openMap() {
    const grid = h('div', { class: 'rooms' });
    for (const [id, r] of Object.entries(ROOM_DATA)) grid.append(h('div', { class: 'roomcard' + (id === store.room ? ' here' : ''), onclick: () => { close(); if (id !== store.room) this.goRoom(id); } },
      h('img', { src: `assets/rooms/${r.bg}.svg`, alt: r.name }), h('div', {}, r.name, id === store.room ? h('span', { class: 'hint' }, 'You are here') : '')));
    const close = modal(h('div', {}, h('h2', {}, 'Snowfall Island'), grid));
  }

  buildHud() {
    const top = h('div', { class: 'top' },
      h('div', { class: 'pill' }, '🗺', this.roomPill, this.countEl),
      h('div', { class: 'sp' }),
      h('div', { class: 'pill', title: 'Snow Coins' }, '🪙', this.coinsEl),
      ...features.topButtons.map((f) => f(this)),
      h('button', { class: 'btn iconbtn', 'aria-label': 'Account', onclick: () => this.account() }, '⚙'));
    const sendBtn = h('button', { class: 'btn y iconbtn', 'aria-label': 'Send', onclick: () => this.send(this.input.value) }, '➤');
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.send(this.input.value); });
    const quickBtn: HTMLButtonElement = h('button', { class: 'btn iconbtn', 'aria-label': 'Quick chat', onclick: () => this.toggleMenu(
      h('div', { class: 'menu' }, ...QUICK.map((q) => h('button', { onclick: () => { this.menu?.remove(); this.menu = null; this.send(q); } }, q))), quickBtn) }, '💬');
    const emoteBtn: HTMLButtonElement = h('button', { class: 'btn iconbtn', 'aria-label': 'Emotes', onclick: () => this.toggleMenu(
      h('div', { class: 'menu emotes' }, ...EMOTES.map((e) => h('button', { onclick: () => { this.menu?.remove(); this.menu = null; this.net.emote(e); this.showEmote(store.me!.id, e); } }, e))), emoteBtn) }, '😊');
    const logBtn = h('button', { class: 'btn iconbtn', 'aria-label': 'Chat history', onclick: () => { this.log.style.display = this.log.style.display === 'none' ? 'block' : 'none'; } }, '📜');
    const bottom = h('div', { class: 'bottom' },
      h('div', { class: 'chatbox' }, this.input), sendBtn, quickBtn, emoteBtn, logBtn,
      h('button', { class: 'btn iconbtn', 'aria-label': 'Wardrobe', onclick: () => openAvatarEditor(() => this.refreshMyLook()) }, '👕'),
      ...features.bottomButtons.map((f) => f(this)),
      h('button', { class: 'btn iconbtn', 'aria-label': 'Map', onclick: () => this.openMap() }, '🗺'));
    ui.append(top, bottom, this.log);
  }

  async refreshMyLook() {
    await store.refreshInventory();
    const me = store.me!;
    this.scene.pip(me.id)?.setLook(me.color, store.equippedItemIds());
    this.net.look();
  }

  account() {
    const me = store.me!;
    modal(h('div', { style: { minWidth: '300px' } }, h('h2', {}, 'My account'),
      h('div', { class: 'row' }, pipLayers(me.color, store.equippedItemIds()),
        h('div', {}, h('div', { class: 'h', style: { fontSize: '20px' } }, me.username), h('div', { class: 'hint' }, `Pip since ${new Date(me.created_at).toLocaleDateString()}`),
          h('div', { class: 'hint' }, `${me.coins.toLocaleString()} Snow Coins`))),
      ...features.accountExtras.map((f) => f(this)),
      h('div', { class: 'row', style: { marginTop: '12px' } }, h('button', { class: 'btn', onclick: async () => { await this.net.leave(); await sb.auth.signOut(); location.reload(); } }, 'Log out'))));
  }
}
