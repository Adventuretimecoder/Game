// Phase 5 (player side): live events.
import { features } from './features';
import type { Game } from './game';
import { h, modal, toast, errMsg } from './ui/dom';
import { rpc } from './supabase';
import { store } from './state';
import { ROOM_DATA } from './world/WorldScene';

features.topButtons.unshift((g: Game) => {
  const b = h('button', { class: 'btn iconbtn y', 'aria-label': 'Events', style: { display: 'none' } }, '🎉');
  const check = async () => { try { const ev = await rpc<any[]>('get_active_events'); b.style.display = ev.length ? '' : 'none'; return ev; } catch { return []; } };
  b.onclick = async () => {
    const ev = await check();
    const close = modal(h('div', { style: { width: 'min(520px, 88vw)' } }, h('h2', {}, 'Events on Snowfall Island'), ...ev.map((e) => h('div', { style: { padding: '10px 12px', margin: '8px 0', borderRadius: '14px', background: '#FFF4CC' } },
      h('b', { class: 'h', style: { fontSize: '18px' } }, e.name), h('div', { style: { fontWeight: '700' } }, e.description),
      h('div', { class: 'hint' }, `Ends ${new Date(e.ends_at).toLocaleString()}${e.room_id ? ` · at ${ROOM_DATA[e.room_id]?.name ?? e.room_id}` : ''} · reward: ${[e.reward_coins ? `${e.reward_coins} coins` : '', e.reward_item ?? ''].filter(Boolean).join(' + ') || 'fun!'}`),
      h('div', { class: 'row', style: { marginTop: '6px' } },
        e.room_id && e.room_id !== store.room ? h('button', { class: 'btn', onclick: () => { close(); g.goRoom(e.room_id); } }, 'Go there') : null,
        e.claimed ? h('span', { class: 'pill' }, '✓ Claimed') : h('button', { class: 'btn y', onclick: async () => { try { const r = await rpc<any>('claim_event_reward', { p_event: e.id }); await store.refreshMe(); toast(`Reward claimed! ${r.coins ? '+' + r.coins + ' coins ' : ''}${r.item ? '+ new item!' : ''}`); close(); } catch (x) { toast(errMsg(x)); } } }, 'Claim reward'))))));
  };
  check(); setInterval(check, 120000);
  return b;
});
