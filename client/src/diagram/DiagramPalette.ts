import type { DiagramPlayer, DiagramSettings } from '../api/types';

/** A colour of the palette: its Swedish name and `#rrggbb`. */
export interface PaletteColor {
  name: string;
  hex: string;
}

/**
 * The colours the lines of the rating diagrams are chosen from: twenty that
 * are told apart from each other and show on the site's dark background. The
 * two diagrams share them: each player has a colour of their own, the same in
 * both diagrams, so a player is recognised from one diagram to the other.
 */
export class DiagramPalette {
  static readonly COLORS: readonly PaletteColor[] = [
    { name: 'Röd', hex: '#ef5350' },
    { name: 'Korall', hex: '#ff8a65' },
    { name: 'Orange', hex: '#ffa726' },
    { name: 'Bärnsten', hex: '#ffd54f' },
    { name: 'Lime', hex: '#d4e157' },
    { name: 'Ljusgrön', hex: '#9ccc65' },
    { name: 'Grön', hex: '#43a047' },
    { name: 'Blågrön', hex: '#26a69a' },
    { name: 'Cyan', hex: '#4dd0e1' },
    { name: 'Himmelsblå', hex: '#4fc3f7' },
    { name: 'Blå', hex: '#1e88e5' },
    { name: 'Indigo', hex: '#7986cb' },
    { name: 'Lila', hex: '#9575cd' },
    { name: 'Orkidé', hex: '#ba68c8' },
    { name: 'Magenta', hex: '#e040fb' },
    { name: 'Rosa', hex: '#f06292' },
    { name: 'Sand', hex: '#d7a86e' },
    { name: 'Brun', hex: '#a1887f' },
    { name: 'Grå', hex: '#bdbdbd' },
    { name: 'Vit', hex: '#eeeeee' },
  ];

  static hex([r, g, b]: [number, number, number]): string {
    return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  }

  static rgb(hex: string): [number, number, number] {
    const value = parseInt(hex.slice(1), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  }

  /** The palette's name of a colour, or its code when it is not in the palette. */
  static nameOf(hex: string): string {
    return DiagramPalette.COLORS.find((color) => color.hex === hex)?.name ?? hex;
  }

  /** The colours other players than `name` have, in either diagram. */
  static usedByOthers(settings: DiagramSettings, name: string): Set<string> {
    return new Set(
      [...settings.under1600, ...settings.over1600]
        .filter((player) => player.name !== name)
        .map((player) => DiagramPalette.hex(player.color)),
    );
  }

  /**
   * The colour for a player added to a diagram: the one they already have in
   * the other diagram, or else the first that nobody has.
   */
  static colorFor(settings: DiagramSettings, name: string): DiagramPlayer['color'] {
    const existing = [...settings.under1600, ...settings.over1600].find(
      (player) => player.name === name,
    );
    if (existing) return existing.color;
    const used = DiagramPalette.usedByOthers(settings, name);
    const free = DiagramPalette.COLORS.find((color) => !used.has(color.hex));
    return DiagramPalette.rgb((free ?? DiagramPalette.COLORS[0]!).hex);
  }
}
