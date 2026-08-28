/**
 * Reads a .qsd design archive in the browser.
 *
 * A .qsd is a zip written with ZIP_STORED — no compression — because its
 * payload is nearly all video, which deflating would not shrink. That is what
 * makes this ~70 lines and not a dependency: every entry can be sliced
 * straight out of the buffer.
 *
 * Read from the central directory rather than by scanning for local headers:
 * the central directory is the authoritative index, and a local header alone
 * can lie about its sizes when a data descriptor follows.
 *
 * This mirrors server/routes/qurs.ts, which does the same job in Node for the
 * desktop app's importer. Kept separate rather than shared because that one is
 * built on node:fs Buffers and this one has a DataView and no filesystem.
 */

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

/** Refuses anything larger — a design is tens of megabytes, not gigabytes. */
export const MAX_QSD_BYTES = 512 * 1024 * 1024;

export class QsdError extends Error {}

/**
 * Every file in the archive, by name.
 *
 * Entries with a path separator are dropped: the tool writes a flat archive,
 * so anything nested is either not ours or is trying to escape the folder it
 * would be written into.
 */
export function readQsd(buf: ArrayBuffer): Map<string, Uint8Array> {
  if (buf.byteLength > MAX_QSD_BYTES) throw new QsdError('That file is too large to be a design.');
  if (buf.byteLength < 22) throw new QsdError('That file is not a design.');

  const view = new DataView(buf);
  const u8 = new Uint8Array(buf);

  // The end-of-central-directory record is last, after a comment of unknown
  // length, so it is found by scanning back for its signature.
  let eocd = -1;
  const floor = Math.max(0, buf.byteLength - 22 - 0xffff);
  for (let i = buf.byteLength - 22; i >= floor; i--) {
    if (view.getUint32(i, true) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new QsdError('That file is not a design.');

  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);

  const out = new Map<string, Uint8Array>();
  const decoder = new TextDecoder();

  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.byteLength || view.getUint32(p, true) !== CEN_SIG) {
      throw new QsdError('That design file is damaged.');
    }
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localAt = view.getUint32(p + 42, true);
    const name = decoder.decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/') || /[/\\]/.test(name)) continue;
    if (method !== 0) {
      throw new QsdError('That design uses compression this app cannot read.');
    }

    // The local header's own name and extra lengths decide where data starts;
    // they are not required to match the central directory's.
    if (view.getUint32(localAt, true) !== LOC_SIG) {
      throw new QsdError('That design file is damaged.');
    }
    const dataAt =
      localAt + 30 + view.getUint16(localAt + 26, true) + view.getUint16(localAt + 28, true);
    if (dataAt + size > buf.byteLength) throw new QsdError('That design file is damaged.');

    out.set(name, u8.subarray(dataAt, dataAt + size));
  }

  return out;
}

/**
 * CRC-32, which the zip format requires per entry.
 *
 * Table built once on first use rather than at module load: the reader above
 * is what most sessions need, and only an export pays for this.
 */
let crcTable: Uint32Array | null = null;

function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[i] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = crcTable[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Writes a flat .qsd from a set of files.
 *
 * ZIP_STORED, matching what `readQsd` accepts and what the desktop tool
 * writes: the payload is nearly all video, so deflating it would cost CPU on
 * a phone to save almost nothing. Stored entries mean each file is copied in
 * verbatim and this stays arithmetic rather than a compression dependency.
 *
 * Flat by construction — the reader drops anything with a path separator, so
 * a name carrying one would produce an archive that cannot be read back.
 */
export async function writeQsd(files: Record<string, Blob>): Promise<Blob> {
  const encoder = new TextEncoder();
  const locals: BlobPart[] = [];
  const central: BlobPart[] = [];
  let offset = 0;
  let count = 0;

  for (const [name, blob] of Object.entries(files)) {
    if (/[/\\]/.test(name)) throw new QsdError(`"${name}" cannot go in a design archive.`);

    const nameBytes = encoder.encode(name);
    const data = new Uint8Array(await blob.arrayBuffer());
    const crc = crc32(data);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, LOC_SIG, true);
    local.setUint16(4, 20, true); // version needed
    local.setUint16(6, 0, true); // flags
    local.setUint16(8, 0, true); // stored
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    locals.push(local.buffer, nameBytes, data);

    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, CEN_SIG, true);
    cen.setUint16(4, 20, true); // version made by
    cen.setUint16(6, 20, true); // version needed
    cen.setUint16(10, 0, true); // stored
    cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, nameBytes.length, true);
    cen.setUint32(42, offset, true);
    central.push(cen.buffer, nameBytes);

    offset += 30 + nameBytes.length + data.length;
    count++;
  }

  const centralSize = central.reduce(
    (n, part) => n + (part instanceof ArrayBuffer ? part.byteLength : (part as Uint8Array).length),
    0
  );

  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, EOCD_SIG, true);
  eocd.setUint16(8, count, true);
  eocd.setUint16(10, count, true);
  eocd.setUint32(12, centralSize, true);
  eocd.setUint32(16, offset, true);

  return new Blob([...locals, ...central, eocd.buffer], { type: 'application/zip' });
}
