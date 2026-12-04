import type { Player } from './resultsTypes.js';

/** The number a tournament page shows for a player without one, and for a bye. */
const UNKNOWN_SBGF = 11500;
const BYE_SBGF = 11100;

/**
 * The club's players, looked up the ways the results need: a match names a
 * player by full name or by alias, tables show the alias, and tournament pages
 * the SBGF number. `Bye` stands for a missing opponent and is not a player.
 */
export class PlayerList {
  static readonly BYE = 'Bye';

  private readonly byKey = new Map<string, Player>();

  constructor(readonly players: Player[]) {
    for (const player of players) {
      if (player.alias) this.byKey.set(player.alias, player);
      this.byKey.set(player.name, player);
    }
  }

  /** The player a name or an alias stands for. */
  find(key: string): Player | undefined {
    return this.byKey.get(key);
  }

  /** The full name for a name or an alias; anything else is returned as it is. */
  name(key: string): string {
    return this.byKey.get(key)?.name ?? key;
  }

  /** The short name shown in tables: the alias, or the name of a player without one. */
  alias(name: string): string {
    const player = this.byKey.get(name);
    return player ? (player.alias ?? player.name) : name;
  }

  /** The number shown after a name on a tournament page. */
  sbgf(name: string): number {
    if (name === PlayerList.BYE) return BYE_SBGF;
    return this.byKey.get(name)?.sbgf ?? UNKNOWN_SBGF;
  }

  /** The slug of the player's profile page, when they have one. */
  profileSlug(name: string): string | undefined {
    const profile = this.byKey.get(name)?.profile;
    const stem = profile?.replace(/\.html?$/i, '').toLowerCase();
    return stem && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(stem) ? `spelarprofiler/${stem}` : undefined;
  }
}
