import { CryptoService } from './services/crypto.service';
import { MasterpodApiService } from './services/masterpod-api.service';

/**
 * The sending of one video of an edit of anoCut to the masterpod, in
 * parts. It works as the sending of every other video of this wallet
 * does (video-upload.ts), and it is a sender of its own because an
 * edit's video is started and refused in other words: its start names
 * an edit and a place and is answered with no state, and a place that
 * holds another file is emptied first.
 *
 * The wallet sends the file that the phone hands over for a picked
 * video, as it is. First the start (/start-anocut-video), which the
 * masterpod answers with how many bytes one part holds and with the byte
 * at which to begin. Then each part in a request of its own
 * (/add-anocut-part): a form with the signed request, which names the
 * part's number of bytes and the SHA-256 of them, and the bytes. The
 * masterpod answers each part with how many bytes of the file the
 * editing server has. So a connection that is lost costs one part: that
 * part is sent again every RESEND_WAIT_MS until it gets through, for as
 * long as the wallet is open, and a part that had arrived although its
 * answer never came is answered with the byte at which to go on.
 */

/** How long the wallet waits for the masterpod's answer to the start of a video, and to the request that empties a place. */
const START_TIMEOUT_MS = 30_000;

/** How long the wallet waits for the masterpod's answer to one part: as long as a part may take to arrive on a slow connection, and the time that the masterpod gives the editing server. */
const PART_TIMEOUT_MS = 360_000;

/** A part that did not get through, and a start that was not answered, is sent again after this long. */
const RESEND_WAIT_MS = 5_000;

/** The time that is left is said once this much of the upload's time has passed, so that the first seconds do not set the number. */
const ESTIMATE_AFTER_MS = 8_000;

/**
 * How the sending of a video ended. `uploaded`: the file is whole at the
 * editing server. `underWay`: the edit is being made, and nothing can be
 * sent into it. `gone`: the pod has no edit of that id any more.
 * `tooLarge`: the file has more bytes than the masterpod takes. `off`:
 * the masterpod has anoCut off. `failed`: the upload could not go on,
 * and a second try of the same request would not change that. `left`:
 * the caller said that the video is no longer its own, and nothing more
 * was sent.
 */
export type AnoCutSent = { end: 'uploaded' | 'underWay' | 'gone' | 'tooLarge' | 'off' | 'failed' | 'left' };

/**
 * What the sender asks of its caller and tells it while it works.
 * `mine` is asked before and after every request: false once the video
 * was taken out, or the pod that picked it is no longer the one that is
 * logged in. `stands` is told where the upload stands: `uploading` with
 * how many bytes the editing server has and, once it can be told, about
 * how many minutes are left; `waiting` while a request waits to be sent
 * again; and `full` while it waits because the editing server has no
 * room for the part.
 */
export interface AnoCutSending {
  mine(): boolean;
  stands(state: 'uploading' | 'waiting' | 'full', sent: number | null, minutesLeft: number | null): void;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The masterpod's word in a refusal, or nothing. */
function reasonIn(body: unknown): string {
  const error = (body as { error?: unknown } | null)?.error;
  return typeof error === 'string' ? error : '';
}

/** True for an answer after which the same request is sent again: none at all, a server on the way that answered in the masterpod's place, a request that took longer to arrive than a server allows, and the masterpod's own word that it cannot take the request at this moment. 503 anocut is off is not one of them. */
function again(status: number, reason: string): boolean {
  return status === 0 || status === 408 || status === 502 || status === 504 || (status === 503 && reason !== 'anocut is off');
}

/** How a refusal that a second try would not change ends the sending. */
function refused(status: number, reason: string): AnoCutSent {
  if (status === 409 && reason === 'edit under way') return { end: 'underWay' };
  if (status === 404 && reason === 'edit not found') return { end: 'gone' };
  if (status === 413 && reason === 'video too large') return { end: 'tooLarge' };
  if (status === 503 && reason === 'anocut is off') return { end: 'off' };
  return { end: 'failed' };
}

/** A number of bytes of the file as an answer names it: a whole number from 0 to the file's own number of bytes, or null for anything else. */
function bytesIn(value: unknown, fileBytes: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= fileBytes ? value : null;
}

/**
 * Sends one file from its start to its last part, into the place `place`
 * of the edit `editId`, and says how that ended. The start is safe to
 * send again: the masterpod answers a start of a video that the editing
 * server has parts of with the byte at which to go on.
 */
export async function sendAnoCutVideo(api: MasterpodApiService, crypto: CryptoService, editId: string, place: number, file: File, sending: AnoCutSending): Promise<AnoCutSent> {
  let at = 0;
  let partBytes = 0;
  let emptied = false;
  for (;;) {
    if (!sending.mine()) return { end: 'left' };
    const res = await api.startAnoCutVideo(editId, place, file.size, START_TIMEOUT_MS);
    if (!sending.mine()) return { end: 'left' };
    if (res.ok) {
      const answer = res.body as unknown as { received?: unknown; partBytes?: unknown } | null;
      const received = bytesIn(answer?.received, file.size);
      if (received === null || typeof answer?.partBytes !== 'number' || !Number.isInteger(answer.partBytes) || answer.partBytes < 1) return { end: 'failed' };
      at = received;
      partBytes = answer.partBytes;
      break;
    }
    const reason = reasonIn(res.body);
    if (res.status === 409 && reason === 'another file' && !emptied) {
      // The place holds a file of another length: it is taken out, once, and the start is sent again.
      emptied = true;
      const out = await api.removeAnoCutVideo(editId, place, START_TIMEOUT_MS);
      if (!sending.mine()) return { end: 'left' };
      if (out.ok) continue;
      const why = reasonIn(out.body);
      if (!again(out.status, why)) return refused(out.status, why);
      emptied = false;
    } else if (!again(res.status, reason)) {
      return refused(res.status, reason);
    }
    sending.stands(res.status === 503 && reason === 'anocut busy' ? 'full' : 'waiting', null, null);
    await sleep(RESEND_WAIT_MS);
  }

  // The parts, one after the other, each beginning at the byte that the masterpod named last.
  const startedAt = Date.now();
  const startedWith = at;
  sending.stands('uploading', at, null);
  while (at < file.size) {
    if (!sending.mine()) return { end: 'left' };
    const part = file.slice(at, Math.min(file.size, at + partBytes));
    let partSha256: string;
    try {
      partSha256 = await crypto.sha256OfBytes(await part.arrayBuffer());
    } catch {
      // The phone no longer hands the file out.
      return { end: 'failed' };
    }
    if (!sending.mine()) return { end: 'left' };
    const res = await api.addAnoCutPart({ editId, place, at, partBytes: part.size, partSha256, fileBytes: file.size }, part, PART_TIMEOUT_MS);
    if (!sending.mine()) return { end: 'left' };
    const received = bytesIn((res.body as unknown as { received?: unknown } | null)?.received, file.size);
    if (res.ok && received !== null && received > at) {
      at = received;
      const passed = Date.now() - startedAt;
      const rate = passed >= ESTIMATE_AFTER_MS ? (at - startedWith) / passed : 0;
      sending.stands('uploading', at, rate > 0 ? Math.max(1, Math.ceil((file.size - at) / rate / 60_000)) : null);
      continue;
    }
    const reason = reasonIn(res.body);
    if (res.status === 409 && reason === 'wrong place' && received !== null && received !== at) {
      // The editing server stands elsewhere: a part had arrived although its answer never came.
      at = received;
      sending.stands('uploading', at, null);
      continue;
    }
    // An answer with a 200 that names no byte after this part's first one is no answer to go on from.
    if (res.ok || !again(res.status, reason)) return res.ok ? { end: 'failed' } : refused(res.status, reason);
    sending.stands(res.status === 503 && reason === 'anocut busy' ? 'full' : 'waiting', null, null);
    await sleep(RESEND_WAIT_MS);
  }
  return { end: 'uploaded' };
}
