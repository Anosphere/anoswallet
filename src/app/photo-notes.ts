/**
 * What a picked photo's own file says about the photo: the day and time
 * it was taken, and the place. A camera writes both into a JPEG file as
 * notes (Exif), in front of the picture's own data. The upload of
 * keepers (keepers.service) and a save with a photo in an anoTool
 * (anotools.service) read them and send them in the signed request,
 * beside the picture: the kept pictures are drawn anew, by the server
 * that the masterpod has draw them or, for a tool that keeps small
 * pictures, by the wallet first (redrawImage in images.ts), and a
 * drawing keeps the pixels and nothing else of the file. Nothing else
 * of the notes is read: not the camera, not the turn of the picture,
 * which whoever draws the photo reads by itself.
 *
 * No package. Every read is held against the length of what was read, so
 * a damaged file gives "nothing found" and never an error. A file that
 * is no JPEG gives nothing.
 */

/** What readPhotoNotes finds. `takenAt` is YYYY-MM-DDTHH:MM:SS, as the camera wrote the day and time, with no time zone: the form in which the masterpod takes a keeper's day. Each field is null when the file does not name it. */
export interface PhotoNotes {
  takenAt: string | null;
  place: { latitude: number; longitude: number } | null;
}

/** How much of a file is read. The notes come first in a JPEG file, and one block of them is 65,535 bytes at the most, so they lie in this many bytes; notes that reach further are taken as not there. */
const HEAD_BYTES = 262_144;

/** The types of a note's value that are read here: text, a whole number of 32 bits, and a fraction of two such numbers. */
const ASCII = 2;
const LONG = 4;
const RATIONAL = 5;

/** One note of a directory: the type of its value, how many values, and where the value, or the place of the value, stands. */
interface Entry {
  type: number;
  count: number;
  valueAt: number;
}

/** The day and time a photo was taken and the place, read from the file's own notes. Never throws. */
export async function readPhotoNotes(file: Blob): Promise<PhotoNotes> {
  try {
    return notesOf(new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer()));
  } catch {
    return { takenAt: null, place: null };
  }
}

/** The notes out of the first bytes of a file. */
function notesOf(bytes: Uint8Array): PhotoNotes {
  const found: PhotoNotes = { takenAt: null, place: null };
  if (!(bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) return found;
  const block = exifBlock(bytes);
  if (block === null || block.length < 8) return found;
  const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
  const order = view.getUint16(0, false);
  if (order !== 0x4949 && order !== 0x4d4d) return found;
  const little = order === 0x4949;
  if (view.getUint16(2, little) !== 42) return found;
  const first = directory(view, view.getUint32(4, little), little);

  // The day and time: when the photo was taken, else when it was made into a file, else the file's own date.
  const exif = directory(view, pointerValue(view, first.get(0x8769), little), little);
  const taken = asciiValue(view, exif.get(0x9003), little) ?? asciiValue(view, exif.get(0x9004), little) ?? asciiValue(view, first.get(0x0132), little);
  if (taken !== null) found.takenAt = dayAndTime(taken);

  // The place: two angles, each as degrees, minutes and seconds, and the half of the earth each is on.
  const gps = directory(view, pointerValue(view, first.get(0x8825), little), little);
  const latitude = degrees(view, gps.get(0x0002), little);
  const longitude = degrees(view, gps.get(0x0004), little);
  const northOrSouth = asciiValue(view, gps.get(0x0001), little);
  const eastOrWest = asciiValue(view, gps.get(0x0003), little);
  if (
    latitude !== null &&
    longitude !== null &&
    (northOrSouth === 'N' || northOrSouth === 'S') &&
    (eastOrWest === 'E' || eastOrWest === 'W') &&
    latitude <= 90 &&
    longitude <= 180 &&
    !(latitude === 0 && longitude === 0)
  ) {
    found.place = { latitude: northOrSouth === 'S' ? -latitude : latitude, longitude: eastOrWest === 'W' ? -longitude : longitude };
  }
  return found;
}

/** The block of notes of a JPEG file, the part after "Exif" and two zero bytes, or null when the file has none before the picture's own data begins. */
function exifBlock(bytes: Uint8Array): Uint8Array | null {
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xda || marker === 0xd9) return null;
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    if (length < 2 || at + 2 + length > bytes.length) return null;
    if (marker === 0xe1 && length >= 8 && bytes[at + 4] === 0x45 && bytes[at + 5] === 0x78 && bytes[at + 6] === 0x69 && bytes[at + 7] === 0x66 && bytes[at + 8] === 0 && bytes[at + 9] === 0) {
      return bytes.subarray(at + 10, at + 2 + length);
    }
    at += 2 + length;
  }
  return null;
}

/** One directory of the block, by each note's number. A place outside the block gives an empty directory. */
function directory(view: DataView, at: number, little: boolean): Map<number, Entry> {
  const entries = new Map<number, Entry>();
  if (at < 8 || at + 2 > view.byteLength) return entries;
  const count = view.getUint16(at, little);
  if (count > 500) return entries;
  for (let i = 0; i < count; i += 1) {
    const entry = at + 2 + i * 12;
    if (entry + 12 > view.byteLength) break;
    entries.set(view.getUint16(entry, little), { type: view.getUint16(entry + 2, little), count: view.getUint32(entry + 4, little), valueAt: entry + 8 });
  }
  return entries;
}

/** A note's text, up to its zero byte; null when the note is no text, is longer than 200 characters, lies outside the block or holds a character that is no plain letter, digit or sign. */
function asciiValue(view: DataView, entry: Entry | undefined, little: boolean): string | null {
  if (!entry || entry.type !== ASCII || entry.count < 1 || entry.count > 200) return null;
  const at = entry.count <= 4 ? entry.valueAt : view.getUint32(entry.valueAt, little);
  if (at + entry.count > view.byteLength) return null;
  let text = '';
  for (let i = 0; i < entry.count; i += 1) {
    const code = view.getUint8(at + i);
    if (code === 0) break;
    if (code < 0x20 || code > 0x7e) return null;
    text += String.fromCharCode(code);
  }
  return text;
}

/** Where another directory stands, from the note that points at it; 0 when there is no such note. */
function pointerValue(view: DataView, entry: Entry | undefined, little: boolean): number {
  if (!entry || entry.type !== LONG || entry.count !== 1) return 0;
  return view.getUint32(entry.valueAt, little);
}

/** An angle in degrees from a note of three fractions, the degrees, the minutes and the seconds; null when the note is not that. */
function degrees(view: DataView, entry: Entry | undefined, little: boolean): number | null {
  if (!entry || entry.type !== RATIONAL || entry.count !== 3) return null;
  const at = view.getUint32(entry.valueAt, little);
  if (at + 24 > view.byteLength) return null;
  let total = 0;
  for (let i = 0; i < 3; i += 1) {
    const top = view.getUint32(at + i * 8, little);
    const bottom = view.getUint32(at + i * 8 + 4, little);
    if (bottom === 0) return null;
    total += top / bottom / 60 ** i;
  }
  return total;
}

/** A camera's day and time, "2024:08:30 13:38:27", as YYYY-MM-DDTHH:MM:SS; null when the text has another form, or names a day or a time that the calendar and the clock do not have, or a year before 1000. */
function dayAndTime(text: string): string | null {
  const parts = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(text);
  if (parts === null || parts[1] < '1000') return null;
  const value = `${parts[1]}-${parts[2]}-${parts[3]}T${parts[4]}:${parts[5]}:${parts[6]}`;
  const date = new Date(`${value}Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 19) === value ? value : null;
}
