import './errlog';
import './styles.css';
import { sb } from './supabase';
import { store } from './state';
import { showAuth, showBlocked } from './ui/auth';
import { Game } from './game';
import { features } from './features';
import { h, ui, errMsg } from './ui/dom';
import './phases';

async function boot() {
  const { data } = await sb.auth.getSession();
  if (!data.session) await showAuth();
  const loading = h('div', { class: 'screen' }, h('div', { style: { textAlign: 'center' } }, h('h1', { class: 'logo' }, 'Snowfall'), h('p', { class: 'hint' }, 'Waddling in…')));
  ui.append(loading);
  try {
    const me = await store.refreshMe();
    if (!me) throw new Error('Profile not found. Try logging out and in again.');
    const sus = me.restrictions.find((r) => r.kind === 'suspend');
    if (sus) return showBlocked(sus.reason, sus.ends_at);
    const game = new Game();
    await game.start();
    for (const f of features.init) await f(game);
    loading.remove();
  } catch (e) {
    loading.replaceChildren(h('div', { class: 'panel' }, h('h2', {}, 'Could not connect'), h('p', {}, errMsg(e)),
      h('button', { class: 'btn y', onclick: () => location.reload() }, 'Try again'),
      h('button', { class: 'btn', style: { marginLeft: '8px' }, onclick: async () => { await sb.auth.signOut(); location.reload(); } }, 'Log out')));
  }
}
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') location.reload(); });
boot();
