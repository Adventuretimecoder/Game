// Keeps the last 60 errors/warnings so a player can attach them to a bug report.
export type LogEntry = { t: string; type: string; msg: string };
const MAX = 60;
export const errlog: LogEntry[] = [];
export const APP_BUILD = (import.meta.env.VITE_BUILD as string) || 'dev';
export function logEntry(type: string, msg: unknown) {
  const text = msg instanceof Error ? `${msg.message}${msg.stack ? ' | ' + msg.stack.split('\n').slice(1, 3).join(' ').trim() : ''}` : typeof msg === 'string' ? msg : (() => { try { return JSON.stringify(msg); } catch { return String(msg); } })();
  errlog.push({ t: new Date().toISOString(), type, msg: text.slice(0, 500) });
  if (errlog.length > MAX) errlog.shift();
}
window.addEventListener('error', (e) => logEntry('error', e.error ?? `${e.message} @ ${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => logEntry('promise', e.reason));
for (const level of ['error', 'warn'] as const) {
  const orig = console[level].bind(console);
  console[level] = (...a: unknown[]) => { logEntry('console.' + level, a.map((x) => (x instanceof Error ? x.message : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); orig(...a); };
}
export function deviceInfo(room?: string) {
  return { build: APP_BUILD, ua: navigator.userAgent.slice(0, 200), screen: `${screen.width}x${screen.height}@${devicePixelRatio}`, viewport: `${innerWidth}x${innerHeight}`, lang: navigator.language, online: navigator.onLine, room };
}
