import fs from 'node:fs/promises';
import path from 'node:path';

export interface StoredImage {
  name: string;
  /** Where the browser fetches it; this is what goes into a page's Markdown. */
  url: string;
  size: number;
  updatedAt: string;
}

/**
 * The accepted formats, recognised by the file's first bytes rather than by
 * its name or the browser's claim. SVG is deliberately absent: an SVG can
 * carry scripts, which would run on this site when the file is opened.
 */
const FORMATS: { extension: string; matches: (data: Buffer) => boolean }[] = [
  { extension: 'png', matches: (data) => data.subarray(0, 8).equals(PNG_SIGNATURE) },
  { extension: 'jpg', matches: (data) => data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff },
  { extension: 'gif', matches: (data) => /^GIF8[79]a/.test(data.toString('latin1', 0, 6)) },
  {
    extension: 'webp',
    matches: (data) =>
      data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP',
  },
];
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Like page slugs, this pattern is what keeps image paths inside the images directory. */
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:png|jpg|gif|webp)$/;

/** Images uploaded in the page editor, stored as files and served under `URL_PREFIX`. */
export class ImageStore {
  static readonly URL_PREFIX = '/media';
  static readonly MAX_BYTES = 10 * 1024 * 1024;

  constructor(readonly dir: string) {}

  static isValidName(name: string): boolean {
    return name.length <= 100 && NAME_PATTERN.test(name);
  }

  /** The file extension for image data in an accepted format, or undefined for anything else. */
  static extensionOf(data: Buffer): string | undefined {
    return FORMATS.find((candidate) => candidate.matches(data))?.extension;
  }

  /** A safe, readable file name stem from whatever the uploaded file was called. */
  private static stem(originalName: string): string {
    const stem = path
      .parse(originalName)
      .name.normalize('NFKD')
      .replace(/[̀-ͯ]/g, '') // å, ä, ö and other accented letters lose their marks
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .replace(/-+$/, '');
    return stem || 'bild';
  }

  private async describe(name: string): Promise<StoredImage> {
    const stat = await fs.stat(path.join(this.dir, name));
    return {
      name,
      url: `${ImageStore.URL_PREFIX}/${name}`,
      size: stat.size,
      updatedAt: stat.mtime.toISOString(),
    };
  }

  /**
   * Stores an uploaded file under a new name and returns it, or returns
   * undefined when the data is not an image in one of the accepted formats.
   * An existing image is never overwritten: a number is added to the name.
   */
  async save(originalName: string, data: Buffer): Promise<StoredImage | undefined> {
    const extension = ImageStore.extensionOf(data);
    if (!extension) return undefined;

    await fs.mkdir(this.dir, { recursive: true });
    const stem = ImageStore.stem(originalName);
    for (let attempt = 1; ; attempt++) {
      const name = `${attempt === 1 ? stem : `${stem}-${attempt}`}.${extension}`;
      try {
        // `wx` fails if the file exists, so two uploads can never share a name.
        await fs.writeFile(path.join(this.dir, name), data, { flag: 'wx' });
        return await this.describe(name);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      }
    }
  }

  /** Newest first. */
  async list(): Promise<StoredImage[]> {
    let names: string[];
    try {
      names = await fs.readdir(this.dir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      return [];
    }
    const images = await Promise.all(
      names.filter((name) => ImageStore.isValidName(name)).map((name) => this.describe(name)),
    );
    return images.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async delete(name: string): Promise<boolean> {
    if (!ImageStore.isValidName(name)) return false;
    try {
      await fs.unlink(path.join(this.dir, name));
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      return false;
    }
  }
}
