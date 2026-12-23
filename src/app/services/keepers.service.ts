import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { imageObjectUrl, pictureTypeOf } from '../images';
import { readPhotoNotes } from '../photo-notes';
import { CryptoService } from './crypto.service';
import { KeeperItem, KeeperSearchMore, KeeperSize, KeeperUpload, KeepersNext, MasterpodApiService } from './masterpod-api.service';
import { SessionService } from './session.service';

/** A keeper as the pages draw it: its id, its day and time as the photo's file named them or, when `takenKnown` is false, the phone's own at the upload, the member's tags, and the small picture, opened, as an address of the browser's own. `picture` is null when the masterpod had no small picture to hand out, and when this wallet could not open the one that came. `videoMs` is null for a photo; for a video keeper it is the video's length in thousandths of a second, and the pictures are the video's still picture. */
export interface Keeper {
  keeperId: string;
  takenAt: string;
  takenKnown: boolean;
  tags: string[];
  videoMs: number | null;
  picture: string | null;
}

/** One keeper opened for its own page: the picture of 720 pixels as an address of the browser's own, with the keeper's day and the member's tags as the masterpod answered them, and `videoMs` as in Keeper. A video keeper's video is played by keeper-videos.service. */
export interface OpenedKeeper {
  keeperId: string;
  takenAt: string;
  takenKnown: boolean;
  tags: string[];
  videoMs: number | null;
  picture: string;
}

/**
 * One photo of the upload: the id that the wallet made for it, the picked
 * file, where it stands, and an address of the browser's own for the
 * picked file itself, which the page shows small beside the photo's
 * line. `waiting`: its turn has not come. `saving`: it is on its way.
 * `saved`: the masterpod has it. `failed`: it was not saved, and Try
 * again sends it once more. `wrongKind`: the file is no JPEG, PNG or
 * WebP. `tooLarge`: the file has more bytes, or the photo more pixels,
 * than the masterpod takes. `unreadable`: the file could not be read:
 * by this wallet when it took the file's bytes from the phone, or as a
 * picture by the masterpod, which reads its header, or by the server
 * that draws it. `stopped`: the pod had saved
 * its keepers of 24 hours before this photo's turn came.
 */
export interface UploadPhoto {
  keeperId: string;
  file: File;
  state: 'waiting' | 'saving' | 'saved' | 'failed' | 'wrongKind' | 'tooLarge' | 'unreadable' | 'stopped';
  picture: string | null;
}

/** How long the wallet waits for the masterpod's answer to one photo: as long as the photo's request may take to arrive, and the 25 seconds that the masterpod gives a photo. The wallet's server and the masterpod end a request that has not wholly arrived five minutes after it began, and they look for such a request every 30 seconds, so the last one is ended five and a half minutes after it began. */
const SAVE_TIMEOUT_MS = 360_000;

/** How many photos of one upload are on their way at the same moment. */
const AT_A_TIME = 2;

/** A photo that the masterpod could not take at that moment, or whose answer never came, is sent again after this long, with the same id, this many times at the most. */
const RESEND_WAIT_MS = 5_000;
const RESENDS = 2;

/** The number of each size as the masterpod binds it into a keeper's encryption. */
const SIZE_NUMBER: Record<KeeperSize, 1 | 2 | 3> = { thumbnail: 1, medium: 2, original: 3 };

/** Why a file is not saved, whoever sends it: it is no JPEG, PNG or WebP; it has more bytes, or more pixels, than the masterpod takes; or it could not be read, by the wallet from the phone, or as a picture by the masterpod or by the server that draws it. */
type Refused = 'wrongKind' | 'tooLarge' | 'unreadable';

/** How one photo's turn ended: saved, not saved, a file that is refused, or the masterpod's word that the pod has saved its keepers of 24 hours, with the moment at which the next one becomes free. */
type Outcome = { kind: 'saved' | 'failed' | Refused } | { kind: 'limit'; nextAt: string | null };

/**
 * Keepers in this wallet: the photos that a member keeps on their anoPod
 * for a long time. The masterpod stores each keeper encrypted to the
 * pod's own key, in three sizes, and cannot open one; this wallet opens
 * them with the pod's chat keys, which it holds after the login
 * (CryptoService.openKeeper).
 *
 * This service is what the three keepers pages share, and it lives
 * longer than a page. It holds, in the page's memory alone and for the
 * pod that is logged in:
 *
 * - the list of the pod's keepers as far as it was read, the newest
 *   first, 30 at a time (read), so that the way back from one keeper
 *   shows the small pictures at once;
 * - a search and what it found so far (search, showMore, endSearch);
 * - every small picture that it opened, and every picture of 720 pixels
 *   that the page of one keeper asked for (open);
 * - the original that Download fetched last, and whether the phone
 *   would not open its share sheet for it (download);
 * - the upload that is under way, or that ended and was not put away yet
 *   (startUpload, tryAgain, clearUpload).
 *
 * Nothing of it is written to the phone. When the session ends, by Lock,
 * by a logout or because another pod unlocks in this tab, everything
 * here is dropped, with or without a new load of the page.
 *
 * An upload sends two photos at a time and goes on while the wallet is
 * open, whatever page of it is on the screen; the Upload keepers page
 * shows where it stands. A photo travels as the picked file itself, as
 * bytes, in a form beside its signed request, and the wallet draws
 * nothing: the masterpod has the three kept sizes drawn from the file.
 * Before a photo is sent, the wallet looks at the file's first bytes and
 * at its number of bytes, so that a file that is no JPEG, PNG or WebP,
 * or one with too many bytes, never travels; it reads the day, the time
 * and the place from the picked file (photo-notes.ts); and it works out
 * the SHA-256 of the file's bytes, which the signed request names. Once
 * a keeper was saved, the list that is held here is of before it: the
 * Your keepers page has it read anew when it opens next (opening).
 * Nothing is taken off that page while it stands open.
 */
@Injectable({ providedIn: 'root' })
export class KeepersService {
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly session = inject(SessionService);

  /** The pod whose keepers these are. Another pod in the same tab starts with nothing. */
  private pod: string | null = null;

  // --- the list ---------------------------------------------------------------

  /** The pod's keepers as far as they were read, the newest first by the day and time each photo was taken. */
  readonly keepers = signal<Keeper[]>([]);
  /** How many keepers the pod has in all, by the last answer; null until the first answer has come. */
  readonly total = signal<number | null>(null);
  /** Keepers are left after the ones that were read. */
  readonly more = signal(false);
  /** A read of the list is on its way. */
  readonly reading = signal(false);
  /** The last read of the list failed: the page says so, and Retry reads again. */
  readonly failed = signal(false);
  /** Where the last page ended, as the masterpod handed it out: the next read sends it back. */
  private next: KeepersNext | null = null;
  /** The reads of the list counted, so an answer that comes after the list was forgotten is dropped. */
  private reads = 0;
  /** A keeper was saved after the list was read: the list is forgotten when the Your keepers page opens next. */
  private stale = false;

  // --- the search -------------------------------------------------------------

  /** What stands in the search box. */
  readonly sentence = signal('');
  /** A search is on the page in the place of the list: from the tap on Search until Show all keepers, or until See your keepers at the end of an upload. */
  readonly searchOn = signal(false);
  /** The keepers that the search found so far, over all of its answers. */
  readonly found = signal<Keeper[]>([]);
  /** An answer of the search has come: when it found no keeper, the page says that none fits. */
  readonly answered = signal(false);
  /** Keepers are left for the masterpod to answer: Show more stands. */
  readonly foundMore = signal(false);
  /** A search, or a Show more, is on its way. */
  readonly searching = signal(false);
  /** The last search, or the last Show more, failed. */
  readonly searchFailed = signal(false);
  /** What the last answer handed out for Show more to send back, as it came. */
  private moreToSend: KeeperSearchMore | null = null;
  /** The searches counted, so an answer that a newer search overtook, or that comes after the search was ended, is dropped. */
  private searches = 0;

  // --- the opened pictures ------------------------------------------------------

  /** The opened small pictures, by the keeper's id, each as an address of the browser's own. The list and a search share them, and a keeper that comes again in a later answer is not opened a second time. */
  private readonly smallPictures = new Map<string, string>();
  /** The keepers that were opened for their own page, by the keeper's id. */
  private readonly opened = new Map<string, OpenedKeeper>();
  /** The original that Download fetched last, as the file that is handed over: a second tap on Download for the same keeper finds it here. */
  private original: { keeperId: string; file: File } | null = null;
  /** The keeper whose original is held and whose share sheet the phone would not open, because the tap was too old by the time the original had come; null otherwise. That keeper's page says that the photo is ready and that Download is to be tapped again. */
  readonly sheetRefused = signal<string | null>(null);
  /** How far the Your keepers page was scrolled when a keeper was opened from it; null when none was, and after the page has taken it. */
  private place: number | null = null;

  // --- the upload -----------------------------------------------------------------

  /** The photos of the upload, in the order in which they were picked; empty while there is none. */
  readonly photos = signal<UploadPhoto[]>([]);
  /** The upload is sending: at least one photo is on its way, or has its turn right now. */
  readonly saving = signal(false);
  /** The masterpod said that the pod has saved its keepers of 24 hours, and the upload stopped there. */
  readonly stopped = signal(false);
  /** With `stopped`: the moment at which the next keeper becomes free, as the masterpod named it, or null when it named none. */
  readonly nextAt = signal<string | null>(null);
  /** How many keepers a pod saves in any 24 hours, as the masterpod named it when the photos were picked: the sentence of the limit says it. */
  readonly perDay = signal(0);
  /** The member's tags for the photos of the upload. */
  private tags: string[] = [];
  /** The uploads counted, so a photo that was on its way when the upload was put away changes nothing. */
  private uploads = 0;
  /** How many senders of the upload are at work: AT_A_TIME at the most. */
  private senders = 0;
  /** The masterpod's two limits for a photo's file, as it named them when the photos were picked: the most bytes, and the most pixels, width times height. The sentence of a photo that is too large says both. 0 when the masterpod named none: the masterpod alone judges then. */
  readonly maxPhotoBytes = signal(0);
  readonly maxPhotoPixels = signal(0);

  constructor() {
    // The session ended, or another pod unlocked in this tab: everything here is dropped. The effect goes by the pod's id and not by whether a session is open, so a change from one pod straight to another is seen too.
    effect(() => {
      const pod = this.session.anopodId();
      untracked(() => {
        if (pod !== this.pod) this.drop(pod);
      });
    });
  }

  /** Hands every opened picture's address back to the browser, forgets everything, and takes `pod` as the pod of whatever comes next. */
  private drop(pod: string | null): void {
    this.forgetList();
    this.stale = false;
    this.endSearch();
    this.clearUpload();
    for (const address of this.smallPictures.values()) URL.revokeObjectURL(address);
    this.smallPictures.clear();
    for (const keeper of this.opened.values()) URL.revokeObjectURL(keeper.picture);
    this.opened.clear();
    this.original = null;
    this.sheetRefused.set(null);
    this.pod = pod;
  }

  /** A call that comes before the effect above has run for a new pod drops what is held of the pod before, here. */
  private own(): void {
    const me = this.session.anopodId();
    if (me !== this.pod) this.drop(me);
  }

  // --- the list ---------------------------------------------------------------

  /**
   * Reads the list on: the newest 30 keepers when nothing was read yet,
   * and the 30 after the ones that are held otherwise. It does nothing
   * while a read is on its way, and nothing once no keeper is left. A read
   * that fails leaves the list as it stands and sets `failed`; the next
   * call makes the same read again.
   */
  async read(): Promise<void> {
    this.own();
    if (this.reading() || (this.total() !== null && !this.more())) return;
    const read = this.reads;
    this.reading.set(true);
    this.failed.set(false);
    try {
      const res = await this.api.listKeepers(this.total() === null ? null : this.next);
      if (read !== this.reads) return;
      if (!res.ok) {
        this.failed.set(true);
        return;
      }
      const page = await this.withPictures(res.body.keepers);
      if (read !== this.reads) return;
      const held = new Set(this.keepers().map((keeper) => keeper.keeperId));
      this.keepers.update((list) => [...list, ...page.filter((keeper) => !held.has(keeper.keeperId))]);
      this.total.set(res.body.total);
      this.next = res.body.next;
      this.more.set(res.body.next !== null);
    } catch {
      if (read === this.reads) this.failed.set(true);
    } finally {
      if (read === this.reads) this.reading.set(false);
    }
  }

  /** The Your keepers page says that it opens. A list that is of before a keeper was saved is forgotten here, before the page looks at it, so that the page's first read begins with the newest keepers. */
  opening(): void {
    this.own();
    if (!this.stale) return;
    this.stale = false;
    this.forgetList();
  }

  /** A keeper was saved by something other than this service's own upload: a photo of an anoTool was made a keeper. The list that is held is of before it, so the Your keepers page begins anew at its next opening. */
  savedElsewhere(): void {
    this.own();
    this.stale = true;
  }

  /** The Your keepers page hands over how far it is scrolled, when a keeper is opened from it. */
  keepPlace(place: number): void {
    this.place = place;
  }

  /** The Your keepers page asks, when it opens, how far it was scrolled when a keeper was opened from it. It is handed out once, to the page that opens next: that is the way back from the keeper, unless the person went another way meanwhile. Null when the small pictures on the page are no longer the ones of that moment. */
  takePlace(): number | null {
    const place = this.place;
    this.place = null;
    return place;
  }

  /** Forgets the list, so that the next read begins with the newest keepers. The opened pictures stay. */
  private forgetList(): void {
    this.reads += 1;
    this.place = null;
    this.keepers.set([]);
    this.total.set(null);
    this.more.set(false);
    this.reading.set(false);
    this.failed.set(false);
    this.next = null;
  }

  /**
   * The keepers of an answer as the pages draw them, each with its small
   * picture opened. A keeper whose small picture did not come, or does
   * not open with this tab's chat keys, or opens to something that is no
   * picture, has none.
   */
  private async withPictures(items: KeeperItem[]): Promise<Keeper[]> {
    const pod = this.pod;
    const keepers: Keeper[] = [];
    for (const item of items) {
      let picture = this.smallPictures.get(item.keeperId) ?? null;
      if (picture === null && item.thumbnail !== null) {
        picture = await this.pictureOf(item.thumbnail, item.keeperId, 'thumbnail');
        // The session ended while this picture was opened: it is no picture of the pod that is here now.
        if (pod !== this.pod) {
          if (picture !== null) URL.revokeObjectURL(picture);
          return [];
        }
        // The list and a search may open the same keeper at the same moment: the one that was first stays, and this one's address goes back to the browser.
        const first = this.smallPictures.get(item.keeperId);
        if (first !== undefined) {
          if (picture !== null) URL.revokeObjectURL(picture);
          picture = first;
        } else if (picture !== null) {
          this.smallPictures.set(item.keeperId, picture);
        }
      }
      keepers.push({ keeperId: item.keeperId, takenAt: item.takenAt, takenKnown: item.takenKnown, tags: item.tags, videoMs: item.videoMs ?? null, picture });
    }
    return keepers;
  }

  /** One size of a keeper, as the masterpod handed it out, opened and made into an address of the browser's own. Null when this tab holds no chat keys, when the bytes do not open as that keeper's picture of that size, and when what they open to is no picture. */
  private async pictureOf(locked: string, keeperId: string, size: KeeperSize): Promise<string | null> {
    const bytes = await this.bytesOf(locked, keeperId, size);
    return bytes === null ? null : imageObjectUrl(bytes.picture, bytes.type);
  }

  /** One size of a keeper opened: the picture's bytes and its type, read off its own first bytes. Null as pictureOf says. */
  private async bytesOf(locked: string, keeperId: string, size: KeeperSize): Promise<{ picture: Uint8Array; type: string } | null> {
    const chat = this.session.getChatKeys();
    if (chat === null) return null;
    try {
      const picture = await this.crypto.openKeeper(this.crypto.fromBase64(locked), chat, keeperId, SIZE_NUMBER[size]);
      const type = pictureTypeOf(picture);
      return type === null ? null : { picture, type };
    } catch {
      return null;
    }
  }

  // --- the search -------------------------------------------------------------

  /**
   * Search: sends the sentence in the box, with the phone's own date, and
   * shows what the masterpod found in the place of the list. A sentence of
   * spaces alone is not sent. What a search before it found is taken off
   * the page first.
   */
  async search(): Promise<void> {
    this.own();
    const sentence = whole(this.sentence()).trim();
    if (sentence === '') return;
    this.searches += 1;
    this.place = null;
    this.searchOn.set(true);
    this.found.set([]);
    this.answered.set(false);
    this.foundMore.set(false);
    this.moreToSend = null;
    await this.ask({ sentence, today: ownDay(new Date()) });
  }

  /** Show more: sends back what the last answer handed out for it, as it came, and puts the keepers of the masterpod's next answer under the ones on the page. After a Show more that failed, the same is sent again. */
  async showMore(): Promise<void> {
    this.own();
    if (this.searching() || this.moreToSend === null) return;
    await this.ask({ more: this.moreToSend });
  }

  /** One request of the search and what its answer changes. A request that fails leaves the page's keepers and its Show more as they stand. */
  private async ask(query: { sentence: string; today: string } | { more: KeeperSearchMore }): Promise<void> {
    const search = this.searches;
    this.searching.set(true);
    this.searchFailed.set(false);
    try {
      const res = await this.api.searchKeepers(query);
      if (search !== this.searches) return;
      if (!res.ok) {
        this.searchFailed.set(true);
        return;
      }
      const page = await this.withPictures(res.body.keepers);
      if (search !== this.searches) return;
      const shown = new Set(this.found().map((keeper) => keeper.keeperId));
      this.found.update((list) => [...list, ...page.filter((keeper) => !shown.has(keeper.keeperId))]);
      this.answered.set(true);
      this.moreToSend = res.body.more;
      this.foundMore.set(res.body.more !== null);
    } catch {
      if (search === this.searches) this.searchFailed.set(true);
    } finally {
      if (search === this.searches) this.searching.set(false);
    }
  }

  /** Show all keepers, and See your keepers at the end of an upload: the search leaves the page, its box is emptied, and the list stands there again. */
  endSearch(): void {
    this.searches += 1;
    this.place = null;
    this.sentence.set('');
    this.searchOn.set(false);
    this.found.set([]);
    this.answered.set(false);
    this.foundMore.set(false);
    this.searching.set(false);
    this.searchFailed.set(false);
    this.moreToSend = null;
  }

  // --- one keeper ---------------------------------------------------------------

  /** One keeper for its own page: its picture of 720 pixels, opened, with its day and the member's tags. A keeper that was opened before in this session is handed out at once. Null when the masterpod did not hand the picture out, and when this wallet could not open it. */
  async open(keeperId: string): Promise<OpenedKeeper | null> {
    this.own();
    const held = this.opened.get(keeperId);
    if (held !== undefined) return held;
    const pod = this.pod;
    try {
      const res = await this.api.getKeeper(keeperId, 'medium');
      if (!res.ok || pod !== this.pod) return null;
      const picture = await this.pictureOf(res.body.picture, keeperId, 'medium');
      if (picture === null) return null;
      const before = pod === this.pod ? this.opened.get(keeperId) : undefined;
      if (pod !== this.pod || before !== undefined) {
        // The session ended meanwhile, or a second call for the same keeper was the faster one.
        URL.revokeObjectURL(picture);
        return before ?? null;
      }
      const keeper: OpenedKeeper = { keeperId, takenAt: res.body.takenAt, takenKnown: res.body.takenKnown, tags: res.body.tags, videoMs: res.body.videoMs ?? null, picture };
      this.opened.set(keeperId, keeper);
      return keeper;
    } catch {
      return null;
    }
  }

  /**
   * Download: fetches a keeper's original, opens it, and hands it to the
   * person as a file named keeper- and the photo's day and time, the way
   * Joy's Download hands a picture over (joy.service). On an iPhone or an
   * iPad that is the phone's own share sheet, where Apple's "Save Image"
   * puts the photo into Photos; everywhere else it is a plain download.
   * False when the original did not come or did not open.
   *
   * The original is fetched at the tap and is some megabytes, and a share
   * sheet opens only for a tap that is a few seconds old. So the file
   * that was fetched last is held. When the phone would not open the
   * sheet because the fetch took too long, `sheetRefused` names the
   * keeper, and its page says that the photo is ready; the next tap on
   * Download finds the file here and hands it over inside the tap.
   */
  async download(keeper: OpenedKeeper): Promise<boolean> {
    this.own();
    this.sheetRefused.set(null);
    if (this.original?.keeperId === keeper.keeperId) {
      this.handOver(this.original);
      return true;
    }
    const pod = this.pod;
    try {
      const res = await this.api.getKeeper(keeper.keeperId, 'original');
      if (!res.ok || pod !== this.pod) return false;
      const bytes = await this.bytesOf(res.body.picture, keeper.keeperId, 'original');
      if (bytes === null || pod !== this.pod) return false;
      const name = `keeper-${keeper.takenAt.replace(/[T:]/g, '-')}.${bytes.type === 'image/png' ? 'png' : bytes.type === 'image/webp' ? 'webp' : 'jpg'}`;
      const file = new File([bytes.picture as BlobPart], name, { type: bytes.type });
      this.original = { keeperId: keeper.keeperId, file };
      this.handOver(this.original);
      return true;
    } catch {
      return false;
    }
  }

  /** Hands the held original to the person, and takes note when the phone would not open its share sheet for it. The note is taken only while that original is still the one that is held. */
  private handOver(held: { keeperId: string; file: File }): void {
    handOver(held.file, () => {
      if (this.original === held) this.sheetRefused.set(held.keeperId);
    });
  }

  // --- the upload -----------------------------------------------------------------

  /** Save: begins an upload of the picked files, in their order, each with the member's tags. `perDay` is the masterpod's number of keepers in 24 hours, for the sentence of the limit, and `maxPhotoBytes` and `maxPhotoPixels` are its two limits for a photo's file. Each photo gets an address of the browser's own for its picked file, from which the page shows the file itself, small. An upload that ended before is put away first. */
  startUpload(files: File[], tags: string[], perDay: number, maxPhotoBytes: number, maxPhotoPixels: number): void {
    this.own();
    this.clearUpload();
    this.tags = [...tags];
    this.perDay.set(perDay);
    this.maxPhotoBytes.set(Number.isInteger(maxPhotoBytes) && maxPhotoBytes > 0 ? maxPhotoBytes : 0);
    this.maxPhotoPixels.set(Number.isInteger(maxPhotoPixels) && maxPhotoPixels > 0 ? maxPhotoPixels : 0);
    this.photos.set(files.map((file) => ({ keeperId: this.crypto.randomHex(32), file, state: 'waiting' as const, picture: URL.createObjectURL(file) })));
    this.send();
  }

  /** Try again on a photo that was not saved: it waits once more and is sent with the id it has. A sender takes the waiting photos in the order of the pick, so this one goes before later photos that still wait. */
  tryAgain(keeperId: string): void {
    this.own();
    if (!this.photos().some((photo) => photo.keeperId === keeperId && photo.state === 'failed')) return;
    this.setPhoto(keeperId, { state: 'waiting' });
    this.send();
  }

  /** The browser cannot show a photo's picked file, which the page learns when it tries: the file's address is handed back to the browser, and the photo's line, or its tick, stands with no picture. */
  noPicture(keeperId: string): void {
    const photo = this.photos().find((one) => one.keeperId === keeperId);
    if (photo === undefined || photo.picture === null) return;
    URL.revokeObjectURL(photo.picture);
    this.setPhoto(keeperId, { picture: null });
  }

  /** Upload more: the upload that ended is put away, and the addresses of its picked files are handed back to the browser. */
  clearUpload(): void {
    this.uploads += 1;
    this.senders = 0;
    for (const photo of this.photos()) {
      if (photo.picture !== null) URL.revokeObjectURL(photo.picture);
    }
    this.photos.set([]);
    this.saving.set(false);
    this.stopped.set(false);
    this.nextAt.set(null);
    this.perDay.set(0);
    this.maxPhotoBytes.set(0);
    this.maxPhotoPixels.set(0);
    this.tags = [];
  }

  /**
   * Has the waiting photos sent, AT_A_TIME of them at the same moment,
   * until none waits. A call while that many senders are at work starts
   * none, and a sender at work finds the photo that Try again made wait.
   */
  private send(): void {
    const upload = this.uploads;
    const pod = this.pod;
    while (this.senders < AT_A_TIME && this.photos().some((one) => one.state === 'waiting')) {
      this.senders += 1;
      this.saving.set(true);
      // A sender takes its first photo before this loop looks again: it marks the photo as on its way before it waits for anything.
      void this.sender(upload, pod).finally(() => {
        // An upload that was put away meanwhile has its count set to nothing already.
        if (upload !== this.uploads) return;
        this.senders -= 1;
        if (this.senders === 0) this.saving.set(false);
      });
    }
  }

  /**
   * One sender: takes the waiting photos, one after the other, in the
   * order of the pick, until none waits. When the masterpod says that the
   * pod has saved its keepers of 24 hours, that photo and every photo
   * that still waits are stopped; a photo that another sender has on its
   * way at that moment gets its own answer. A photo whose turn ends in an
   * error of this wallet's own is not saved, and the next one has its
   * turn.
   */
  private async sender(upload: number, pod: string | null): Promise<void> {
    for (;;) {
      if (upload !== this.uploads) return;
      const photo = this.photos().find((one) => one.state === 'waiting');
      if (photo === undefined) return;
      this.setPhoto(photo.keeperId, { state: 'saving' });
      let outcome: Outcome;
      try {
        outcome = await this.sendOne(photo, upload, pod);
      } catch {
        outcome = { kind: 'failed' };
      }
      if (upload !== this.uploads) return;
      if (outcome.kind === 'limit') {
        this.stopped.set(true);
        this.nextAt.set(outcome.nextAt);
        this.photos.update((list) => list.map((one) => (one.keeperId === photo.keeperId || one.state === 'waiting' ? { ...one, state: 'stopped' as const } : one)));
        return;
      }
      this.setPhoto(photo.keeperId, { state: outcome.kind });
      // The list that is held is of before this keeper: the Your keepers page has it read anew when it opens next.
      if (outcome.kind === 'saved') this.stale = true;
    }
  }

  /**
   * One photo's turn. The photo is made ready, and then sent: a form
   * with the signed request and the picked file as it is. The masterpod
   * answers 201 when it saved the keeper, and 200 when it has that keeper
   * already, which is how a photo is answered that was sent a second time
   * after its first answer never came: both are saved. A photo that the
   * masterpod could not take at that moment (503 keepers busy, 503
   * keepers unavailable), and one to which no answer of the masterpod's
   * came, is sent again after RESEND_WAIT_MS, RESENDS times at the most.
   * No answer of the masterpod's is no answer at all, the wallet server's
   * own 502 for a masterpod that did not answer it, and a 502, 503 or 504
   * that a server on the way put in the masterpod's place. 429 too many
   * keepers today, the masterpod's own word, ends the upload. A file
   * that the masterpod refuses for what it is stays refused, with its
   * own sentence and no Try again: 400 wrong photo kind, 413 photo too
   * large and 400 photo unreadable. Every other answer leaves the photo
   * not saved, 503 keepers are off among them, and 408, with which a
   * server ends a request that took longer to arrive than it allows.
   *
   * `pod` is the pod that the upload began under. A request is signed by
   * the session that is open at the moment it is sent, and making a photo
   * ready takes a moment: so right before each request the pod of that
   * moment is looked at, and nothing is sent once it is another.
   */
  private async sendOne(photo: UploadPhoto, upload: number, pod: string | null): Promise<Outcome> {
    let made: { body: KeeperUpload } | { refused: Refused };
    try {
      made = await this.ready(photo);
    } catch {
      // The phone no longer hands the file out, or the browser could not work out its SHA-256: a second try would end the same way, so the photo gets the sentence that says to pick another one, and no Try again.
      return { kind: 'unreadable' };
    }
    if ('refused' in made) return { kind: made.refused };
    for (let sent = 0; ; sent += 1) {
      if (upload !== this.uploads || pod === null || this.session.anopodId() !== pod) return { kind: 'failed' };
      const res = await this.api.addKeeper(made.body, photo.file, SAVE_TIMEOUT_MS);
      if (res.ok) return { kind: 'saved' };
      const refusal = res.body as unknown as { error?: unknown; nextAt?: unknown } | null;
      const reason = typeof refusal?.error === 'string' ? refusal.error : '';
      if (res.status === 429 && reason === 'too many keepers today') return { kind: 'limit', nextAt: typeof refusal?.nextAt === 'string' ? refusal.nextAt : null };
      if (res.status === 400 && reason === 'wrong photo kind') return { kind: 'wrongKind' };
      if (res.status === 413 && reason === 'photo too large') return { kind: 'tooLarge' };
      if (res.status === 400 && reason === 'photo unreadable') return { kind: 'unreadable' };
      const again = res.status === 0 || res.status === 502 || res.status === 504 || (res.status === 503 && reason !== 'keepers are off');
      if (!again || sent >= RESENDS || upload !== this.uploads) return { kind: 'failed' };
      await new Promise((resolve) => setTimeout(resolve, RESEND_WAIT_MS));
    }
  }

  /**
   * Makes one photo ready to be sent, and draws nothing. It looks at the
   * file's first bytes and at its number of bytes: a file that is no
   * JPEG, PNG or WebP, and one with more bytes than the masterpod takes,
   * is refused here and never travels. Then it reads the day, the time
   * and the place from the picked file, and works out the SHA-256 of the
   * file's bytes, which the signed request names beside their number. A
   * file that names no day gets the phone's own day and time of this
   * moment, and the masterpod is told that the file named none.
   */
  private async ready(photo: UploadPhoto): Promise<{ body: KeeperUpload } | { refused: Refused }> {
    const file = photo.file;
    if (pictureTypeOf(new Uint8Array(await file.slice(0, 12).arrayBuffer())) === null) return { refused: 'wrongKind' };
    if (this.maxPhotoBytes() > 0 && file.size > this.maxPhotoBytes()) return { refused: 'tooLarge' };
    const notes = await readPhotoNotes(file);
    const photoSha256 = await this.crypto.sha256OfBytes(await file.arrayBuffer());
    return {
      body: {
        keeperId: photo.keeperId,
        photoBytes: file.size,
        photoSha256,
        takenAt: notes.takenAt ?? ownDayAndTime(new Date()),
        takenKnown: notes.takenAt !== null,
        place: notes.place,
        tags: this.tags,
      },
    };
  }

  /** Changes one photo of the upload, found by its id. */
  private setPhoto(keeperId: string, change: Partial<Pick<UploadPhoto, 'state' | 'picture'>>): void {
    this.photos.update((list) => list.map((photo) => (photo.keeperId === keeperId ? { ...photo, ...change } : photo)));
  }
}

/** A text without the half of a character pair that stands alone, which a box that counts its letters can leave at its end: the masterpod takes no text that holds one. */
export function whole(text: string): string {
  return text.replace(/\p{Cs}/gu, '');
}

/** A keeper's day as the wallet writes every date, in the language whose tag is given: "Apr 13, 2024", "13 เม.ย. 2024". A keeper's day and time carry no time zone, so the day reads the same wherever the phone is. */
export function keeperDay(takenAt: string, tag: string): string {
  return new Date(`${takenAt}Z`).toLocaleDateString(tag, { dateStyle: 'medium', timeZone: 'UTC' });
}

/** A moment as the phone's own day, YYYY-MM-DD. */
function ownDay(moment: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${String(moment.getFullYear()).padStart(4, '0')}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}`;
}

/** A moment as the phone's own day and time, YYYY-MM-DDTHH:MM:SS with no time zone: the form of a camera's day and time. */
export function ownDayAndTime(moment: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${ownDay(moment)}T${two(moment.getHours())}:${two(moment.getMinutes())}:${two(moment.getSeconds())}`;
}

/** True on an iPhone or an iPad, by the browser's user agent, as Joy's Download tells them; an iPad may name itself a Mac, and is told by its touch screen then. */
function onIphoneOrIpad(): boolean {
  const agent = navigator.userAgent;
  return agent.includes('iPhone') || agent.includes('iPad') || (agent.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

/** Hands a file to the person: the phone's own share sheet on an iPhone or an iPad whose browser can share a file, and a plain download everywhere else. `refused` is called when the phone would not open the sheet. */
export function handOver(file: File, refused: () => void): void {
  if (onIphoneOrIpad() && typeof navigator.share === 'function' && (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] }))) {
    // The browser refuses the call, as NotAllowedError, when the tap is too old for a sheet. Closing the sheet rejects the call too, as an abort, and that is no failure of the download.
    navigator.share({ files: [file] }).catch((err: unknown) => {
      if ((err as { name?: unknown } | null)?.name === 'NotAllowedError') refused();
    });
    return;
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
}
