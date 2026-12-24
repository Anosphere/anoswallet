import { Injectable, inject } from '@angular/core';
import { JOY_UPLOAD_JPEG, JOY_UPLOAD_SIDE, KEEPER_MEDIUM_JPEG, KEEPER_MEDIUM_SIDE } from '../constants';
import { IMAGE_CONTENT_TYPES, pictureTypeOf, redrawImage } from '../images';
import { readPhotoNotes } from '../photo-notes';
import { AnoCloudToolsService } from './anocloudtools.service';
import { ChatKeys, CryptoService } from './crypto.service';
import { LanguageService } from './language.service';
import { ApiResponse, LinesRead } from './log.service';
import { AnoCloudToolAgreed, AnoCloudToolAsks, AnoCloudToolInvite, AnoCloudToolOpened, AnoStoreOpened, AnoToolDocument, AnoToolItem, AnoToolOpened, AnoToolPhoto, AnoToolPhotoSize, AnoToolTyped, MasterpodApiService } from './masterpod-api.service';
import { SessionService } from './session.service';

/** How long the wallet waits for the masterpod's answer to one press of a tool's button that asks no AI model, to the request for the heads of a photo's sizes, to the delete of a tool or of a document, to the request for the tool's own pictures, and to a save of typed words. Past it the call is answered like a request that got no answer. A press that asks an AI model is answered as a stream and has no limit on its whole (ask). */
const PRESS_TIMEOUT_MS = 30_000;

/** And how long it waits for the answer to a press that saves an entry with a photo, or a picture of the tool's own, as for a keeper (keepers.service): as long as the request may take to arrive, and the 25 seconds that the masterpod gives such a press. */
const PHOTO_SAVE_TIMEOUT_MS = 360_000;

/** And for the answer to a request for a tool's photos: up to 30 small pictures come down the line in one answer, about a megabyte, which a slow phone line does not carry in the 30 seconds of a press. */
const PICTURES_TIMEOUT_MS = 90_000;

/** And for the answer to the read of one document: a document with the longest texts and a hundred entries is up to a megabyte, as an answer with 30 small pictures is. */
const DOCUMENT_TIMEOUT_MS = 90_000;

/** And for the answer to the download of a document's Word file: the masterpod builds the file within 25 seconds, and then the file comes down the phone's line. A file with 100 photos is about 11.5 MB, which takes a minute and a half on a line of one megabit a second. */
const DOWNLOAD_TIMEOUT_MS = 180_000;

/** The number of each size as the masterpod binds it into the encryption of a tool's photo. */
const SIZE_NUMBER: Record<AnoToolPhotoSize, 1 | 2> = { thumbnail: 1, medium: 2 };

/** How many entries one request for the heads of photos names at the most: the masterpod's number. */
const HEADS_AT_A_TIME = 30;

/** The type of a Word file. */
const WORD_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** The first byte of a row of typed words under its encryption: what follows is the row's text as UTF-8, or that text compressed with the browser's own CompressionStream (deflate with no header). A browser that cannot compress writes the first; one that cannot decompress does not read a row of the second. */
const TYPED_AS_TEXT = 0;
const TYPED_DEFLATED = 1;

/** A tool that this wallet has read (/get-anotool), as far as the requests for it need it: its id as the masterpod writes it, and for an anoCloudTool what came with it, this pod's copy of the tool's secret and the number with which the tool was opened among it. `cloud` is null for an ordinary anoTool. */
export interface OpenedTool {
  toolId: string;
  cloud: AnoCloudToolOpened | null;
}

/** One row of typed words, opened: whether it is a form's or a list's, that form's or list's name, and what the row says, as it was parsed from the row's JSON. */
export interface OpenedTyped {
  kind: 'form' | 'list';
  name: string;
  value: unknown;
}

/** Why a picked file does not travel with a press: it is no JPEG, PNG or WebP (`wrongKind`); it has more bytes than the masterpod takes for a photo's file (`tooLarge`); or the browser cannot draw it (`undrawable`), where the wallet draws the picture that travels. */
export type PictureRefused = 'wrongKind' | 'tooLarge' | 'undrawable';

/** One picture of a tool's own as the wallet holds it: its name; the small picture as bytes, or null when it did not come or did not open; and the head of its 720-pixel size, from which the key of that size is worked out for a download, or null when it did not come. */
export interface OwnPicture {
  name: string;
  small: Blob | null;
  head: Uint8Array | null;
}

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

/** The icons that a tool can carry, each the name of one of the wallet's own icons. The last one is not Joy's to pick: the masterpod names it for a tool that was added from the anoStore, and the wallet draws it where that tool's own picture does not load. */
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
  'extension',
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
 * anoPod. A tool is one page of HTML and CSS, its buttons, and for some
 * tools one script that Joy wrote; the masterpod holds it and does its
 * work. This service reads
 * a pod's tools for the anoTools screen (anotools.page), reads one tool
 * for its own page (anotool.page), sends a press of one of the tool's
 * buttons, and deletes a tool.
 *
 * There are two types of tool. An ordinary anoTool is one member's own. An
 * anoCloudTool is used by its owner together with the members whom they
 * invite, and has keys of its own (anocloudtools.service): its key of the
 * entries and its key pair for the photos stand in the places of the two
 * that this wallet has for an ordinary one, the key that it works out from
 * the anoPod encryption key, and the pod's chat keys (keysFor). What is
 * told here of an ordinary tool's keys holds for an anoCloudTool with that
 * difference. Typed words are encrypted with a key of this pod's own in
 * both: nobody else in an anoCloudTool gets them.
 *
 * What a tool saved is encrypted at the masterpod with the tool's key,
 * 32 bytes that this wallet works out from the anoPod encryption key and
 * the tool's id (CryptoService.toolKey). Every press that reads or
 * writes what the tool saved carries that key, inside its signed
 * request, so a tool works only while the wallet is logged in and holds
 * the anoPod encryption key.
 *
 * An entry of a tool can hold one photo. A picture travels with a press
 * as bytes, in a form beside the signed request, which names it by its
 * number of bytes and its SHA-256. Before a save, the wallet looks at
 * the picked file's first bytes, so that a file that is no JPEG, PNG or
 * WebP never travels, and reads the day, the time and the place from it
 * (photo-notes.ts). For a tool that keeps the full photo the file then
 * travels as it is, and the masterpod has the three kept sizes drawn
 * from it. For every other tool the wallet draws one picture of 720
 * pixels (redrawImage), which keeps the pixels and nothing else of the
 * file, and the masterpod has both kept sizes, 320 and 720 pixels,
 * drawn anew from that one.
 * The masterpod stores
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
 * picked goes as one picture, drawn as a picture for Joy is drawn, as
 * bytes beside the signed request. Of a
 * photo that is saved already, the press names the entry and carries the
 * key of the photo's 720-pixel size, with which the masterpod opens that
 * one size. The answer comes as a stream of lines and is read while it
 * arrives.
 *
 * A tool can make documents. A document is what the member typed into
 * the boxes of a form, the entries that go with it, and a layout, which
 * says as HTML and CSS what the document looks like. The masterpod
 * encrypts a document with the tool's key, so the press that makes one,
 * the press that lists the tool's documents and the read of one document
 * carry that key. The wallet's own box shows a document
 * (document-dialog.component, anotool-frame.ts). Its Word file is built
 * by the masterpod's AI server at each download: the download carries
 * the tool's key, the key of the 720-pixel size of each photo of the
 * document, and the key of that size of each picture of the tool's own
 * that the layout names. A layout is part of the tool, readable at the
 * masterpod as the tool's page is: the press that has one made carries
 * a description and no key.
 *
 * A picture of the tool's own, such as a logo, is uploaded by the member
 * through a button of the tool: the wallet draws it once, at 720 pixels,
 * sends that drawing as bytes, and the masterpod has both kept sizes
 * drawn anew from it and encrypts both to the pod's own key, as
 * a photo, under an id of the picture's own. The wallet opens the small
 * size for the screen as it opens a photo's.
 *
 * Typed words are what stands in the boxes of a tool's page, and which
 * entries of a list are ticked, before a button was pressed. The wallet
 * saves them at the masterpod while a member types and reads them back
 * with the tool, so they are there after the wallet was closed and on
 * another device. They are encrypted here, with a key of their own that
 * is worked out from the anoPod encryption key and the tool's id
 * (CryptoService.toolTypedKey) and that is handed to nobody: the
 * masterpod keeps bytes that it cannot open.
 *
 * The tool's key and the keys of the sizes of a photo and of a picture
 * of the tool's own are the only keys that the masterpod is given for a
 * tool, each for the one request that carries it, and never the private
 * half of the pod's key.
 *
 * The service holds nothing: a tool is read again at every opening, and
 * the service writes nothing of a tool to the phone. (The one thing of
 * a tool that the wallet keeps there is the list of stopped scripts,
 * which anotool-frame.ts writes.) A picture that it opens is
 * handed out as bytes, to the page that asked for it (anotool-frame.ts):
 * that file holds the bytes while the tool's page stands and hands them
 * into the tool's frame, and whoever shows a picture in the wallet's own
 * page makes the address for it there.
 */
@Injectable({ providedIn: 'root' })
export class AnoToolsService {
  private readonly api = inject(MasterpodApiService);
  private readonly cloudTools = inject(AnoCloudToolsService);
  private readonly crypto = inject(CryptoService);
  private readonly lang = inject(LanguageService);
  private readonly session = inject(SessionService);

  /** The pod's tools, in the order in which they were made, the anoCloudTools that it is in among them, and the open invitations of this pod to other people's anoCloudTools. */
  list(): Promise<ApiResponse<{ tools: AnoToolItem[]; invites: AnoCloudToolInvite[] }>> {
    return this.api.listAnoTools();
  }

  /** One tool of this pod, whole, with its id as the masterpod writes it, the names of its layouts, its rows of typed words, the masterpod's two limits for a photo's file, and for an anoCloudTool what came with it; or, for an anoCloudTool of somebody else's, what the person has to agree to first. `agreed` is their yes to it. A tool that was added from the anoStore comes in a form of its own, with where its files are and where its data store stands (anostore.service). */
  get(toolId: string, agreed?: AnoCloudToolAgreed): Promise<ApiResponse<AnoToolOpened | AnoCloudToolAsks | AnoStoreOpened>> {
    return this.api.getAnoTool(toolId, agreed);
  }

  /** The two keys of a tool: `key`, of its entries and documents, as hex, which goes with a press, and `photos`, the key pair that opens its photos, or null in a tab with no chat keys. Null when the keys that they come from are not in the wallet's memory, and for an anoCloudTool whose copy of the secret does not open. */
  private async keysFor(tool: OpenedTool): Promise<{ key: string; photos: ChatKeys | null } | null> {
    if (tool.cloud !== null) {
      const keys = await this.cloudTools.keysOf(tool.toolId, tool.cloud.secret);
      return keys === null ? null : { key: this.crypto.toHex(keys.key), photos: keys.pair };
    }
    const encryptionKey = this.session.getEncryptionKey();
    return encryptionKey === null ? null : { key: this.crypto.toHex(await this.crypto.toolKey(encryptionKey, tool.toolId)), photos: this.session.getChatKeys() };
  }

  /** The key pair that opens a tool's photos; null when this tab does not hold it. */
  private async photosKeyFor(tool: OpenedTool): Promise<ChatKeys | null> {
    return tool.cloud === null ? this.session.getChatKeys() : ((await this.cloudTools.keysOf(tool.toolId, tool.cloud.secret))?.pair ?? null);
  }

  /** What every press of an anoCloudTool also carries: the number with which its page was opened. The masterpod refuses the press when the tool was changed since. */
  private opening(tool: OpenedTool): Record<string, unknown> {
    return tool.cloud === null ? {} : { toolChanges: tool.cloud.toolChanges };
  }

  /**
   * One press of a button of a tool's page whose anoSkill reads or writes
   * what the tool saved: works out the tool's key, signs the request and
   * sends it, with what the button's anoSkill takes in `taken`. `tool` is
   * the tool as the masterpod answered it. Null when the keys are not in
   * the wallet's memory: nothing is sent then. `picture`, when given, is
   * the entry's photo as it travels: the request names it by its number
   * of bytes and its SHA-256, and it goes beside the request as bytes. A
   * press that got no answer in PRESS_TIMEOUT_MS, or in
   * PHOTO_SAVE_TIMEOUT_MS when it carries a picture, is answered like a
   * request that never arrived, with status 0.
   */
  async press<T>(tool: OpenedTool, button: string, taken: Record<string, unknown>, picture?: Blob): Promise<ApiResponse<T> | null> {
    const keys = await this.keysFor(tool);
    if (keys === null) return null;
    const press = { ...this.opening(tool), toolId: tool.toolId, button, toolKey: keys.key };
    if (picture === undefined) return this.api.pressAnoToolButton<T>({ ...taken, ...press }, PRESS_TIMEOUT_MS);
    return this.api.pressAnoToolButton<T>({ ...taken, ...(await this.named(picture)), ...press }, PHOTO_SAVE_TIMEOUT_MS, picture);
  }

  /** How a signed request names the picture that travels beside it: the picture's number of bytes and the SHA-256 of those bytes, as a keeper's request names its photo. */
  private async named(picture: Blob): Promise<{ photoBytes: number; photoSha256: string }> {
    return { photoBytes: picture.size, photoSha256: await this.crypto.sha256OfBytes(await picture.arrayBuffer()) };
  }

  /** The type of a file by its own first bytes, when they are those of a JPEG, a PNG or a WebP, and null for anything else: nothing else travels with a press, also not where the wallet draws the picture and the browser could draw the file. */
  private async kindOf(file: Blob): Promise<string | null> {
    return pictureTypeOf(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  }

  /**
   * One press of a button that saves a picture of the tool's own: signs
   * the request and sends it, with the picture, drawn at 720 pixels, as
   * bytes beside it. Such a press carries no tool's key: the masterpod
   * encrypts the picture to the pod's own key, or to the anoCloudTool's,
   * which it has. `tool` is the tool as the masterpod answered it. A press
   * that got no answer in PHOTO_SAVE_TIMEOUT_MS is answered like a request
   * that never arrived, with status 0.
   */
  async savePicture<T>(tool: OpenedTool, button: string, picture: Blob): Promise<ApiResponse<T>> {
    return this.api.pressAnoToolButton<T>({ ...(await this.named(picture)), ...this.opening(tool), toolId: tool.toolId, button }, PHOTO_SAVE_TIMEOUT_MS, picture);
  }

  /**
   * One press of a button that asks an AI model, or that has a layout
   * made: signs the request and sends it, with the boxes' text and the
   * photo, or with the description, the name and the page's names, in
   * `taken`, and hands each line of the answer to `onLine` while the
   * answer arrives (MasterpodApiService.askAnoToolModel says what the
   * lines are). Such a press carries no tool's key. `tool` is the tool as
   * the masterpod answered it. `picture`, when given, is the photo that
   * goes to the model, as questionPicture made it: the request names it
   * by its number of bytes and its SHA-256, and it goes beside the
   * request as bytes. The call is given up when nothing arrives for
   * JOY_SILENCE_MS: before the answer began it is then answered like a
   * request that never arrived, with status 0, and in the middle of an
   * answer the reading ends.
   */
  async ask(tool: OpenedTool, button: string, taken: Record<string, unknown>, onLine: (line: unknown) => void, picture?: Blob): Promise<ApiResponse<LinesRead>> {
    const press = { ...this.opening(tool), toolId: tool.toolId, button };
    if (picture === undefined) return this.api.askAnoToolModel({ ...taken, ...press }, onLine);
    return this.api.askAnoToolModel({ ...taken, ...(await this.named(picture)), ...press }, onLine, picture);
  }

  /**
   * Makes a photo that the member just picked ready for a question to an
   * AI model: one fresh JPEG with its longer side at JOY_UPLOAD_SIDE
   * pixels at the most, drawn as a picture for Joy is drawn, as bytes.
   * The drawing keeps the pixels and nothing else of the file. A file
   * that is no JPEG, PNG or WebP is refused before anything is drawn,
   * and so is one that the browser cannot draw.
   */
  async questionPicture(file: Blob): Promise<{ picture: Blob } | { refused: PictureRefused }> {
    if ((await this.kindOf(file)) === null) return { refused: 'wrongKind' };
    const picture = await redrawImage(file, JOY_UPLOAD_SIDE, JOY_UPLOAD_JPEG);
    return picture === null ? { refused: 'undrawable' } : { picture };
  }

  /**
   * Makes the photo of a form's photo box ready for a save. A file that
   * is no JPEG, PNG or WebP is refused first. Then the day, the time and
   * the place are read from the picked file, before anything is drawn. A
   * file that names no day gets the phone's own day and time of this
   * moment, and the masterpod is told that the file named none.
   *
   * With `full`, for a tool that keeps the full photo, `picture` is the
   * picked file's bytes as they are, and nothing is drawn; a file with
   * more bytes than `maxPhotoBytes`, the masterpod's limit, is refused
   * here, and 0 leaves that to the masterpod. The bytes travel as a copy
   * that this page made: the file itself comes out of the tool's frame,
   * which belongs to no address, and a browser can refuse to send such a
   * file as part of this page's request (Chrome 158 ends the request
   * with a network error). `small` is null then: the tool's page asks
   * the masterpod for the entry's small picture once it is saved.
   * For every other tool `picture` is one fresh JPEG of 720 pixels, and
   * `small` is that same drawing, which the tool's page shows in its
   * lists once the entry is saved; a file that the browser cannot draw
   * is refused.
   */
  async photoOf(file: Blob, full: boolean, maxPhotoBytes: number): Promise<{ photo: AnoToolPhoto; picture: Blob; small: Blob | null } | { refused: PictureRefused }> {
    const kind = await this.kindOf(file);
    if (kind === null) return { refused: 'wrongKind' };
    const notes = await readPhotoNotes(file);
    const photo: AnoToolPhoto = { takenAt: notes.takenAt ?? ownDayAndTime(new Date()), takenKnown: notes.takenAt !== null, place: notes.place };
    if (full) return maxPhotoBytes > 0 && file.size > maxPhotoBytes ? { refused: 'tooLarge' } : { photo, picture: new Blob([await file.arrayBuffer()], { type: kind }), small: null };
    const medium = await redrawImage(file, KEEPER_MEDIUM_SIDE, KEEPER_MEDIUM_JPEG);
    return medium === null ? { refused: 'undrawable' } : { photo, picture: medium, small: medium };
  }

  /**
   * One size of the photos of some entries of a tool, at most 30,
   * opened: for each entry that was asked for, the picture as bytes, or
   * null when the masterpod had no picture to hand out, when this tab
   * holds no chat keys, when the bytes do not open as that entry's
   * picture of that size, and when what they open to is no picture. The
   * bytes carry the picture's type as it was read off them (pictureOf).
   * `res` is the answer to the request, and `opened` is null when the
   * request failed. `documentId` names the document whose photos they are:
   * in an anoCloudTool a document can hold photos of entries that the
   * tool's lists do not show this person, and the masterpod hands those
   * out to whoever can open the document.
   */
  async pictures(tool: OpenedTool, entryIds: string[], size: AnoToolPhotoSize, documentId: string | null = null): Promise<{ res: ApiResponse<unknown>; opened: { entryId: string; picture: Blob | null }[] | null }> {
    const res = await this.api.getAnoToolPhotos(tool.toolId, entryIds, size, PICTURES_TIMEOUT_MS, await this.photosOf(tool, documentId));
    if (!res.ok || !Array.isArray(res.body?.photos)) return { res, opened: null };
    const chat = await this.photosKeyFor(tool);
    const opened: { entryId: string; picture: Blob | null }[] = [];
    for (const entryId of entryIds) {
      const locked = res.body.photos.find((one) => one?.entryId === entryId)?.picture;
      let picture: Blob | null = null;
      if (chat !== null && typeof locked === 'string') {
        try {
          picture = pictureOf(await this.crypto.openToolPhoto(this.crypto.fromBase64(locked), chat, entryId, SIZE_NUMBER[size]));
        } catch {
          picture = null;
        }
      }
      opened.push({ entryId, picture });
    }
    return { res, opened };
  }

  /** What a request for the photos of a document in an anoCloudTool also carries: the document's id and the tool's key, with which the masterpod reads which entries the document holds. Null for photos of a list, for an ordinary anoTool, and when the keys are not in the wallet's memory. */
  private async photosOf(tool: OpenedTool, documentId: string | null): Promise<{ documentId: string; toolKey: string } | null> {
    if (tool.cloud === null || documentId === null) return null;
    const keys = await this.keysFor(tool);
    return keys === null ? null : { documentId, toolKey: keys.key };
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
  async photoKeys(tool: OpenedTool, entryId: string): Promise<{ res: ApiResponse<unknown>; keys: string[] | null }> {
    const res = await this.api.getAnoToolPhotoHeads(tool.toolId, [entryId], PRESS_TIMEOUT_MS);
    const chat = await this.photosKeyFor(tool);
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

  /** Deletes a tool of this pod's own, with everything that was saved in it, an anoCloudTool for everybody in it. */
  async delete(toolId: string): Promise<ApiResponse<{ toolId: string }>> {
    const res = await this.api.deleteAnoTool(toolId, PRESS_TIMEOUT_MS);
    if (res.ok) this.cloudTools.forget(toolId);
    return res;
  }

  // --- documents ------------------------------------------------------------------

  /** One document of a tool, for the wallet's box: works out the tool's key, signs the request and sends it. Null when the keys are not in the wallet's memory: nothing is sent then. */
  async document(tool: OpenedTool, documentId: string): Promise<ApiResponse<AnoToolDocument> | null> {
    const keys = await this.keysFor(tool);
    return keys === null ? null : this.api.getAnoToolDocument(tool.toolId, documentId, keys.key, DOCUMENT_TIMEOUT_MS);
  }

  /**
   * The Word file of one document. `entryIds` names the entries of the
   * document that have a photo, and `pictures` the pictures of the
   * tool's own that the document's layout names, each with the head of
   * its 720-pixel size. The heads of the photos are read, 30 entries a
   * request, and the key of each photo's 720-pixel size is worked out
   * from its second head, with the pod's chat keys; the key of each
   * picture is worked out from its head the same way. The download
   * carries the tool's key, those keys, the phone's time zone and the
   * wallet's language, in which the masterpod writes the document's
   * days and numbers. The answer is made into a file under the name
   * that the masterpod gave it.
   *
   * `res` is the answer to the download, or to the request for heads that
   * failed before it; `file` is null when no file came. Null when the
   * keys are not in the wallet's memory: nothing is sent then. No key is
   * held after the request: each key's bytes are written over once the
   * key stands in the request as hex. A photo whose head did not come,
   * and every photo when this tab holds no chat keys, goes without a key,
   * and the masterpod then refuses the download.
   */
  async downloadDocument(tool: OpenedTool, documentId: string, entryIds: string[], pictures: { name: string; head: Uint8Array }[]): Promise<{ res: ApiResponse<unknown>; file: File | null } | null> {
    const keys = await this.keysFor(tool);
    if (keys === null) return null;
    const { toolId } = tool;
    const chat = keys.photos;
    const document = await this.photosOf(tool, documentId);
    const keyOf = async (head: Uint8Array): Promise<string | null> => {
      if (chat === null) return null;
      try {
        const key = await this.crypto.toolPhotoKey(head, chat);
        const hex = this.crypto.toHex(key);
        key.fill(0);
        return hex;
      } catch {
        return null;
      }
    };
    const photoKeys: { entryId: string; key: string }[] = [];
    for (let from = 0; from < entryIds.length; from += HEADS_AT_A_TIME) {
      const res = await this.api.getAnoToolPhotoHeads(toolId, entryIds.slice(from, from + HEADS_AT_A_TIME), PRESS_TIMEOUT_MS, document);
      if (!res.ok) return { res, file: null };
      for (const one of Array.isArray(res.body?.photos) ? res.body.photos : []) {
        const head = Array.isArray(one?.heads) ? one.heads[SIZE_NUMBER.medium - 1] : null;
        const key = typeof one?.entryId === 'string' && typeof head === 'string' ? await keyOf(this.crypto.fromBase64(head)) : null;
        if (key !== null) photoKeys.push({ entryId: one.entryId, key });
      }
    }
    const pictureKeys: { name: string; key: string }[] = [];
    for (const picture of pictures) {
      const key = await keyOf(picture.head);
      if (key !== null) pictureKeys.push({ name: picture.name, key });
    }
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const res = await this.api.downloadAnoToolDocument({ toolId, documentId, toolKey: keys.key, photoKeys, pictureKeys, timeZone, language: this.lang.language() }, DOWNLOAD_TIMEOUT_MS);
    if (!res.ok || typeof res.body?.docx !== 'string' || typeof res.body.fileName !== 'string') return { res, file: null };
    try {
      // The name is the masterpod's, made from the document's title. Whatever it holds, the file is handed over under a name with no stroke in it that ends as a Word file's does.
      const named = res.body.fileName.replace(/[\\/]/g, '-');
      const name = /\.docx$/i.test(named) ? named : `${named}.docx`;
      return { res, file: new File([this.crypto.fromBase64(res.body.docx) as BlobPart], name, { type: WORD_TYPE }) };
    } catch {
      return { res, file: null };
    }
  }

  /** Deletes one document of a tool. Its entries and their photos stay. */
  deleteDocument(toolId: string, documentId: string): Promise<ApiResponse<{ documentId: string }>> {
    return this.api.deleteAnoToolDocument(toolId, documentId, PRESS_TIMEOUT_MS);
  }

  // --- a picture of the tool's own -----------------------------------------------

  /**
   * Makes the photo of a form's photo box ready to be saved as a picture
   * of the tool's own: one fresh JPEG of 720 pixels, as bytes. The
   * drawing keeps the pixels and nothing else of the file. The tool's
   * page shows that same drawing once the picture is saved. A file that
   * is no JPEG, PNG or WebP is refused before anything is drawn, and so
   * is one that the browser cannot draw.
   */
  async ownPictureOf(file: Blob): Promise<{ picture: Blob } | { refused: PictureRefused }> {
    if ((await this.kindOf(file)) === null) return { refused: 'wrongKind' };
    const medium = await redrawImage(file, KEEPER_MEDIUM_SIDE, KEEPER_MEDIUM_JPEG);
    return medium === null ? { refused: 'undrawable' } : { picture: medium };
  }

  /**
   * The pictures of a tool's own, read and opened: for each picture its
   * name, the small picture as bytes, opened with the pod's chat keys as
   * the small size of a photo is, with the picture's id in the place of
   * an entry's, and the head of its 720-pixel size. `small` is null when
   * the masterpod's bucket does not have the file, when this tab holds
   * no chat keys, and when the bytes do not open as that picture. `res`
   * is the answer to the request, and `pictures` is null when the
   * request failed.
   */
  async ownPictures(tool: OpenedTool): Promise<{ res: ApiResponse<unknown>; pictures: OwnPicture[] | null }> {
    const res = await this.api.getAnoToolPictures(tool.toolId, PRESS_TIMEOUT_MS);
    if (!res.ok || !Array.isArray(res.body?.pictures)) return { res, pictures: null };
    const chat = await this.photosKeyFor(tool);
    const pictures: OwnPicture[] = [];
    for (const one of res.body.pictures) {
      if (typeof one?.name !== 'string' || typeof one.pictureId !== 'string') continue;
      let small: Blob | null = null;
      let head: Uint8Array | null = null;
      try {
        if (typeof one.head === 'string') head = this.crypto.fromBase64(one.head);
        if (chat !== null && typeof one.thumbnail === 'string') small = pictureOf(await this.crypto.openToolPhoto(this.crypto.fromBase64(one.thumbnail), chat, one.pictureId, SIZE_NUMBER.thumbnail));
      } catch {
        small = null;
      }
      pictures.push({ name: one.name, small, head });
    }
    return { res, pictures };
  }

  // --- typed words ----------------------------------------------------------------

  /**
   * The rows of a tool's typed words, as /get-anotool handed them out,
   * opened: each row is decrypted with the tool's key of typed words,
   * unpacked when it was compressed, and read as JSON. A row that does
   * not open is left out, and nothing says so: the bytes are not this
   * tool's row of that kind and name, the browser cannot unpack it, or
   * its text is no JSON. An empty list when the anoPod encryption key is
   * not in the wallet's memory.
   */
  async typedOpen(toolId: string, rows: AnoToolTyped[]): Promise<OpenedTyped[]> {
    const encryptionKey = this.session.getEncryptionKey();
    if (encryptionKey === null || rows.length === 0) return [];
    const key = await this.crypto.toolTypedKey(encryptionKey, toolId);
    const opened: OpenedTyped[] = [];
    for (const row of rows) {
      if ((row?.kind !== 'form' && row?.kind !== 'list') || typeof row.name !== 'string' || typeof row.bytes !== 'string') continue;
      try {
        const plain = await this.crypto.openToolTyped(key, row.kind, row.name, toolId, this.crypto.fromBase64(row.bytes));
        const text = plain[0] === TYPED_DEFLATED ? await unpacked(plain.subarray(1)) : plain[0] === TYPED_AS_TEXT ? plain.subarray(1) : null;
        if (text !== null) opened.push({ kind: row.kind, name: row.name, value: JSON.parse(this.crypto.fromUtf8(text)) as unknown });
      } catch {
        // The row is left aside.
      }
    }
    key.fill(0);
    return opened;
  }

  /**
   * Saves the typed words of one form, or the ticks of one list, of a
   * tool's page at the masterpod: `text` is what the form's boxes give,
   * or the list's ticked entries, as JSON. It is compressed with the
   * browser's own CompressionStream where the browser has it and where
   * that makes it shorter, encrypted with the tool's key of typed words
   * (CryptoService.sealToolTyped), and sent as the row of that tool,
   * kind and name. With `text` null the masterpod deletes the row.
   * Null when the anoPod encryption key is not in the wallet's memory
   * and there is something to encrypt: nothing is sent then.
   */
  async typedSave(toolId: string, kind: 'form' | 'list', name: string, text: string | null): Promise<ApiResponse<unknown> | null> {
    if (text === null) return this.api.saveAnoToolTyped(toolId, kind, name, null, PRESS_TIMEOUT_MS);
    const encryptionKey = this.session.getEncryptionKey();
    if (encryptionKey === null) return null;
    const bytes = this.crypto.utf8(text);
    const packed = await packedOf(bytes);
    const plain = new Uint8Array(1 + (packed ?? bytes).length);
    plain[0] = packed === null ? TYPED_AS_TEXT : TYPED_DEFLATED;
    plain.set(packed ?? bytes, 1);
    const key = await this.crypto.toolTypedKey(encryptionKey, toolId);
    const sealed = await this.crypto.sealToolTyped(key, kind, name, toolId, plain);
    key.fill(0);
    return this.api.saveAnoToolTyped(toolId, kind, name, this.crypto.toBase64(sealed), PRESS_TIMEOUT_MS);
  }
}

/** The masterpod's two limits for a photo's file as an answer named them, for the page of a tool: the most bytes and the most pixels, width times height, each 0 when the answer named no whole number above 0. */
export function maxPhotoOf(answer: { maxPhotoBytes?: unknown; maxPhotoPixels?: unknown } | null | undefined): { bytes: number; pixels: number } {
  const whole = (value: unknown): number => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0);
  return { bytes: whole(answer?.maxPhotoBytes), pixels: whole(answer?.maxPhotoPixels) };
}

/** An opened picture as bytes that carry their type: the type is read off the bytes themselves and is one of the wallet's three, never one that a server named. Null for bytes that are no picture of the three. A Blob opens as what its type says, so no other type is ever put on these bytes. */
function pictureOf(bytes: Uint8Array): Blob | null {
  const type = pictureTypeOf(bytes);
  return type === null || !IMAGE_CONTENT_TYPES.includes(type) ? null : new Blob([bytes as BlobPart], { type });
}

/** Bytes compressed with the browser's own CompressionStream, as deflate with no header. Null when the browser has no such stream, or not for this form, and when the compressed bytes are no shorter. */
async function packedOf(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream !== 'function') return null;
  try {
    const packed = new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    return packed.length < bytes.length ? packed : null;
  } catch {
    return null;
  }
}

/** The reverse of packedOf. Null when the browser has no DecompressionStream, or not for this form, and when the bytes are no deflate. */
async function unpacked(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream !== 'function') return null;
  try {
    return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  } catch {
    return null;
  }
}

/** A moment as the phone's own day and time, YYYY-MM-DDTHH:MM:SS with no time zone: the form of a camera's day and time. */
function ownDayAndTime(moment: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${String(moment.getFullYear()).padStart(4, '0')}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}T${two(moment.getHours())}:${two(moment.getMinutes())}:${two(moment.getSeconds())}`;
}
