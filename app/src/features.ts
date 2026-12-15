import type { Game } from './game';
/** Later phases plug their UI in here so the core game stays small. */
export const features = {
  topButtons: [] as ((g: Game) => HTMLElement)[],
  bottomButtons: [] as ((g: Game) => HTMLElement)[],
  accountExtras: [] as ((g: Game) => HTMLElement)[],
  shop: null as null | ((g: Game, shop: string) => void),
  game: null as null | ((g: Game, game: string) => void),
  playerCard: null as null | ((g: Game, id: string) => void),
  isBlocked: null as null | ((id: string) => boolean),
  init: [] as ((g: Game) => Promise<void> | void)[],
};
