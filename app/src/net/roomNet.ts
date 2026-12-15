import type { RealtimeChannel } from '@supabase/supabase-js';
import { sb, rpc } from '../supabase';

export interface Look { id: string; username: string; color: string; items: string[] }
export interface NetEvents {
  onJoin(id: string, x: number, y: number): void;
  onLeave(id: string): void;
  onMove(id: string, x: number, y: number): void;
  onEmote(id: string, emote: string): void;
  onLook(id: string): void;
  onChat(msg: { id: number; user_id: string; body: string; created_at: string }): void;
  onCount(n: number): void;
}

/** One realtime channel per room: presence (who is here + last position), broadcast (moves/emotes), DB inserts (chat). */
export class RoomNet {
  private ch: RealtimeChannel | null = null;
  private known = new Set<string>();
  constructor(private me: string, private ev: NetEvents) {}

  async join(room: string, x: number, y: number) {
    await this.leave();
    this.known.clear();
    const ch = sb.channel(`room:${room}`, { config: { presence: { key: this.me }, broadcast: { self: false } } });
    this.ch = ch;
    ch.on('presence', { event: 'sync' }, () => {
      const state = ch.presenceState<{ x: number; y: number }>();
      const ids = Object.keys(state);
      this.ev.onCount(ids.length);
      for (const id of ids) {
        if (id === this.me || this.known.has(id)) continue;
        const p = state[id][0];
        this.known.add(id);
        this.ev.onJoin(id, p?.x ?? 640, p?.y ?? 600);
      }
      for (const id of [...this.known]) if (!state[id]) { this.known.delete(id); this.ev.onLeave(id); }
    });
    ch.on('broadcast', { event: 'move' }, ({ payload }) => this.ev.onMove(payload.id, payload.x, payload.y));
    ch.on('broadcast', { event: 'emote' }, ({ payload }) => this.ev.onEmote(payload.id, payload.e));
    ch.on('broadcast', { event: 'look' }, ({ payload }) => this.ev.onLook(payload.id));
    ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `room_id=eq.${room}` }, (p) => this.ev.onChat(p.new as any));
    await new Promise<void>((res) => {
      ch.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') { await ch.track({ x: Math.round(x), y: Math.round(y) }); res(); }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') res();
      });
    });
  }
  async leave() { if (this.ch) { await this.ch.untrack().catch(() => {}); await sb.removeChannel(this.ch); this.ch = null; } }
  move(x: number, y: number) {
    this.ch?.send({ type: 'broadcast', event: 'move', payload: { id: this.me, x: Math.round(x), y: Math.round(y) } });
  }
  settle(x: number, y: number) { this.ch?.track({ x: Math.round(x), y: Math.round(y) }); }
  emote(e: string) { this.ch?.send({ type: 'broadcast', event: 'emote', payload: { id: this.me, e } }); }
  look() { this.ch?.send({ type: 'broadcast', event: 'look', payload: { id: this.me } }); }
  static async looks(ids: string[]) { return ids.length ? rpc<Look[]>('get_avatars', { p_ids: ids }) : []; }
}
