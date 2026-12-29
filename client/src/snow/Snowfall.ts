import { Comet } from './Comet';
import { SnowSurface } from './SnowSurface';

/** One flake: where it is, how it falls and how it looks. */
interface Flake {
  x: number;
  y: number;
  /** Diameter in CSS pixels. */
  size: number;
  /** Falling speed in CSS pixels per second. */
  speed: number;
  opacity: number;
  /** How strongly the wind takes this flake, around 1. */
  drift: number;
  /** The sideways sway: its width, its speed and where in it the flake starts. */
  swayWidth: number;
  swaySpeed: number;
  swayPhase: number;
  rotation: number;
  spin: number;
  /** True for a flake that slid off a surface: it is not replaced when it leaves. */
  extra?: boolean;
}

/** A flake that has landed on a surface: it slides down any slope, then melts. */
interface Lying {
  flake: Flake;
  surface: SnowSurface;
  /** The place along the surface, in CSS pixels from its left side. */
  along: number;
  /** Sliding speed, CSS pixels per second; negative is to the left. */
  velocity: number;
  /** Seconds lain, and how many it lies before it has melted. */
  age: number;
  life: number;
}

/**
 * Snow falling over the page, drawn on a canvas. Each flake is six arms that
 * are white at the centre and fade out towards their tips. All flakes fall at
 * nearly the same speed, a little faster or slower than the others, sway
 * gently from side to side, and drift with a weak wind that now and then
 * changes direction. Flakes do not show through the surfaces on the page
 * (pictures and the ground). A surface can catch flakes on its upper edge
 * (the silhouette of Uppsala catches all); they slide slowly down any slope
 * there and melt after a while, drawn on the surface's own layer, which moves
 * with the page. Three seconds after the start a shooting
 * star, and then every 5 to 12 seconds a shooting star or a comet, glides
 * across the sky behind the page's content (`Comet`), on a second canvas
 * that lies behind it. Both canvases cover the window; the caller sizes them
 * and calls `frame` for each animation frame, or `draw` once for snow that
 * stands still.
 */
export class Snowfall {
  /** The speed every flake falls at, give or take `SPEED_VARIATION`. */
  static readonly SPEED = 36;
  static readonly SPEED_VARIATION = 0.12;
  static readonly MIN_SIZE = 3.5;
  static readonly MAX_SIZE = 7;
  /** One flake per this many square CSS pixels of window, up to `MAX_FLAKES`. */
  static readonly AREA_PER_FLAKE = 3000;
  static readonly MAX_FLAKES = 480;
  /** The strongest wind, in CSS pixels per second sideways. */
  static readonly MAX_WIND = 14;
  /** How many seconds the wind keeps to one direction and strength, at least and at most. */
  static readonly WIND_SPELL = [5, 12] as const;
  /** How quickly the wind turns towards a new direction: the share of the way covered per second. */
  static readonly WIND_EASING = 0.35;
  /** At most this many flakes lie on the surfaces at once; beyond it the oldest melts away. */
  static readonly MAX_LYING = 700;
  /** How many seconds a landed flake lies, at least and at most, and how many of them it melts. */
  static readonly LIFE = [8, 22] as const;
  static readonly MELT = 4;
  /** A slope steeper than this (rise per pixel) makes a flake slide, and how fast it gathers speed. */
  static readonly SLIPPERY = 0.2;
  static readonly SLIDE_ACCELERATION = 13;
  static readonly SLIDE_FRICTION = 4;

  /** The wind now, and the wind it is turning towards; negative blows to the left. */
  private wind = 0;
  private windTarget = 0;
  private windLeft = 0;

  private flakes: Flake[] = [];
  /** The comet crossing the sky now, if any, and the seconds until the next one. */
  private comet: Comet | null = null;
  private untilComet = Comet.FIRST;
  private firstComet = true;
  private lying: Lying[] = [];
  private surfaces: SnowSurface[] = [];
  private width = 0;
  private height = 0;
  private ratio = 1;
  /** A drawn flake per whole size, so the gradients are made once and not per frame. */
  private readonly sprites = new Map<number, HTMLCanvasElement>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    /** The canvas behind the page's content, where the comets are drawn. */
    private readonly sky: HTMLCanvasElement,
    private readonly color: string,
  ) {}

  /** The surfaces on the page now; ones already known keep what they have measured. */
  setSurfaces(
    elements: {
      element: HTMLElement;
      ground: boolean;
      landing: number;
      layer: HTMLCanvasElement | null;
    }[],
  ): void {
    this.surfaces = elements.map(
      ({ element, ground, landing, layer }) =>
        this.surfaces.find((surface) => surface.element === element) ??
        new SnowSurface(element, ground, landing, layer),
    );
    this.lying = this.lying.filter((lying) => this.surfaces.includes(lying.surface));
  }

  /** Fits the canvas to a window of this size, keeping the flakes that are still inside. */
  resize(width: number, height: number, ratio: number): void {
    this.width = width;
    this.height = height;
    if (ratio !== this.ratio) this.sprites.clear();
    this.ratio = ratio;
    for (const canvas of [this.canvas, this.sky]) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const count = Math.min(
      Snowfall.MAX_FLAKES,
      Math.round((width * height) / Snowfall.AREA_PER_FLAKE),
    );
    this.flakes = this.flakes.filter((flake) => flake.x < width).slice(0, count);
    while (this.flakes.length < count) this.flakes.push(this.flake(Math.random() * height));
  }

  /** Moves the flakes on by `seconds` and draws them. */
  frame(seconds: number): void {
    // A long pause, such as a tab in the background, should not make the snow jump.
    const step = Math.min(seconds, 0.1);
    this.blow(step);
    for (const surface of this.surfaces) surface.update();
    const falling: Flake[] = [];
    for (const flake of this.flakes) {
      const from = flake.y;
      flake.y += flake.speed * step;
      flake.x += this.wind * flake.drift * step;
      // A flake blown out at one side comes back in at the other.
      if (flake.x < -flake.size) flake.x += this.width + 2 * flake.size;
      else if (flake.x > this.width + flake.size) flake.x -= this.width + 2 * flake.size;
      flake.swayPhase += flake.swaySpeed * step;
      flake.rotation += flake.spin * step;
      const x = Snowfall.shown(flake);
      const surface = this.reached(x, from, flake.y);
      if (surface && Math.random() < surface.landing) {
        this.land(flake, surface, x);
        if (!flake.extra) falling.push(this.flake(-flake.size));
        continue;
      }
      if (flake.y - flake.size > this.height) {
        if (!flake.extra) falling.push(this.flake(-flake.size));
        continue;
      }
      falling.push(flake);
    }
    this.flakes = falling;
    this.lie(step);
    this.untilComet -= step;
    if (this.untilComet <= 0) {
      this.untilComet += Comet.interval();
      this.comet = new Comet(this.width, this.height, this.firstComet);
      this.firstComet = false;
    }
    this.comet?.move(step);
    if (this.comet && !this.comet.alive) this.comet = null;
    this.draw();
  }

  /** Empties the surfaces' layers, which stay on the page when the snow is gone. */
  clearLayers(): void {
    for (const surface of this.surfaces) surface.clearLayer(this.ratio);
  }

  draw(): void {
    const context = this.canvas.getContext('2d');
    if (!context) return;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    // The comet is far away, on the sky behind the page's text, pictures and ground.
    const sky = this.sky.getContext('2d');
    if (sky) {
      sky.setTransform(1, 0, 0, 1, 0, 0);
      sky.clearRect(0, 0, this.sky.width, this.sky.height);
      this.comet?.draw(sky, this.ratio, this.color);
    }
    for (const flake of this.flakes) {
      const x = Snowfall.shown(flake);
      if (this.surfaces.some((surface) => surface.hides(x, flake.y))) continue;
      this.paint(context, flake, x, flake.y, flake.opacity);
    }
    const layers = new Map(
      this.surfaces.map((surface) => [surface, surface.clearLayer(this.ratio)] as const),
    );
    for (const lying of this.lying) {
      const layer = layers.get(lying.surface);
      if (!layer) continue;
      const edge = lying.surface.edgeAt(lying.surface.left + lying.along);
      if (edge === undefined) continue;
      const melting = Math.min(1, (lying.life - lying.age) / Snowfall.MELT);
      // The flake rests on the edge, a little sunk into it.
      const y = edge - lying.surface.top + SnowSurface.LAYER_MARGIN - lying.flake.size * 0.25;
      this.paint(layer, lying.flake, lying.along, y, lying.flake.opacity * melting);
    }
  }

  /** The x a flake is shown at: where it is, plus its sway. */
  private static shown(flake: Flake): number {
    return flake.x + Math.sin(flake.swayPhase) * flake.swayWidth;
  }

  private paint(
    context: CanvasRenderingContext2D,
    flake: Flake,
    x: number,
    y: number,
    alpha: number,
  ): void {
    const sprite = this.sprite(Math.round(flake.size));
    context.setTransform(this.ratio, 0, 0, this.ratio, x * this.ratio, y * this.ratio);
    context.rotate(flake.rotation);
    context.globalAlpha = alpha;
    context.drawImage(sprite, -flake.size / 2, -flake.size / 2, flake.size, flake.size);
  }

  /** The surface whose upper edge a flake at x crossed going from `from` down to `to`. */
  private reached(x: number, from: number, to: number): SnowSurface | undefined {
    return this.surfaces.find((surface) => {
      const edge = surface.edgeAt(x);
      return edge !== undefined && from < edge && to >= edge;
    });
  }

  private land(flake: Flake, surface: SnowSurface, x: number): void {
    const [shortest, longest] = Snowfall.LIFE;
    if (this.lying.length >= Snowfall.MAX_LYING) this.lying.shift();
    this.lying.push({
      flake,
      surface,
      along: x - surface.left,
      velocity: 0,
      age: 0,
      life: shortest + Math.random() * (longest - shortest),
    });
  }

  /**
   * Lets the landed flakes slide down slopes, such as the domes of the castle, and
   * melt. A flake that slides off an edge falls again.
   */
  private lie(step: number): void {
    const still: Lying[] = [];
    for (const lying of this.lying) {
      const { surface, flake } = lying;
      const x = surface.left + lying.along;
      const here = surface.edgeAt(x);
      if (here === undefined) continue;
      const left = surface.edgeAt(x - 2) ?? here + 10;
      const right = surface.edgeAt(x + 2) ?? here + 10;
      // Positive slope: the edge goes down to the right (y grows downwards).
      const slope = (right - left) / 4;
      if (Math.abs(slope) > Snowfall.SLIPPERY) {
        lying.velocity +=
          Math.sign(slope) * Math.min(1, Math.abs(slope)) * Snowfall.SLIDE_ACCELERATION * step;
      }
      lying.velocity -= lying.velocity * Math.min(1, Snowfall.SLIDE_FRICTION * step);
      lying.along += lying.velocity * step;
      const next = surface.edgeAt(surface.left + lying.along);
      // Off the end of the surface, or over a steep drop: the flake falls again.
      if (next === undefined || next - here > flake.size) {
        this.flakes.push({
          ...flake,
          x: surface.left + lying.along - Math.sin(flake.swayPhase) * flake.swayWidth,
          y: here + 1,
          extra: true,
        });
        continue;
      }
      lying.age += step;
      if (lying.age < lying.life) still.push(lying);
    }
    this.lying = still;
  }

  /**
   * A weak wind that now and then changes: after a spell of some seconds it picks a new
   * strength, often the other way, and turns towards it gradually rather than at once.
   */
  private blow(step: number): void {
    this.windLeft -= step;
    if (this.windLeft <= 0) {
      const [shortest, longest] = Snowfall.WIND_SPELL;
      this.windLeft = shortest + Math.random() * (longest - shortest);
      this.windTarget = (Math.random() * 2 - 1) * Snowfall.MAX_WIND;
    }
    this.wind += (this.windTarget - this.wind) * Math.min(1, Snowfall.WIND_EASING * step);
  }

  /** A new flake at the height `y`, anywhere across the window. */
  private flake(y: number): Flake {
    const random = (low: number, high: number) => low + Math.random() * (high - low);
    const variation = Snowfall.SPEED_VARIATION;
    return {
      x: random(0, this.width),
      y,
      size: random(Snowfall.MIN_SIZE, Snowfall.MAX_SIZE),
      speed: Snowfall.SPEED * random(1 - variation, 1 + variation),
      opacity: random(0.55, 0.95),
      drift: random(0.7, 1.3),
      swayWidth: random(4, 14),
      swaySpeed: random(0.4, 0.9),
      swayPhase: random(0, 2 * Math.PI),
      rotation: random(0, Math.PI / 3),
      spin: random(-0.3, 0.3),
    };
  }

  /** A flake of this size, drawn once at the screen's resolution. */
  private sprite(size: number): HTMLCanvasElement {
    let sprite = this.sprites.get(size);
    if (sprite) return sprite;
    sprite = document.createElement('canvas');
    const pixels = Math.ceil(size * this.ratio);
    sprite.width = sprite.height = pixels;
    const context = sprite.getContext('2d')!;
    const centre = pixels / 2;
    const gradient = context.createRadialGradient(centre, centre, 0, centre, centre, centre);
    // Solid for the inner part of each arm, then fading out to the tip.
    gradient.addColorStop(0, this.color);
    gradient.addColorStop(0.4, this.color);
    gradient.addColorStop(1, 'transparent');
    context.strokeStyle = gradient;
    context.lineWidth = Math.max(1, size / 12) * 1.3 * this.ratio;
    context.lineCap = 'round';
    context.beginPath();
    for (let arm = 0; arm < 6; arm++) {
      const angle = (arm * Math.PI) / 3;
      context.moveTo(centre, centre);
      context.lineTo(centre + Math.sin(angle) * centre, centre - Math.cos(angle) * centre);
    }
    context.stroke();
    this.sprites.set(size, sprite);
    return sprite;
  }
}
