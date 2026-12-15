import { rpc } from './supabase';

export const COLORS: Record<string, string> = {
  sky: '#3B82F6', berry: '#E5484D', mint: '#22C55E', sunny: '#F5C518', grape: '#8B5CF6',
  bubblegum: '#F472B6', tangerine: '#F97316', lagoon: '#14B8A6', midnight: '#3A3D5C', cocoa: '#8B5E3C',
};
export const SLOTS = ['head', 'face', 'neck', 'feet'] as const;
export const ITEM_ART = ['beanie_green', 'beanie_blue', 'beanie_red', 'crown_gold', 'crown_silver', 'flower_crown', 'party_hat',
  'headphones', 'glasses_round', 'scarf_red', 'scarf_green', 'bow_tie', 'boots_brown', 'boots_blue'];
export const RARITY_COLOR: Record<string, string> = {
  common: '#9AA5B1', uncommon: '#22C55E', rare: '#3B82F6', epic: '#8B5CF6', legendary: '#F59E0B', mythic: '#EC4899', limited: '#E5484D',
};

export interface Me {
  id: string; username: string; color: string; equipped: Record<string, number>; coins: number; created_at: string;
  restrictions: { kind: string; ends_at: string | null; reason: string }[];
}
export interface InvItem { inv_id: number; item_id: string; name: string; slot: string; rarity: string; tradable: boolean; frozen: boolean; acquired_at: string }

type Listener = () => void;
const listeners = new Set<Listener>();
export const store = {
  me: null as Me | null,
  inventory: [] as InvItem[],
  room: 'town_square',
  on(fn: Listener) { listeners.add(fn); return () => listeners.delete(fn); },
  emit() { listeners.forEach((f) => f()); },
  async refreshMe() { this.me = await rpc<Me>('get_me'); this.emit(); return this.me; },
  async refreshInventory() { this.inventory = await rpc<InvItem[]>('get_my_inventory'); this.emit(); return this.inventory; },
  equippedItemIds(): string[] {
    if (!this.me) return [];
    return Object.values(this.me.equipped).map((inv) => this.inventory.find((i) => i.inv_id === Number(inv))?.item_id).filter(Boolean) as string[];
  },
};

export function itemSlotOrder(itemId: string): number {
  if (itemId.startsWith('boots')) return 1;
  if (itemId.startsWith('scarf') || itemId === 'bow_tie') return 2;
  if (itemId.startsWith('glasses')) return 3;
  return 4;
}
