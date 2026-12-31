import { CryptoService } from './services/crypto.service';
import { MasterpodApiService, VideoUploadStart } from './services/masterpod-api.service';

/**
 * The sending of one video's file to the masterpod, in parts: what the
 * uploads of a video keeper, of a post's video and of a chat's video
 * share. A video of an edit of anoCut has a sender of its own
 * (anocut-upload.ts).
 *
 * The wallet sends the file that the phone hands over for a picked
 * video, as it is. First the start (/start-video-upload), which the
 * masterpod answers with how many bytes one part holds and with the byte
 * at which to begin. Then each part in a request of its own
 * (/add-video-part): a form with the signed request, which names the
 * part's number of bytes and the SHA-256 of them, and the bytes. The
 * masterpod answers each part with how many bytes of the file it has. So
 * a connection that is lost costs one part: that part is sent again
 * every RESEND_WAIT_MS until it gets through, for as long as the wallet
 * is open, and a part that had arrived although its answer never came is
 * answered with the byte at which to go on.
 */

/** How long the wallet waits for the masterpod's answer to the start of an upload. */
const START_TIMEOUT_MS = 30_000;

/** How long the wallet waits for the masterpod's answer to one part: as long as a part may take to arrive on a slow connection, and the 20 seconds that the masterpod gives the converting server. */
const PART_TIMEOUT_MS = 360_000;

/** A part that did not get through, and a start that was not answered, is sent again after this long. */
const RESEND_WAIT_MS = 5_000;

/** The time that is left is said once this much of the upload's time has passed, so that the first seconds do not set the number. */
const ESTIMATE_AFTER_MS = 8_000;

/**
 * How the sending of a file ended. `uploaded`: the file is whole at the
 * masterpod. `ended`: the masterpod has stopped the upload, because the
 * pod started another one or an hour passed after its last part.
 * `limit`: the pod has its videos of 24 hours, with the moment at which
 * it can start one more. `tooLarge`: the file has more bytes than the
 * masterpod takes. `failed`: the upload could not go on, and a second
 * try of the same request would not change that; when it was the start
 * that the masterpod refused, `reason` is the masterpod's own word for
 * it, such as `license not paid`. `left`: the caller said that the
 * upload is no longer its own, and nothing more was sent.
 */
export type VideoSent = { end: 'uploaded' | 'ended' | 'tooLarge' | 'left' } | { end: 'failed'; reason?: string } | { end: 'limit'; nextAt: string | null };

/**
 * What the sender asks of its caller and tells it while it works.
 * `mine` is asked before and after every request: false once the upload
 * was put away, or the pod that began it is no longer the one that is
 * logged in. `stands` is told where the upload stands: `uploading` with
 * how many bytes the masterpod has and, once it can be told, about how
 * many minutes are left; `waiting` while a request waits to be sent
 * again.
 */
export interface VideoSending {
  mine(): boolean;
  stands(state: 'uploading' | 'waiting', sent: number | null, minutesLeft: number | null): void;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The masterpod's word in a refusal, or nothing. */
function reasonIn(body: unknown): string {
  const error = (body as { error?: unknown } | null)?.error;
  return typeof error === 'string' ? error : '';
}

/** True for an answer after which the same request is sent again: none at all, a server on the way that answered in the masterpod's place, a request that took longer to arrive than a server allows, and the masterpod's own word that it cannot take the request at this moment. 503 videos are off is not one of them. */
function again(status: number, reason: string): boolean {
  return status === 0 || status === 408 || status === 502 || status === 504 || (status === 503 && reason !== 'videos are off');
}

/**
 * Sends one file from its start to its last part, and says how that
 * ended. `start` is the signed request of the start, which names the
 * upload's id: the same id is the video's from then on. The start is
 * safe to send again: the masterpod answers a start that it has already
 * with where the upload stands.
 */
export async function sendVideoFile(api: MasterpodApiService, crypto: CryptoService, start: VideoUploadStart, file: File, sending: VideoSending): Promise<VideoSent> {
  let at = 0;
  let partBytes = 0;
  for (;;) {
    if (!sending.mine()) return { end: 'left' };
    const res = await api.startVideoUpload(start, START_TIMEOUT_MS);
    if (!sending.mine()) return { end: 'left' };
    if (res.ok) {
      if (res.body.state === 'uploaded' || res.body.state === 'saved') return { end: 'uploaded' };
      if (res.body.state !== 'uploading' || !Number.isInteger(res.body.partBytes) || res.body.partBytes < 1) return { end: res.body.state === 'ended' ? 'ended' : 'failed' };
      at = res.body.received;
      partBytes = res.body.partBytes;
      break;
    }
    const reason = reasonIn(res.body);
    if (res.status === 429 && reason === 'too many videos today') {
      const nextAt = (res.body as unknown as { nextAt?: unknown } | null)?.nextAt;
      return { end: 'limit', nextAt: typeof nextAt === 'string' ? nextAt : null };
    }
    if (res.status === 413 && reason === 'video too large') return { end: 'tooLarge' };
    if (!again(res.status, reason)) return { end: 'failed', reason };
    sending.stands('waiting', null, null);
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
    const res = await api.addVideoPart({ uploadId: start.uploadId, at, partBytes: part.size, partSha256 }, part, PART_TIMEOUT_MS);
    if (!sending.mine()) return { end: 'left' };
    const answer = res.body as unknown as { received?: unknown; state?: unknown } | null;
    const received = typeof answer?.received === 'number' && Number.isInteger(answer.received) && answer.received >= 0 && answer.received <= file.size ? answer.received : null;
    if (res.ok && received !== null && received > at) {
      at = received;
      const passed = Date.now() - startedAt;
      const rate = passed >= ESTIMATE_AFTER_MS ? (at - startedWith) / passed : 0;
      sending.stands('uploading', at, rate > 0 ? Math.max(1, Math.ceil((file.size - at) / rate / 60_000)) : null);
      continue;
    }
    const reason = reasonIn(res.body);
    if (res.status === 409 && reason === 'wrong place' && received !== null) {
      // The masterpod stands elsewhere: a part had arrived although its answer never came.
      at = received;
      sending.stands('uploading', at, null);
      continue;
    }
    if (res.status === 409 && reason === 'upload ended') {
      // The file became whole by a part whose answer never came; or the upload was stopped.
      return { end: answer?.state === 'uploaded' || answer?.state === 'saved' ? 'uploaded' : 'ended' };
    }
    if (!again(res.status, reason)) return { end: 'failed' };
    sending.stands('waiting', null, null);
    await sleep(RESEND_WAIT_MS);
  }
  return { end: 'uploaded' };
}
