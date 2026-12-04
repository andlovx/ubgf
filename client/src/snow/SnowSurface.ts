/**
 * Something on the page that snow cannot fall through: a picture, such as the
 * backgammon board or the silhouette of Uppsala, or the ground (the footer).
 * Flakes behind it are hidden, and flakes can land on its upper edge.
 *
 * For a picture the edge follows its shape: its pixels are read once per size,
 * column by column, so a flake lands on the dome of the castle and not on the
 * empty sky beside it. The ground is a flat edge with everything below it solid.
 * Positions are CSS pixels in the window, like the flakes.
 */
export class SnowSurface {
  /** Columns whose alpha is at or below this count as empty. */
  static readonly SOLID_ALPHA = 40;

  /** Per CSS pixel column of the element: the first and last solid row, or -1 for none. */
  private tops: Int16Array | null = null;
  private bottoms: Int16Array | null = null;
  private measured = '';
  /** False for a picture until its shape has been read, or found unreadable. */
  private known: boolean;
  private box: DOMRect;

  constructor(
    readonly element: HTMLElement,
    /** True for the ground: flat, and solid all the way down. */
    readonly ground: boolean,
    /** The share of the flakes reaching the edge that land on it; the rest pass behind. */
    readonly landing: number,
  ) {
    this.box = element.getBoundingClientRect();
    this.known = ground;
  }

  /** False once the element has left the page. */
  get present(): boolean {
    return this.element.isConnected;
  }

  get left(): number {
    return this.box.left;
  }

  get top(): number {
    return this.box.top;
  }

  /** Reads the element's place in the window; call once per frame. */
  update(): void {
    this.box = this.element.getBoundingClientRect();
    if (this.ground) return;
    const key = `${Math.round(this.box.width)}x${Math.round(this.box.height)}`;
    if (
      key !== this.measured &&
      this.element instanceof HTMLImageElement &&
      this.element.complete
    ) {
      this.measured = key;
      this.measure(this.element);
    }
  }

  /** The window y of the upper edge at window x, or undefined where there is nothing. */
  edgeAt(x: number): number | undefined {
    const column = Math.floor(x - this.box.left);
    // A picture whose shape is not yet known has no edge, rather than one at the top of its box.
    if (!this.known || column < 0 || column >= this.box.width) return undefined;
    if (!this.tops) return this.box.top;
    const top = this.tops[column] ?? -1;
    return top < 0 ? undefined : this.box.top + top;
  }

  /** True when the point is behind the surface. */
  hides(x: number, y: number): boolean {
    const top = this.edgeAt(x);
    if (top === undefined || y < top) return false;
    if (this.ground) return true;
    const bottom = this.bottoms?.[Math.floor(x - this.box.left)] ?? this.box.height;
    return y <= this.box.top + bottom;
  }

  /**
   * Fills the surface's shape on the context, in window coordinates, so that what was
   * drawn behind it can be erased: the ground down to the bottom, a picture column by
   * column, or its whole box while its shape is unknown.
   */
  cover(context: CanvasRenderingContext2D, bottom: number): void {
    const { left, top, width, height } = this.box;
    if (this.ground) {
      context.fillRect(left, top, width, Math.max(0, bottom - top));
    } else if (!this.tops || !this.bottoms) {
      context.fillRect(left, top, width, height);
    } else {
      for (let column = 0; column < this.tops.length; column++) {
        const first = this.tops[column] ?? -1;
        if (first < 0) continue;
        const last = this.bottoms[column] ?? first;
        context.fillRect(left + column, top + first, 1, last - first + 1);
      }
    }
  }

  /** Finds the solid rows of each column, drawing the picture as the page shows it. */
  private measure(image: HTMLImageElement): void {
    const width = Math.round(this.box.width);
    const height = Math.round(this.box.height);
    if (!width || !height || !image.naturalWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return;
    const { x, y, w, h } = SnowSurface.placement(image, width, height);
    context.drawImage(image, x, y, w, h);
    let pixels: Uint8ClampedArray;
    try {
      pixels = context.getImageData(0, 0, width, height).data;
    } catch {
      // A picture from another site cannot be read; its box is used instead.
      this.tops = this.bottoms = null;
      this.known = true;
      return;
    }
    const tops = new Int16Array(width).fill(-1);
    const bottoms = new Int16Array(width).fill(-1);
    for (let column = 0; column < width; column++) {
      for (let row = 0; row < height; row++) {
        if ((pixels[(row * width + column) * 4 + 3] ?? 0) > SnowSurface.SOLID_ALPHA) {
          if (tops[column] === -1) tops[column] = row;
          bottoms[column] = row;
        }
      }
    }
    this.tops = tops;
    this.bottoms = bottoms;
    this.known = true;
  }

  /** Where the picture is drawn in its box, following `object-fit` and `object-position`. */
  private static placement(image: HTMLImageElement, width: number, height: number) {
    const style = getComputedStyle(image);
    if (style.objectFit !== 'cover' && style.objectFit !== 'contain') {
      return { x: 0, y: 0, w: width, h: height };
    }
    const scale = (style.objectFit === 'cover' ? Math.max : Math.min)(
      width / image.naturalWidth,
      height / image.naturalHeight,
    );
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    const [px = 0.5, py = 0.5] = style.objectPosition
      .split(' ')
      .map((part) => parseFloat(part) / 100)
      .map((share) => (isNaN(share) ? 0.5 : share));
    return { x: (width - w) * px, y: (height - h) * py, w, h };
  }
}
