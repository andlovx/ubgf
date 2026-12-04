/**
 * Pictures side by side in page text (a paragraph with several pictures, see
 * styles.css) are made the same height: each gets a share of the row's width
 * in proportion to its own width over its height, as the `--ratio` property
 * that styles.css uses as its flex-grow.
 */
export class PictureRow {
  static readonly SELECTOR = 'p:has(> :is(img, .figure) ~ :is(img, .figure)) > :is(img, .figure)';

  /** Sets the ratio of every picture in a row, now or once it has loaded. */
  static fit(container: HTMLElement): void {
    container.querySelectorAll<HTMLElement>(PictureRow.SELECTOR).forEach((item) => {
      const image = item instanceof HTMLImageElement ? item : item.querySelector('img');
      if (!image) return;
      const apply = () => {
        if (image.naturalWidth && image.naturalHeight) {
          item.style.setProperty('--ratio', String(image.naturalWidth / image.naturalHeight));
        }
      };
      if (image.complete) apply();
      else image.addEventListener('load', apply, { once: true });
    });
  }
}
