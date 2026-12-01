import { normalizePartNumber } from '../verification/part-number.js';
import type { ImageSearchProvider } from '../search/search.types.js';

const DEFAULT_MAX_ENTRIES = 500;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const SEARCH_TIMEOUT_MS = 20_000;

/** Injection token for the PartImageService. */
export const PART_IMAGE_SERVICE = Symbol('PART_IMAGE_SERVICE');

export interface PartImageOptions {
  /** How many parts are remembered before the oldest is forgotten. */
  readonly maxEntries?: number;
  /** How long an answer, including "no picture", is trusted. */
  readonly ttlMs?: number;
  /** Clock, replaceable in tests. */
  readonly now?: () => number;
}

interface Remembered {
  readonly savedAt: number;
  readonly images: readonly string[];
}

/**
 * Finds pictures of a part on the web. Each search costs a Tavily credit, so answers are
 * remembered (also "nothing found"), and simultaneous requests for one part share a search.
 * Failures are not remembered, so a later request can succeed.
 */
export class PartImageService {
  private readonly remembered = new Map<string, Remembered>();
  private readonly inFlight = new Map<string, Promise<readonly string[]>>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(
    private readonly images: ImageSearchProvider,
    options: PartImageOptions = {},
  ) {
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    this.now = options.now ?? Date.now;
  }

  find(brand: string, partNumber: string): Promise<readonly string[]> {
    const key = `${brand.trim().toLowerCase()}|${normalizePartNumber(partNumber)}`;

    const known = this.remembered.get(key);
    if (known && this.now() - known.savedAt < this.ttlMs) {
      return Promise.resolve(known.images);
    }

    const running = this.inFlight.get(key);
    if (running) return running;

    const search = this.images
      .searchImages(
        `${brand.trim()} ${partNumber.trim()}`,
        AbortSignal.timeout(SEARCH_TIMEOUT_MS),
      )
      .then((found) => {
        this.remember(key, found);
        return found;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });
    this.inFlight.set(key, search);
    return search;
  }

  private remember(key: string, images: readonly string[]): void {
    this.remembered.delete(key);
    this.remembered.set(key, { savedAt: this.now(), images });
    while (this.remembered.size > this.maxEntries) {
      const oldest = this.remembered.keys().next();
      if (oldest.done) break;
      this.remembered.delete(oldest.value);
    }
  }
}
