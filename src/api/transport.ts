/**
 * Where the app reads Quran content from.
 *
 * Nowhere remote. The Quran Foundation API is a build-time dependency:
 * `npm run fetch:data` snapshots all of it into public/data, and the app reads
 * those files at runtime. No OAuth, no client secret, no proxy, and nothing to
 * configure before the app works.
 *
 * That removes the constraint this module used to exist for. The OAuth2 token
 * endpoint sends no CORS headers and takes a client secret, so a browser could
 * never call it directly and something server-side had to sign every request.
 * With the data frozen there is no request to sign.
 *
 * Audio is the one thing still fetched over the network: the MP3s live on
 * Quran Foundation's CDN and are far too large to bundle (~1.5GB per reciter).
 * Their URLs come from the snapshot, and the CDN needs no credential.
 */

/**
 * Root of the frozen snapshot, bundled into the APK under public/data.
 *
 * Relative, not `/data` as on the desktop: there is no server here, and the
 * snapshot sits beside the page. A leading slash would resolve against the
 * scheme root Android serves the webview from rather than the site.
 */
export const DATA_PATH = 'data';
