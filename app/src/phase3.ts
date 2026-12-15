// Phase 3: minigames (Ice Fishing, Sled Race), leaderboards, friends, blocking.
import { features } from './features';
import type { Game } from './game';
import { cardActions } from './phase2';
import { h, modal, toast, errMsg, confirmBox, ui } from './ui/dom';
import { rpc, sb } from './supabase';
import { store, COLORS } from './state';
import { ROOM_DATA } from './world/WorldScene';

// ---------- blocks
const blocked = new Set<string>();
features.isBlocked = (id) => blocked.has(id);
async function loadBlocks() { try { (await rpc<any[]>('get_blocks')).forEach((b) => blocked.add(b.id)); } catch { /* ignore */ } }

cardActions.push((g, id, name, close) => h('button', { class: 'btn', onclick: async () => {
  try { const r = await rpc<string>('friend_request', { p_to: id }); toast(r === 'accepted' ? `You and ${name} are now friends!` : r === 'already' ? 'Already friends!' : 'Friend request sent!'); }
  catch (e) { toast(errMsg(e)); }
} }, '＋ Friend'));
cardActions.push((g, id, name, close) => h('button', { class: 'btn', onclick: async () => {
  if (!(await confirmBox(`Block ${name}?`, 'You will stop seeing their Pip and chat, and they cannot trade or friend you.', 'Block'))) return;
  try { await rpc('block_user', { p_id: id }); blocked.add(id); g.scene.removePip(id); close(); toast(`${name} is blocked.`); } catch (e) { toast(errMsg(e)); }
} }, '🚫 Block'));

// ---------- friends panel
features.bottomButtons.push((g: Game) => h('button', { class: 'btn iconbtn', 'aria-label': 'Friends', onclick: () => openFriends(g) }, '👥'));
async function openFriends(g: Game, tab = 'friends') {
  const body = h('div', { style: { width: 'min(520px, 86vw)', minHeight: '240px' } });
  const close = modal(body);
  const draw = async () => {
    const [list, blocks] = await Promise.all([rpc<any[]>('get_friends'), rpc<any[]>('get_blocks')]);
    const tabs = h('div', { class: 'tabs' }, ...[['friends', `Friends (${list.filter((f) => f.state === 'friend').length})`], ['requests', `Requests (${list.filter((f) => f.state === 'incoming').length})`], ['blocked', 'Blocked']]
      .map(([k, l]) => h('button', { class: 'tab' + (tab === k ? ' on' : ''), onclick: () => { tab = k; draw(); } }, l)));
    const row = (...kids: any[]) => h('div', { class: 'row', style: { justifyContent: 'space-between', padding: '8px 4px', borderBottom: '2px solid #EEF3F9' } }, ...kids);
    const dot = (c: string, on: boolean) => h('span', { style: { display: 'inline-block', width: '14px', height: '14px', borderRadius: '50%', background: COLORS[c], border: `3px solid ${on ? '#22C55E' : '#C9D7E6'}` } });
    let rows: HTMLElement[] = [];
    if (tab === 'friends') rows = list.filter((f) => f.state === 'friend').map((f) => row(h('span', { class: 'row', style: { gap: '8px' } }, dot(f.color, f.online), h('b', {}, f.username),
      h('span', { class: 'hint' }, f.online && f.last_room ? `in ${ROOM_DATA[f.last_room]?.name ?? f.last_room}` : 'offline')),
      h('span', { class: 'row', style: { gap: '6px' } },
        f.online && f.last_room && ROOM_DATA[f.last_room] ? h('button', { class: 'btn y', style: { padding: '4px 10px' }, onclick: () => { close(); g.goRoom(f.last_room); } }, 'Go there') : null,
        h('button', { class: 'btn', style: { padding: '4px 10px' }, onclick: async () => { if (await confirmBox('Remove friend?', `Remove ${f.username} from your friends?`, 'Remove')) { await rpc('friend_remove', { p_other: f.id }); draw(); } } }, 'Remove'))));
    if (tab === 'requests') rows = list.filter((f) => f.state !== 'friend').map((f) => row(h('b', {}, f.username), f.state === 'incoming'
      ? h('span', { class: 'row', style: { gap: '6px' } }, h('button', { class: 'btn y', style: { padding: '4px 10px' }, onclick: async () => { await rpc('friend_respond', { p_from: f.id, p_accept: true }); draw(); } }, 'Accept'),
        h('button', { class: 'btn', style: { padding: '4px 10px' }, onclick: async () => { await rpc('friend_respond', { p_from: f.id, p_accept: false }); draw(); } }, 'Decline'))
      : h('span', { class: 'hint' }, 'Waiting…')));
    if (tab === 'blocked') rows = blocks.map((b) => row(h('b', {}, b.username), h('button', { class: 'btn', style: { padding: '4px 10px' }, onclick: async () => { await rpc('unblock_user', { p_id: b.id }); blocked.delete(b.id); draw(); } }, 'Unblock')));
    body.replaceChildren(h('h2', {}, 'Friends'), tabs, ...(rows.length ? rows : [h('p', { class: 'hint' }, tab === 'friends' ? 'Tap a Pip in the world to add them as a friend!' : 'Nothing here.')]));
  };
  draw().catch((e) => toast(errMsg(e)));
}

features.init.push(async (g: Game) => {
  await loadBlocks();
  const me = store.me!.id;
  sb.channel(`friends-in:${me}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'friend_requests', filter: `to_user=eq.${me}` }, async (p: any) => {
    if (blocked.has(p.new.from_user)) return;
    const { data } = await sb.from('profiles').select('username').eq('id', p.new.from_user).single();
    const c = modal(h('div', { style: { textAlign: 'center', minWidth: '260px' } }, h('h2', {}, 'Friend request'), h('p', {}, `${data?.username ?? 'Someone'} wants to be friends!`),
      h('div', { class: 'row', style: { justifyContent: 'center' } },
        h('button', { class: 'btn', onclick: async () => { c(); await rpc('friend_respond', { p_from: p.new.from_user, p_accept: false }); } }, 'Not now'),
        h('button', { class: 'btn y', onclick: async () => { c(); await rpc('friend_respond', { p_from: p.new.from_user, p_accept: true }); toast('New friend! 🎉'); } }, 'Accept'))));
  }).subscribe();
  setInterval(() => rpc('heartbeat').catch(() => {}), 60000);
});

// ---------- minigames
function rng(seed: number) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function loadImg(src: string) { return new Promise<HTMLImageElement>((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(i); i.src = src; }); }
const INFO: Record<string, { title: string; how: string[] }> = {
  fishing: { title: 'Ice Fishing', how: ['Tap above a hole to drop your line.', 'Blue fish = 1 point, gold fish = 3.', 'Avoid jellyfish: they cost you 5 seconds!', 'You have 60 seconds.'] },
  sled: { title: 'Sled Race', how: ['Tap the left or right side to switch lanes (or swipe / use arrow keys).', 'Grab ❄ flakes for points.', 'Dodge rocks and trees: crashing slows you down.', 'Reach the bottom in 45 seconds for a bonus!'] },
};

features.game = (g: Game, game: string) => openGame(game);
async function openGame(game: string) {
  const info = INFO[game]; if (!info) return toast('Coming soon!');
  const board = h('div', { class: 'hint' }, 'Loading leaderboard…');
  const body = h('div', { style: { width: 'min(720px, 88vw)' } });
  const close = modal(body);
  const intro = () => {
    body.replaceChildren(h('h2', {}, info.title), h('div', { class: 'row', style: { alignItems: 'flex-start', gap: '24px' } },
      h('ol', { style: { fontWeight: '700', lineHeight: '1.7', margin: '0', paddingLeft: '20px', flex: '1' } }, ...info.how.map((x) => h('li', {}, x))),
      h('div', { style: { minWidth: '220px' } }, h('b', { class: 'h' }, 'Top players'), board)),
      h('div', { class: 'row', style: { marginTop: '12px' } }, h('button', { class: 'btn y', onclick: play }, '▶ Play')));
    rpc<any[]>('get_leaderboard', { p_game: game }).then((rows) => board.replaceChildren(rows.length ? h('ol', { style: { margin: '4px 0', paddingLeft: '20px' } },
      ...rows.map((r) => h('li', { style: { fontWeight: r.is_me ? '800' : '700', color: r.is_me ? '#3B82F6' : undefined } }, `${r.username} · ${r.best}`))) : h('div', { class: 'hint' }, 'Be the first!'))).catch(() => {});
  };
  const play = async () => {
    let sess: { session: string; seed: number };
    try { sess = await rpc('start_game', { p_game: game }); } catch (e) { return toast(errMsg(e)); }
    const cv = h('canvas', { width: 960, height: 540, style: { width: '100%', borderRadius: '16px', border: '3px solid #1E3A5F', touchAction: 'none', display: 'block' } });
    body.replaceChildren(h('h2', {}, info.title), cv);
    const run = game === 'fishing' ? fishing : sled;
    const { score, finished } = await run(cv, rng(sess.seed));
    body.replaceChildren(h('h2', {}, 'Sending score…'));
    try {
      const r = await rpc<any>('finish_game', { p_session: sess.session, p_score: score, p_finished: finished });
      await store.refreshMe();
      body.replaceChildren(h('div', { style: { textAlign: 'center' } }, h('div', { style: { fontSize: '54px' } }, game === 'fishing' ? '🐟' : '🛷'),
        h('h2', {}, `Score: ${score}`), r.valid ? h('p', { class: 'h', style: { fontSize: '20px' } }, `+${r.coins} Snow Coins`) : h('p', { class: 'err' }, `Score not counted (${r.reason}).`),
        r.capped ? h('p', { class: 'hint' }, 'You reached today\'s minigame coin limit. Your score still counts!') : null,
        h('p', { class: 'hint' }, `Your best: ${r.best}`),
        h('div', { class: 'row', style: { justifyContent: 'center' } }, h('button', { class: 'btn', onclick: () => close() }, 'Done'), h('button', { class: 'btn y', onclick: intro }, 'Play again'))));
    } catch (e) { toast(errMsg(e)); intro(); }
  };
  intro();
}

type Run = (cv: HTMLCanvasElement, r: () => number) => Promise<{ score: number; finished: boolean }>;
const OL = '#22182B';
function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, hh: number, rad: number, fill: string, stroke = OL, lw = 3) {
  c.beginPath(); c.roundRect(x, y, w, hh, rad); c.fillStyle = fill; c.fill(); if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.stroke(); }
}
function hud(c: CanvasRenderingContext2D, score: number, time: number) {
  rr(c, 16, 14, 170, 44, 22, '#fff', '#1E3A5F'); rr(c, 774, 14, 170, 44, 22, '#fff', '#1E3A5F');
  c.fillStyle = '#1E3A5F'; c.font = '600 24px Fredoka, sans-serif'; c.textAlign = 'center';
  c.fillText(`⭐ ${score}`, 101, 45); c.fillText(`⏱ ${Math.max(0, Math.ceil(time))}`, 859, 45);
}
function pointerX(cv: HTMLCanvasElement, e: PointerEvent) { const b = cv.getBoundingClientRect(); return ((e.clientX - b.left) / b.width) * cv.width; }

const fishing: Run = async (cv, r) => {
  const c = cv.getContext('2d')!; const me = store.me!;
  const pip = await loadImg(`assets/pips/${me.color}_back.svg`);
  const HOLES = [180, 380, 580, 780]; let score = 0, time = 60, last = performance.now(), hook = -1, hookT = 0, flash = '';
  type F = { x: number; y: number; v: number; kind: 'blue' | 'gold' | 'jelly' | 'boot'; caught?: number };
  const fish: F[] = []; let spawnT = 0;
  return new Promise((done) => {
    cv.onpointerdown = (e) => { if (hookT > 0) return; const x = pointerX(cv, e); hook = HOLES.reduce((b, hx, i) => Math.abs(hx - x) < Math.abs(HOLES[b] - x) ? i : b, 0); hookT = 1.1; };
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; time -= dt; spawnT -= dt;
      if (spawnT <= 0) { spawnT = 0.5 + r() * 0.7; const dir = r() < 0.5 ? 1 : -1; const k = r(); fish.push({ x: dir > 0 ? -60 : 1020, y: 380 + r() * 110, v: dir * (90 + r() * 120) * (k > 0.88 ? 1.8 : 1), kind: k > 0.88 ? 'gold' : k > 0.78 ? 'jelly' : k > 0.72 ? 'boot' : 'blue' }); }
      if (hookT > 0) {
        hookT -= dt;
        for (const f of fish) if (!f.caught && Math.abs(f.x - HOLES[hook]) < 38 && hookT < 0.8) {
          f.caught = 0.6; hookT = 0;
          if (f.kind === 'blue') { score += 1; flash = '+1'; } else if (f.kind === 'gold') { score += 3; flash = '+3 ✨'; } else if (f.kind === 'jelly') { time -= 5; flash = '−5s 😵'; } else flash = 'An old boot…';
          setTimeout(() => (flash = ''), 900); break;
        }
      }
      for (const f of fish) { if (f.caught) { f.caught -= dt; f.y -= 260 * dt; } else f.x += f.v * dt; }
      for (let i = fish.length - 1; i >= 0; i--) if (fish[i].x < -100 || fish[i].x > 1060 || (fish[i].caught !== undefined && fish[i].caught! <= 0)) fish.splice(i, 1);
      // draw
      c.fillStyle = '#9FD8F5'; c.fillRect(0, 0, 960, 200); c.fillStyle = '#3E9ED6'; c.fillRect(0, 300, 960, 240);
      c.fillStyle = '#B57A45'; c.fillRect(0, 170, 960, 60); c.strokeStyle = OL; c.lineWidth = 4; c.strokeRect(-4, 170, 968, 60);
      for (let i = 0; i < 12; i++) { c.beginPath(); c.moveTo(i * 80, 170); c.lineTo(i * 80, 230); c.strokeStyle = '#8E5A2E'; c.lineWidth = 3; c.stroke(); }
      c.fillStyle = '#E3F2FB'; c.fillRect(0, 230, 960, 90); c.strokeStyle = OL; c.lineWidth = 4; c.beginPath(); c.moveTo(0, 230); c.lineTo(960, 230); c.moveTo(0, 320); c.lineTo(960, 320); c.stroke();
      for (const hx of HOLES) { c.beginPath(); c.ellipse(hx, 285, 44, 16, 0, 0, Math.PI * 2); c.fillStyle = '#1F6FA3'; c.fill(); c.lineWidth = 3; c.strokeStyle = OL; c.stroke(); }
      for (const f of fish) {
        c.save(); c.translate(f.x, f.y); c.scale(f.v < 0 ? -1 : 1, 1);
        if (f.kind === 'jelly') { c.beginPath(); c.arc(0, 0, 20, Math.PI, 0); c.fillStyle = '#F9A8D4'; c.fill(); c.strokeStyle = OL; c.lineWidth = 3; c.stroke(); for (let i = -12; i <= 12; i += 8) { c.beginPath(); c.moveTo(i, 0); c.quadraticCurveTo(i + 4, 14, i, 26); c.stroke(); } }
        else if (f.kind === 'boot') { rr(c, -16, -18, 18, 30, 4, '#7A4A2A'); rr(c, -16, 4, 34, 12, 4, '#7A4A2A'); }
        else { c.beginPath(); c.ellipse(0, 0, 28, 15, 0, 0, Math.PI * 2); c.fillStyle = f.kind === 'gold' ? '#FFD23F' : '#60A5FA'; c.fill(); c.lineWidth = 3; c.strokeStyle = OL; c.stroke();
          c.beginPath(); c.moveTo(-24, 0); c.lineTo(-42, -12); c.lineTo(-42, 12); c.closePath(); c.fill(); c.stroke(); c.beginPath(); c.arc(14, -4, 3, 0, Math.PI * 2); c.fillStyle = OL; c.fill(); }
        c.restore();
      }
      const px = hook >= 0 ? HOLES[hook] : 480;
      c.drawImage(pip, px - 50, 70, 100, 120);
      c.strokeStyle = '#8B5E3C'; c.lineWidth = 5; c.beginPath(); c.moveTo(px + 30, 140); c.lineTo(px + 10, 60); c.stroke();
      if (hookT > 0) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(px + 10, 60); c.lineTo(px, 285 + (1.1 - hookT) * 160); c.stroke(); c.beginPath(); c.arc(px, 285 + (1.1 - hookT) * 160, 6, 0, Math.PI * 2); c.fillStyle = '#E5484D'; c.fill(); }
      hud(c, score, time);
      if (flash) { c.font = '600 34px Fredoka, sans-serif'; c.fillStyle = '#1E3A5F'; c.textAlign = 'center'; c.fillText(flash, 480, 150); }
      if (time <= 0) { cv.onpointerdown = null; done({ score, finished: true }); return; }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
};

const sled: Run = async (cv, r) => {
  const c = cv.getContext('2d')!; const me = store.me!;
  const pip = await loadImg(`assets/pips/${me.color}_back.svg`);
  const LANES = [300, 480, 660]; let lane = 1, px = 480, score = 0, time = 45, dist = 0, speed = 300, crash = 0, last = performance.now(), spawnT = 0;
  type O = { lane: number; y: number; kind: 'rock' | 'tree' | 'flake'; hit?: boolean };
  const objs: O[] = [];
  const keys = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') lane = Math.max(0, lane - 1); if (e.key === 'ArrowRight') lane = Math.min(2, lane + 1); };
  window.addEventListener('keydown', keys);
  let sx = 0;
  cv.onpointerdown = (e) => { sx = pointerX(cv, e); };
  cv.onpointerup = (e) => { const ex = pointerX(cv, e); const d = ex - sx; if (Math.abs(d) > 40) lane = Math.max(0, Math.min(2, lane + Math.sign(d))); else lane = Math.max(0, Math.min(2, lane + (ex < 480 ? -1 : 1))); };
  return new Promise((done) => {
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; time -= dt;
      if (crash > 0) crash -= dt; else speed = Math.min(620, speed + 9 * dt);
      const v = crash > 0 ? 90 : speed; dist += v * dt; spawnT -= (v * dt) / 300;
      if (spawnT <= 0) { spawnT = 0.7 + r() * 0.6; const k = r(); const l = Math.floor(r() * 3); objs.push({ lane: l, y: -60, kind: k < 0.55 ? 'flake' : k < 0.8 ? 'rock' : 'tree' }); if (r() < 0.35) objs.push({ lane: (l + 1 + Math.floor(r() * 2)) % 3, y: -60, kind: 'flake' }); }
      px += (LANES[lane] - px) * Math.min(1, dt * 12);
      for (const o of objs) { o.y += v * dt * 1.4; if (!o.hit && o.y > 400 && o.y < 470 && Math.abs(LANES[o.lane] - px) < 60) { o.hit = true; if (o.kind === 'flake') score += 1; else { crash = 1; speed = Math.max(300, speed - 120); } } }
      for (let i = objs.length - 1; i >= 0; i--) if (objs[i].y > 600 || (objs[i].hit && objs[i].kind === 'flake')) objs.splice(i, 1);
      c.fillStyle = '#F4FAFF'; c.fillRect(0, 0, 960, 540);
      c.strokeStyle = '#DDEBF6'; c.lineWidth = 6; for (let i = 0; i < 12; i++) { const y = ((i * 60 + dist * 1.4) % 720) - 90; c.beginPath(); c.moveTo(390, y); c.lineTo(390, y + 30); c.moveTo(570, y); c.lineTo(570, y + 30); c.stroke(); }
      c.fillStyle = '#E3EEF7'; c.fillRect(0, 0, 200, 540); c.fillRect(760, 0, 200, 540);
      for (let i = 0; i < 7; i++) { const y = ((i * 110 + dist * 1.4) % 770) - 110; for (const x of [90, 870]) { c.beginPath(); c.moveTo(x, y - 50); c.lineTo(x + 36, y + 30); c.lineTo(x - 36, y + 30); c.closePath(); c.fillStyle = '#2E8B6E'; c.fill(); c.strokeStyle = OL; c.lineWidth = 3; c.stroke(); } }
      for (const o of objs) {
        const x = LANES[o.lane];
        if (o.kind === 'flake') { c.font = '40px sans-serif'; c.textAlign = 'center'; c.fillText('❄️', x, o.y + 14); }
        else if (o.kind === 'rock') { c.beginPath(); c.ellipse(x, o.y, 44, 28, 0, 0, Math.PI * 2); c.fillStyle = '#9AA5B1'; c.fill(); c.strokeStyle = OL; c.lineWidth = 3; c.stroke(); c.beginPath(); c.ellipse(x - 10, o.y - 14, 28, 8, 0, Math.PI, 0); c.fillStyle = '#fff'; c.fill(); }
        else { c.beginPath(); c.moveTo(x, o.y - 70); c.lineTo(x + 44, o.y + 20); c.lineTo(x - 44, o.y + 20); c.closePath(); c.fillStyle = '#2E8B6E'; c.fill(); c.strokeStyle = OL; c.lineWidth = 3; c.stroke(); rr(c, x - 7, o.y + 20, 14, 16, 2, '#7A4A2A'); }
      }
      c.save(); c.translate(px, 440); if (crash > 0) c.rotate(Math.sin(now / 50) * 0.2);
      rr(c, -46, 30, 92, 26, 10, '#E5484D'); c.drawImage(pip, -45, -70, 90, 108); c.restore();
      hud(c, score, time);
      c.fillStyle = '#5B7290'; c.font = '700 18px Nunito, sans-serif'; c.textAlign = 'center'; c.fillText(`${Math.floor(dist / 10)} m`, 480, 40);
      if (time <= 0) { window.removeEventListener('keydown', keys); cv.onpointerdown = cv.onpointerup = null; done({ score, finished: true }); return; }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
};
export const __test = { fishing, sled, rng };
