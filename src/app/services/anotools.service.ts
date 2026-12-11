import { Injectable, inject } from '@angular/core';
import { JOY_UPLOAD_JPEG, JOY_UPLOAD_SIDE, KEEPER_MEDIUM_JPEG, KEEPER_MEDIUM_SIDE, KEEPER_ORIGINAL_JPEG, KEEPER_ORIGINAL_SIDE, KEEPER_THUMBNAIL_JPEG, KEEPER_THUMBNAIL_SIDE } from '../constants';
import { imageObjectUrl, pictureTypeOf, redrawImage } from '../images';
import { readPhotoNotes } from '../photo-notes';
import { CryptoService } from './crypto.service';
import { ApiResponse, LinesRead } from './log.service';
import { AnoTool, AnoToolItem, AnoToolPhoto, AnoToolPhotoSize, MasterpodApiService } from './masterpod-api.service';
import { SessionService } from './session.service';

/** How long the wallet waits for the masterpod's answer to one press of a tool's button that asks no AI model, to the request for the heads of a photo's sizes, and to the delete of a tool. Past it the call is answered like a request that got no answer. A press that asks an AI model is answered as a stream and has no limit on its whole (ask). */
const PRESS_TIMEOUT_MS = 30_000;

/** And how long it waits for the answer to a press that saves an entry with a photo, as for a keeper: the masterpod gives such a press 25 seconds, and the photo's own way up the line counts too. */
const PHOTO_SAVE_TIMEOUT_MS = 90_000;

/** And for the answer to a request for a tool's photos: up to 30 small pictures come down the line in one answer, about a megabyte, which a slow phone line does not carry in the 30 seconds of a press. */
const PICTURES_TIMEOUT_MS = 90_000;

/** The number of each size as the masterpod binds it into the encryption of a tool's photo. */
const SIZE_NUMBER: Record<AnoToolPhotoSize, 1 | 2> = { thumbnail: 1, medium: 2 };

/** The colours of the square behind a tool's icon, by the names that a tool carries. */
const COLOURS: Record<string, string> = {
  red: '#c62828',
  orange: '#ef6c00',
  yellow: '#f9a825',
  green: '#2e7d32',
  teal: '#00796b',
  blue: '#1565c0',
  purple: '#6a1b9a',
  grey: '#546e7a',
};

/** The icons that a tool can carry, each the name of one of the wallet's own icons. */
const ICONS = new Set([
  'photo_camera',
  'menu_book',
  'receipt_long',
  'pets',
  'style',
  'restaurant',
  'local_florist',
  'school',
  'work',
  'savings',
  'directions_car',
  'fitness_center',
  'checklist',
  'sell',
  'group',
  'construction',
  'music_note',
  'travel_explore',
  'medical_services',
  'star',
]);

/** The colour of the square behind a tool's icon. A name that the wallet does not know is drawn grey. */
export function toolColour(name: string): string {
  return Object.hasOwn(COLOURS, name) ? COLOURS[name] : COLOURS['grey'];
}

/** True when a tool's icon is drawn dark on its square: on yellow. On every other colour it is white. */
export function toolIconDark(name: string): boolean {
  return name === 'yellow';
}

/** The name of a tool's icon as the wallet draws it, or null for a name that is none of the wallet's icons for a tool: the square then stays empty. */
export function toolIcon(name: string): string | null {
  return ICONS.has(name) ? name : null;
}

/**
 * anoTools in this wallet: the small apps that a member has in their
 * anoPod. A tool is one page of HTML and CSS with no script, and its
 * buttons; the masterpod holds it and does its work. This service reads
 * a pod's tools for the anoTools screen (anotools.page), reads one tool
 * for its own page (anotool.page), sends a press of one of the tool's
 * buttons, and deletes a tool.
 *
 * What a tool saved is encrypted at the masterpod with the tool's key,
 * 32 bytes that this wallet works out from the anoPod encryption key and
 * the tool's id (CryptoService.toolKey). Every press that reads or
 * writes what the tool saved carries that key, inside its signed
 * request, so a tool works only while the wallet is logged in and holds
 * the anoPod encryption key.
 *
 * An entry of a tool can hold one photo. Before a save, the day, the
 * time and the place are read from the picked file (photo-notes.ts), and
 * the sizes that the tool keeps are drawn (redrawImage), with the
 * keepers' own sizes: the small picture, the picture of 720 pixels and,
 * for a tool that keeps the full photo, the full photo. The drawing
 * keeps the pixels and nothing else of the file. The masterpod stores
 * the photo encrypted to the pod's own key and cannot open it; this
 * wallet opens a size with the pod's chat keys, which it holds after the
 * login (CryptoService.openToolPhoto). When a member makes a tool's
 * photo a keeper, the masterpod has to open that one photo: the wallet
 * then works out the key of each of its sizes (CryptoService.toolPhotoKey)
 * and the press carries those beside the tool's key.
 *
 * A button of a tool can ask an AI model. Its press carries the text of
 * the boxes of a form and one photo at the most, in the clear, and the
 * masterpod hands them to the company whose model the button's row
 * names: Anthropic or OpenAI. Such a press reads nothing that the tool
 * saved, so it carries no tool's key. A photo that the member just
 * picked goes as one picture, drawn as a picture for Joy is drawn. Of a
 * photo that is saved already, the press names the entry and carries the
 * key of the photo's 720-pixel size, with which the masterpod opens that
 * one size. The answer comes as a stream of lines and is read while it
 * arrives.
 *
 * The tool's key and the keys of a photo's sizes are the only keys that
 * the masterpod is given for a tool, each for the one press that carries
 * it, and never the private half of the pod's key.
 *
 * The service holds nothing: a tool is read again at every opening, and
 * nothing of a tool is written to the phone. The pictures that it opens
 * belong to the page that asked for them (anotool-frame.ts), which gives
 * them up when it is left.
 */
@Injectable({ providedIn: 'root' })
export class AnoToolsService {
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly session = inject(SessionService);

  /** The pod's tools, in the order in which they were made. */
  list(): Promise<ApiResponse<{ tools: AnoToolItem[] }>> {
    return this.api.listAnoTools();
  }

  /** One tool of this pod, whole, with its id as the masterpod writes it. */
  get(toolId: string): Promise<ApiResponse<{ toolId: string; tool: AnoTool }>> {
    return this.api.getAnoTool(toolId);
  }

  /**
   * One press of a button of a tool's page whose anoSkill reads or
   * writes what the tool saved: works out the tool's key, signs the
   * request and sends it, with what the button's anoSkill takes in
   * `taken`. `toolId` is the id that the masterpod answered the
   * tool under. Null when the anoPod encryption key is not in the
   * wallet's memory: nothing is sent then. A press that got no answer in
   * PRESS_TIMEOUT_MS, or in PHOTO_SAVE_TIMEOUT_MS when it carries a
   * photo, is answered like a request that never arrived, with status 0.
   */
  async press<T>(toolId: string, button: string, taken: Record<string, unknown>): Promise<ApiResponse<T> | null> {
    const encryptionKey = this.session.getEncryptionKey();
    if (encryptionKey === null) return null;
    const toolKey = this.crypto.toHex(await this.crypto.toolKey(encryptionKey, toolId));
    const carriesPhoto = taken['photo'] !== undefined && taken['photo'] !== null;
    return this.api.pressAnoToolButton<T>({ ...taken, toolId, button, toolKey }, carriesPhoto ? PHOTO_SAVE_TIMEOUT_MS : PRESS_TIMEOUT_MS);
  }

  /**
   * One press of a button that asks an AI model: signs the request and
   * sends it, with the boxes' text and the photo in `taken`, and hands
   * each line of the answer to `onLine` while the answer arrives
   * (MasterpodApiService.askAnoToolModel says what the lines are). Such
   * a press carries no tool's key. `toolId` is the id that the masterpod
   * answered the tool under. The call is given up when nothing arrives
   * for JOY_SILENCE_MS: before the answer began it is then answered
   * like a request that never arrived, with status 0, and in the middle
   * of an answer the reading ends.
   */
  ask(toolId: string, button: string, taken: Record<string, unknown>, onLine: (line: unknown) => void): Promise<ApiResponse<LinesRead>> {
    return this.api.askAnoToolModel({ ...taken, toolId, button }, onLine);
  }

  /**
   * Makes a photo that the member just picked ready for a question to an
   * AI model: one fresh JPEG with its longer side at JOY_UPLOAD_SIDE
   * pixels at the most, drawn as a picture for Joy is drawn, as base64.
   * The drawing keeps the pixels and nothing else of the file. Null when
   * the browser cannot draw the file.
   */
  async questionPicture(file: Blob): Promise<string | null> {
    const picture = await redrawImage(file, JOY_UPLOAD_SIDE, JOY_UPLOAD_JPEG);
    return picture === null ? null : this.crypto.toBase64(new Uint8Array(await picture.arrayBuffer()));
  }

  /** A new id for an entry that a tool saves: 32 random bytes as hex. The wallet makes it, so that a save which is sent a second time is saved once. */
  newEntryId(): string {
    return this.crypto.randomHex(32);
  }

  /**
   * Makes the photo of a form's photo box ready for a save: reads the
   * day, the time and the place from the picked file, before anything is
   * drawn, and draws the small picture and the picture of 720 pixels,
   * and with `full` also the full photo, each as a fresh JPEG. A file
   * that names no day gets the phone's own day and time of this moment,
   * and the masterpod is told that the file named none. `small` is the
   * small picture as it was drawn, which the tool's page shows in its
   * lists once the entry is saved. Null when the browser cannot draw the
   * file.
   */
  async photoOf(file: Blob, full: boolean): Promise<{ photo: AnoToolPhoto; small: Blob } | null> {
    const notes = await readPhotoNotes(file);
    const thumbnail = await redrawImage(file, KEEPER_THUMBNAIL_SIDE, KEEPER_THUMBNAIL_JPEG);
    if (thumbnail === null) return null;
    const medium = await redrawImage(file, KEEPER_MEDIUM_SIDE, KEEPER_MEDIUM_JPEG);
    if (medium === null) return null;
    const original = full ? await redrawImage(file, KEEPER_ORIGINAL_SIDE, KEEPER_ORIGINAL_JPEG) : null;
    if (full && original === null) return null;
    const base64 = async (picture: Blob) => this.crypto.toBase64(new Uint8Array(await picture.arrayBuffer()));
    const photo: AnoToolPhoto = {
      thumbnail: await base64(thumbnail),
      medium: await base64(medium),
      takenAt: notes.takenAt ?? ownDayAndTime(new Date()),
      takenKnown: notes.takenAt !== null,
      place: notes.place,
    };
    if (original !== null) photo.original = await base64(original);
    return { photo, small: thumbnail };
  }

  /**
   * One size of the photos of some entries of a tool, at most 30,
   * opened: for each entry that was asked for, the picture as an address
   * of the browser's own, or null when the masterpod had no picture to
   * hand out, when this tab holds no chat keys, when the bytes do not
   * open as that entry's picture of that size, and when what they open
   * to is no picture. Whoever asks owns the addresses and hands them
   * back to the browser. `res` is the answer to the request, and
   * `opened` is null when the request failed.
   */
  async pictures(toolId: string, entryIds: string[], size: AnoToolPhotoSize): Promise<{ res: ApiResponse<unknown>; opened: { entryId: string; picture: string | null }[] | null }> {
    const res = await this.api.getAnoToolPhotos(toolId, entryIds, size, PICTURES_TIMEOUT_MS);
    if (!res.ok || !Array.isArray(res.body?.photos)) return { res, opened: null };
    const chat = this.session.getChatKeys();
    const opened: { entryId: string; picture: string | null }[] = [];
    for (const entryId of entryIds) {
      const locked = res.body.photos.find((one) => one?.entryId === entryId)?.picture;
      let picture: string | null = null;
      if (chat !== null && typeof locked === 'string') {
        try {
          const bytes = await this.crypto.openToolPhoto(this.crypto.fromBase64(locked), chat, entryId, SIZE_NUMBER[size]);
          const type = pictureTypeOf(bytes);
          picture = type === null ? null : imageObjectUrl(bytes, type);
        } catch {
          picture = null;
        }
      }
      opened.push({ entryId, picture });
    }
    return { res, opened };
  }

  /**
   * The keys of the sizes of one entry's photo, for a press of "Make it
   * a keeper", which carries all of them, and for a question to an AI
   * model about that photo, which carries the second, the key of the
   * 720-pixel size: reads the heads of the photo's sizes and works out
   * the key of each from its head, with the pod's chat keys. `res` is the
   * answer to the request for the heads; `keys` holds one key for each
   * size, in the order of the sizes, each as 64 hex characters, or is
   * null when the request failed, when the entry has no photo to read or
   * is not there, and when this tab holds no chat keys. Each key's
   * bytes are written over once the key stands in that list as hex;
   * nothing here keeps a key.
   */
  async photoKeys(toolId: string, entryId: string): Promise<{ res: ApiResponse<unknown>; keys: string[] | null }> {
    const res = await this.api.getAnoToolPhotoHeads(toolId, [entryId], PRESS_TIMEOUT_MS);
    const chat = this.session.getChatKeys();
    const heads = res.ok && Array.isArray(res.body?.photos) ? res.body.photos.find((one) => one?.entryId === entryId)?.heads : null;
    if (chat === null || !Array.isArray(heads) || heads.length === 0) return { res, keys: null };
    try {
      const keys: string[] = [];
      for (const head of heads) {
        const key = await this.crypto.toolPhotoKey(this.crypto.fromBase64(head), chat);
        keys.push(this.crypto.toHex(key));
        key.fill(0);
      }
      return { res, keys };
    } catch {
      return { res, keys: null };
    }
  }

  /** Deletes a tool of this pod, with everything that it saved. */
  delete(toolId: string): Promise<ApiResponse<{ toolId: string }>> {
    return this.api.deleteAnoTool(toolId, PRESS_TIMEOUT_MS);
  }
}

/** A moment as the phone's own day and time, YYYY-MM-DDTHH:MM:SS with no time zone: the form of a camera's day and time. */
function ownDayAndTime(moment: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${String(moment.getFullYear()).padStart(4, '0')}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}T${two(moment.getHours())}:${two(moment.getMinutes())}:${two(moment.getSeconds())}`;
}
