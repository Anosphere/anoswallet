/**
 * What the wallet reads from a video that a member has picked, before a
 * byte of it is sent: how long it is, and when it was filmed. Nothing
 * here leaves the phone.
 */

/** How long the browser's own player may take to say how long a picked video is. */
const FACTS_WAIT_MS = 8_000;

/** The seconds between the first day of 1904, from which a video's file counts its times, and the first day of 1970, from which a browser does. */
const SECONDS_1904_TO_1970 = 2_082_844_800;

/** How many boxes of a file, and of its `moov` box, are looked at for the time. */
const BOXES_MAX = 64;

/**
 * How long a picked video is, in seconds, and the width and the height
 * of its picture, read by a player of the page's own from an address of
 * the browser's own for the picked file (the page policy lets a player
 * read such an address: media-src blob:). Null when the browser's player
 * cannot read the file, or says nothing in FACTS_WAIT_MS: the video is
 * sent all the same, and the converting server says what it is.
 */
export function videoFacts(file: File): Promise<{ seconds: number; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const address = URL.createObjectURL(file);
    const player = document.createElement('video');
    let done = false;
    const end = (facts: { seconds: number; width: number; height: number } | null): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      player.removeAttribute('src');
      player.load();
      URL.revokeObjectURL(address);
      resolve(facts);
    };
    const timer = setTimeout(() => end(null), FACTS_WAIT_MS);
    player.preload = 'metadata';
    player.muted = true;
    player.onloadedmetadata = () => end(Number.isFinite(player.duration) && player.duration > 0 ? { seconds: player.duration, width: player.videoWidth, height: player.videoHeight } : null);
    player.onerror = () => end(null);
    player.src = address;
  });
}

/** A whole number of 32 bits, the high byte first, at `at`. */
function number32(bytes: Uint8Array, at: number): number {
  return ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
}

/** A box's head at `at` of a file: its type, where its content begins and where the box ends. Null when the file has no box there. */
async function boxAt(file: Blob, at: number, end: number): Promise<{ type: string; content: number; end: number } | null> {
  if (at + 8 > end) return null;
  const head = new Uint8Array(await file.slice(at, Math.min(end, at + 16)).arrayBuffer());
  if (head.length < 8) return null;
  const type = String.fromCharCode(head[4], head[5], head[6], head[7]);
  let size = number32(head, 0);
  let content = at + 8;
  if (size === 1) {
    // A box of more than four gigabytes names its size in the eight bytes after its type.
    if (head.length < 16) return null;
    size = number32(head, 8) * 4_294_967_296 + number32(head, 12);
    content = at + 16;
  } else if (size === 0) {
    size = end - at;
  }
  return size < content - at || at + size > end ? null : { type, content, end: at + size };
}

/**
 * The moment that a video's own file names as its making, in
 * milliseconds as a browser counts them: the creation time of the box
 * `mvhd` inside the box `moov`, which an iPhone's and an Android phone's
 * video file have. Null for a file that has none, names none, or is
 * built another way. Only the boxes' heads are read, a few bytes each.
 */
export async function fileTime(file: Blob): Promise<number | null> {
  try {
    let at = 0;
    for (let n = 0; n < BOXES_MAX; n += 1) {
      const box = await boxAt(file, at, file.size);
      if (box === null) return null;
      if (box.type === 'moov') {
        let inside = box.content;
        for (let m = 0; m < BOXES_MAX; m += 1) {
          const child = await boxAt(file, inside, box.end);
          if (child === null) return null;
          if (child.type === 'mvhd') {
            const body = new Uint8Array(await file.slice(child.content, Math.min(child.end, child.content + 12)).arrayBuffer());
            if (body.length < 12) return null;
            // Version 1 counts the seconds in 64 bits, version 0 in 32.
            const seconds = body[0] === 1 ? number32(body, 4) * 4_294_967_296 + number32(body, 8) : number32(body, 4);
            return seconds === 0 ? null : (seconds - SECONDS_1904_TO_1970) * 1000;
          }
          inside = child.end;
        }
        return null;
      }
      at = box.end;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * When a picked video was filmed, as far as the phone says it. A phone
 * says it in one of two places, and which one differs: an iPhone hands
 * the page a copy of the video that it makes at the pick, whose own
 * time is the moment of the pick, and names the video's own moment as
 * the file's date (File.lastModified); an Android phone hands the file
 * as it is, whose own time is the video's, under the moment of the pick
 * as the file's date. So the older of the two is the video's, when it is
 * more than a minute old. Null when neither is: the phone named no
 * moment, and the video gets the moment of its upload, as a photo with
 * no date does.
 */
export async function filmedAt(file: File, now = Date.now()): Promise<Date | null> {
  const moments = [file.lastModified, await fileTime(file)].filter((moment): moment is number => typeof moment === 'number' && Number.isFinite(moment) && moment > 0 && moment < now - 60_000);
  return moments.length === 0 ? null : new Date(Math.min(...moments));
}

/** A length as a player shows it: 3:00 for three minutes, 0:07 for seven seconds, 1:02:05 from an hour on. */
export function videoLength(milliseconds: number): string {
  const seconds = Math.max(0, Math.round(milliseconds / 1000));
  const two = (n: number): string => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`;
}
