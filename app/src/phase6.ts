// Live ops (player side): moderator session commands, announcements, maintenance, closed rooms.
import { features } from './features';
import type { Game } from './game';
import { h, ui, modal, toast } from './ui/dom';
import { rpc, sb } from './supabase';
import { store } from './state';
import { ROOM_DATA } from './world/WorldScene';

let closed = new Set<string>();
let banner: HTMLElement | null = null;
function showBanner(text: string) {
  banner?.remove();
  banner = h('div', { style: { position: 'absolute', top: '62px', left: '50%', transform: 'translateX(-50%)', background: '#1E3A5F', color: '#fff', fontWeight: '800', padding: '8px 16px', borderRadius: '14px', maxWidth: '80vw', textAlign: 'center', zIndex: '20' } },
    '📣 ', text, h('button', { style: { marginLeft: '10px', background: 'none', border: '0', color: '#fff', fontWeight: '800', cursor: 'pointer' }, onclick: () => banner?.remove() }, '✕'));
  ui.append(banner);
}
function maintenanceScreen(text: string) {
  ui.replaceChildren(h('div', { class: 'screen' }, h('div', { class: 'panel', style: { maxWidth: '460px', textAlign: 'center' } }, h('div', { style: { fontSize: '54px' } }, '🛠'),
    h('h2', {}, 'Snowfall is having a quick tune-up'), h('p', {}, text), h('p', { class: 'hint' }, 'You can come back in a little while.'), h('button', { class: 'btn y', onclick: () => location.reload() }, 'Try again'))));
}

features.init.push(async (g: Game) => {
  const me = store.me!.id;
  const s = await rpc<any>('get_live_status').catch(() => null);
  if (s) {
    closed = new Set(s.closed_rooms);
    if (s.maintenance && !s.is_staff) return maintenanceScreen(s.announcements.find((a: any) => a.kind === 'maintenance')?.message ?? '');
    const b = s.announcements.find((a: any) => a.kind === 'banner'); if (b) showBanner(b.message);
    if (closed.has(store.room)) g.goRoom('town_square');
  }
  // block travel into closed rooms
  const go = g.goRoom.bind(g);
  g.goRoom = async (id: string, spawn?: number[]) => { if (closed.has(id) && id !== 'town_square') { toast(`${ROOM_DATA[id]?.name ?? 'That room'} is closed right now.`); return; } return go(id, spawn); };

  sb.channel(`cmd:${me}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'session_commands', filter: `user_id=eq.${me}` }, async (p: any) => {
    const c = p.new;
    if (c.kind === 'move_room') { await go(c.room_id || 'town_square'); toast(`A moderator moved you to ${ROOM_DATA[c.room_id]?.name ?? 'Town Square'}.`, 4000); }
    if (c.kind === 'message') modal(h('div', { style: { maxWidth: '420px', textAlign: 'center' } }, h('div', { style: { fontSize: '40px' } }, '⭐'), h('h2', {}, 'Message from a moderator'), h('p', { style: { fontWeight: '700' } }, c.message)));
    if (c.kind === 'disconnect') { await sb.auth.signOut().catch(() => {}); ui.replaceChildren(h('div', { class: 'screen' }, h('div', { class: 'panel', style: { maxWidth: '420px' } }, h('h2', {}, 'You were disconnected'), h('p', {}, c.message || 'A moderator ended your session.'), h('button', { class: 'btn y', onclick: () => location.reload() }, 'OK')))); }
  }).subscribe();

  sb.channel('announcements').on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, async (p: any) => {
    const a = p.new;
    const st = await rpc<any>('get_live_status').catch(() => null);
    if (st) closed = new Set(st.closed_rooms);
    if (!a?.active) { if (a?.kind === 'banner') banner?.remove(); return; }
    if (a.kind === 'banner') showBanner(a.message);
    if (a.kind === 'maintenance' && st && !st.is_staff) { await g.net.leave(); maintenanceScreen(a.message); }
    if (a.kind === 'room_closed' && a.room_id === store.room) { await go('town_square'); toast(`${ROOM_DATA[a.room_id]?.name} just closed: ${a.message}`, 4500); }
  }).subscribe();
});
