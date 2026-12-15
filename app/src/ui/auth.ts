import { sb, rpc } from '../supabase';
import { h, ui, pipLayers, errMsg } from './dom';
import { COLORS } from '../state';

/** Shows the title screen until the player is signed in. Resolves when a session exists. */
export function showAuth(): Promise<void> {
  return new Promise((resolve) => {
    const screen = h('div', { class: 'screen' });
    ui.append(screen);
    let color = 'sky';
    const preview = h('div', {}, pipLayers(color, ['beanie_green']));
    const left = h('div', { style: { textAlign: 'center' } }, preview);
    const right = h('div', { class: 'form' });
    screen.append(left, right);

    const setPreview = () => { preview.replaceChildren(pipLayers(color, ['beanie_green'])); };

    function loginView() {
      const email = h('input', { class: 'field', type: 'email', placeholder: 'Email', autocomplete: 'email' });
      const pass = h('input', { class: 'field', type: 'password', placeholder: 'Password', autocomplete: 'current-password' });
      const err = h('div', { class: 'err' });
      const go = h('button', { class: 'btn y', onclick: async () => {
        err.textContent = ''; go.disabled = true;
        const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
        go.disabled = false;
        if (error) { err.textContent = error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message; return; }
        screen.remove(); resolve();
      } }, 'Log in');
      pass.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
      right.replaceChildren(
        h('h1', { class: 'logo' }, 'Snowfall'),
        h('div', { class: 'hint', style: { fontSize: '16px' } }, 'Waddle in. Make friends. Find secrets.'),
        email, pass, err,
        h('div', { class: 'row' }, go, h('button', { class: 'btn b', onclick: registerView }, 'Create a Pip')),
        h('a', { class: 'hint', href: '#', style: { color: '#3B82F6' }, onclick: (e: Event) => { e.preventDefault(); forgotView(); } }, 'Forgot password?'));
    }

    function registerView() {
      const name = h('input', { class: 'field', placeholder: 'Pip name (3–16 letters, numbers, _)', maxLength: 16, autocomplete: 'off' });
      const nameHint = h('div', { class: 'hint' }, ' ');
      const email = h('input', { class: 'field', type: 'email', placeholder: 'Email (kept private)', autocomplete: 'email' });
      const pass = h('input', { class: 'field', type: 'password', placeholder: 'Password (8+ characters)', autocomplete: 'new-password' });
      const err = h('div', { class: 'err' });
      const swatches = h('div', { class: 'row', style: { gap: '6px' } });
      const drawSw = () => swatches.replaceChildren(...Object.entries(COLORS).map(([k, c]) =>
        h('div', { class: 'swatch' + (k === color ? ' on' : ''), style: { background: c }, title: k, onclick: () => { color = k; drawSw(); setPreview(); } })));
      drawSw();
      let t = 0; let available = false;
      name.addEventListener('input', () => {
        clearTimeout(t); available = false; nameHint.className = 'hint'; nameHint.textContent = 'Checking…';
        t = window.setTimeout(async () => {
          const v = name.value.trim();
          if (!/^[A-Za-z0-9_]{3,16}$/.test(v)) { nameHint.className = 'err'; nameHint.textContent = 'Use 3–16 letters, numbers or _'; return; }
          try { available = await rpc<boolean>('username_available', { p_name: v }); } catch { available = false; }
          nameHint.className = available ? 'ok' : 'err'; nameHint.textContent = available ? `${v} is free!` : 'That name is taken.';
        }, 400);
      });
      const go = h('button', { class: 'btn y', onclick: async () => {
        err.textContent = '';
        if (!available) { err.textContent = 'Pick an available Pip name first.'; return; }
        if (pass.value.length < 8) { err.textContent = 'Password needs at least 8 characters.'; return; }
        go.disabled = true;
        const { data, error } = await sb.auth.signUp({ email: email.value.trim(), password: pass.value, options: { data: { username: name.value.trim(), color } } });
        go.disabled = false;
        if (error) { err.textContent = error.message.includes('reserved') ? 'That name is reserved.' : error.message; return; }
        if (!data.session) {
          right.replaceChildren(h('h2', { class: 'h' }, 'Check your email ✉'), h('p', { class: 'hint' }, `We sent a link to ${email.value}. Tap it, then come back and log in.`), h('button', { class: 'btn y', onclick: loginView }, 'Back to log in'));
          return;
        }
        screen.remove(); resolve();
      } }, 'Create my Pip');
      right.replaceChildren(h('h2', { class: 'h' }, 'Create your Pip'), name, nameHint, h('div', { class: 'hint' }, 'Feather color'), swatches, email, pass, err,
        h('div', { class: 'row' }, go, h('button', { class: 'btn', onclick: loginView }, 'Back')));
    }

    function forgotView() {
      const email = h('input', { class: 'field', type: 'email', placeholder: 'Your email' });
      const msg = h('div', { class: 'hint' });
      right.replaceChildren(h('h2', { class: 'h' }, 'Reset password'), email, msg,
        h('div', { class: 'row' }, h('button', { class: 'btn y', onclick: async () => {
          const { error } = await sb.auth.resetPasswordForEmail(email.value.trim());
          msg.textContent = error ? error.message : 'If that email has an account, a reset link is on its way.';
        } }, 'Send link'), h('button', { class: 'btn', onclick: loginView }, 'Back')));
    }
    loginView();
  });
}

export function showBlocked(reason: string, ends: string | null) {
  ui.replaceChildren(h('div', { class: 'screen' }, h('div', { class: 'panel', style: { maxWidth: '460px' } },
    h('h2', {}, 'Your account is suspended'),
    h('p', {}, reason),
    h('p', { class: 'hint' }, ends ? `Ends ${new Date(ends).toLocaleString()}` : 'This suspension does not end automatically.'),
    h('p', { class: 'hint' }, 'You can appeal from the Help center once appeals open.'),
    h('button', { class: 'btn', onclick: async () => { await sb.auth.signOut(); location.reload(); } }, 'Log out'))));
}
