import { DATA_PATH } from './transport';

export class ApiError extends Error {
  readonly status: number;
  readonly path: string;

  constructor(message: string, status: number, path: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.path = path;
  }
}

/**
 * Read one file from the frozen Quran Foundation snapshot in public/data.
 *
 * There is no API call here, and no credential. Everything the renderer draws
 * is immutable — the Quran text does not change, and a published recitation's
 * word timings do not change either — so the API is a build-time dependency
 * fetched by `npm run fetch:data`, not a runtime one.
 *
 * Kept as an async function returning the same shapes the endpoints always
 * returned, so every caller above this layer is unchanged.
 */
export async function apiGet<T>(
  path: string,
  init?: { signal?: AbortSignal }
): Promise<T> {
  const res = await fetch(`${DATA_PATH}${path}`, { signal: init?.signal });

  if (!res.ok) {
    throw new ApiError(
      // A missing file means the snapshot was never fetched or is incomplete,
      // which is a build problem rather than anything the user can retry.
      res.status === 404
        ? `${path} is not in the local data snapshot — run \`npm run fetch:data\``
        : `Request failed with ${res.status}`,
      res.status,
      path
    );
  }

  return res.json() as Promise<T>;
}

/**
 * Session-scoped memo for the catalogs, which every panel asks for.
 *
 * Still worth it against local files: this dedupes concurrent callers during
 * startup, when the control panel and the display both ask for chapters at
 * once.
 */
const memo = new Map<string, Promise<unknown>>();

export function apiGetCached<T>(path: string): Promise<T> {
  const hit = memo.get(path);
  if (hit) return hit as Promise<T>;

  // Deliberately not passing a signal: a cached resource is shared, so one
  // component unmounting must not cancel it for everyone else.
  const p = apiGet<T>(path).catch((err) => {
    memo.delete(path); // don't cache failures
    throw err;
  });
  memo.set(path, p);
  return p;
}
