/** How one kind of comet looks and moves. */
interface Kind {
  /** Seconds it is seen, and seconds it takes to fade in and to fade out. */
  duration: number;
  fadeIn: number;
  fadeOut: number;
  /** How far it travels while it is seen, as a share of the window's width. */
  travel: number;
  /** The length of the tail and its width at the head, in CSS pixels. */
  tail: number;
  tailWidth: number;
  /** A softer, wider tail around the bright one, or none. */
  softTail: boolean;
  /** The radius of the glow around the head and of the head itself. */
  glow: number;
  head: number;
}

/**
 * Something gliding across the sky over the page now and then while the snow
 * falls: mostly a shooting star, a thin streak that is gone in a second, and
 * now and then a comet, a bright head with a soft glow and a long tail, that
 * glides by in a few seconds. Both cross the upper part of the window down to
 * the left, fading in and out. `Snowfall` moves and draws them.
 */
export class Comet {
  /** Seconds from the snow starting to the first one, which is always a shooting star. */
  static readonly FIRST = 3;
  /** Seconds from one to the next, at least and at most, drawn anew each time. */
  static readonly INTERVAL = [5, 12] as const;
  /** The share of them that are shooting stars. */
  static readonly SHOOTING_STARS = 2 / 3;
  /** The direction the tail points from the head: up and to the right, in degrees. */
  static readonly ANGLE = 20;

  static readonly SHOOTING_STAR: Kind = {
    duration: 0.9,
    fadeIn: 0.15,
    fadeOut: 0.35,
    travel: 0.3,
    tail: 240,
    tailWidth: 2.2,
    softTail: false,
    glow: 5,
    head: 1.5,
  };
  static readonly COMET: Kind = {
    duration: 2.8,
    fadeIn: 0.4,
    fadeOut: 0.8,
    travel: 0.32,
    tail: 300,
    tailWidth: 3,
    softTail: true,
    glow: 17,
    head: 3,
  };

  /** Seconds until the next one: somewhere between the shortest and longest interval. */
  static interval(): number {
    const [shortest, longest] = Comet.INTERVAL;
    return shortest + Math.random() * (longest - shortest);
  }

  private age = 0;
  private readonly kind: Kind;
  private readonly x: number;
  private readonly y: number;
  private readonly speed: number;

  /**
   * A shooting star or a comet, starting somewhere in the upper right part of a window
   * of this size. The first one is always a shooting star.
   */
  constructor(width: number, height: number, first = false) {
    this.kind = first || Math.random() < Comet.SHOOTING_STARS ? Comet.SHOOTING_STAR : Comet.COMET;
    this.x = width * (0.45 + Math.random() * 0.5);
    this.y = height * (0.18 + Math.random() * 0.22);
    this.speed = (width * this.kind.travel) / this.kind.duration;
  }

  /** False once it has crossed and faded out. */
  get alive(): boolean {
    return this.age < this.kind.duration;
  }

  move(step: number): void {
    this.age += step;
  }

  draw(context: CanvasRenderingContext2D, ratio: number, color: string): void {
    const angle = (Comet.ANGLE * Math.PI) / 180;
    // The tail points from the head up to the right; the head moves the other way.
    const dx = Math.cos(angle);
    const dy = -Math.sin(angle);
    const travelled = this.speed * this.age;
    const hx = this.x - dx * travelled;
    const hy = this.y - dy * travelled;
    const { kind } = this;
    const alpha = Math.min(1, this.age / kind.fadeIn, (kind.duration - this.age) / kind.fadeOut);
    if (alpha <= 0) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.globalAlpha = alpha;
    // A comet's soft, wide tail, and the thin bright one inside it.
    if (kind.softTail) Comet.tail(context, hx, hy, dx, dy, kind.tail * 1.25, 9, 0.5, color);
    Comet.tail(context, hx, hy, dx, dy, kind.tail, kind.tailWidth, 0.9, color);
    const glow = context.createRadialGradient(hx, hy, 0, hx, hy, kind.glow);
    glow.addColorStop(0, color);
    glow.addColorStop(1, 'transparent');
    context.globalAlpha = alpha * 0.8;
    context.fillStyle = glow;
    context.beginPath();
    context.arc(hx, hy, kind.glow, 0, 2 * Math.PI);
    context.fill();
    context.globalAlpha = alpha;
    context.fillStyle = color;
    context.beginPath();
    context.arc(hx, hy, kind.head, 0, 2 * Math.PI);
    context.fill();
  }

  /** A tail that narrows from `width` at the head to a point, and fades out along its length. */
  private static tail(
    context: CanvasRenderingContext2D,
    hx: number,
    hy: number,
    dx: number,
    dy: number,
    length: number,
    width: number,
    opacity: number,
    color: string,
  ): void {
    const tx = hx + dx * length;
    const ty = hy + dy * length;
    // Across the tail: perpendicular to its direction.
    const nx = -dy * (width / 2);
    const ny = dx * (width / 2);
    const gradient = context.createLinearGradient(hx, hy, tx, ty);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'transparent');
    const alpha = context.globalAlpha;
    context.globalAlpha = alpha * opacity;
    context.fillStyle = gradient;
    context.beginPath();
    context.moveTo(hx + nx, hy + ny);
    context.lineTo(tx, ty);
    context.lineTo(hx - nx, hy - ny);
    context.closePath();
    context.fill();
    context.globalAlpha = alpha;
  }
}
