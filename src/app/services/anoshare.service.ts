import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { imageObjectUrl, pictureTypeOf } from '../images';
import { CryptoService } from './crypto.service';
import { handOver } from './keepers.service';
import { LanguageService } from './language.service';
import { ApiResponse } from './log.service';
import { AnoCircleMorePeople, AnoCirclePeople, KeeperCircles, KeeperShare, KeeperSize, MasterpodApiService, Profile, SharedKeeperComment, SharedKeeperItem, SharedKeeperRow } from './masterpod-api.service';
import { Bytes } from './passkey.service';
import { SessionService } from './session.service';
import { SettingsService } from './settings.service';

/** A circle of this pod's own as the pages draw it: its id, its name as this wallet decrypted it, how many people are in it, and how many invitations to it are not answered yet. `name` is null for a name that this wallet could not decrypt. */
export interface AnoCircle {
  circleId: string;
  name: string | null;
  people: number;
  invited: number;
}

/** What the anoShare page shows: this pod's own circles; the members who share keepers with this pod, each with how many; the invitations to this pod that are not answered yet; how many people one circle takes; and how many circles a pod has at the most. */
export interface AnoShareNow {
  circles: AnoCircle[];
  sharing: { owner: Profile; keepers: number }[];
  invites: { owner: Profile; invitedAt: string }[];
  places: number;
  circlesMax: number;
}

/** A shared keeper in the list of what one member shares with this pod: the id under which it is shared, the keeper's id, when it was shared, the masterpod's running number, a video keeper's length in thousandths of a second, null for a photo, and the small picture, decrypted, as an address of the browser's own. `picture` is null when the masterpod had no small picture to hand out, and when this wallet could not decrypt the one that came. */
export interface SharedKeeper {
  sharedId: string;
  keeperId: string;
  sharedAt: string;
  seq: number;
  videoMs: number | null;
  picture: string | null;
}

/** One shared keeper opened for its own page: the picture of 720 pixels as an address of the browser's own, the member who shares it, whether that is this pod, and the numbers of likes and of comments with whether this pod likes it, as the masterpod answered them when the keeper was opened. */
export interface OpenedSharedKeeper {
  sharedId: string;
  circleId: string;
  keeperId: string;
  sharedAt: string;
  owner: Profile;
  mine: boolean;
  videoMs: number | null;
  likes: number;
  comments: number;
  liked: boolean;
  picture: string;
}

/** A comment on a shared keeper as the page draws it: `text` is null for a comment that this wallet could not decrypt. */
export interface SharedComment {
  commentId: string;
  seq: number;
  createdAt: string;
  from: Profile;
  text: string | null;
}

/** The comments on a shared keeper as one read brought them, with how many comments it has in all, how many like it, and whether this pod does. */
export interface SharedCommentsRead {
  comments: SharedComment[];
  total: number;
  likes: number;
  liked: boolean;
}

/**
 * How a Save of the Share dialog ended. `shared`: everything is written.
 * `checking`: the keeper is a video that was shared with no circle, and
 * the masterpod is checking it; it is shared when that is done.
 * `stopped`: the picture check stopped the keeper, under `rule`, and it
 * is not shared. `busy`: the masterpod could not check or share it at
 * that moment. `failed`: anything else.
 */
export type ShareOutcome = { kind: 'shared' } | { kind: 'checking' } | { kind: 'stopped'; rule: string } | { kind: 'busy' } | { kind: 'failed' };

/** The keys of one circle in this wallet's memory: the circle's 96 secret bytes, the key of the keys of its shared keepers, and the key of its comments. */
interface CircleKeys {
  secret: Bytes;
  keys: Bytes;
  text: Bytes;
}

/** How long the wallet waits for the masterpod's answer to a request of anoShare. */
const ANSWER_TIMEOUT_MS = 30_000;

/** How long it waits for the answer when a keeper is shared: the masterpod gives the picture check 25 seconds, and the doormen in front of it end a request after 30. */
const SHARE_TIMEOUT_MS = 40_000;

/** How long it waits for a list of shared keepers with their small pictures, and for one size of one shared keeper. */
const PICTURES_TIMEOUT_MS = 60_000;

/** How many comments one read brings. */
export const SHARED_COMMENTS_PAGE = 20;

/** The number of each size as the masterpod binds it into a keeper's encryption. */
const SIZE_NUMBER: Record<KeeperSize, 1 | 2 | 3> = { thumbnail: 1, medium: 2, original: 3 };

/** How the masterpod names a keeper that the picture check stopped: the rule's name is the first group. */
const STOPPED = /^picture stopped: ([a-z]{2,20})$/;

/** The masterpod's word for why it refused, or an empty text. */
export function shareErrorOf(res: ApiResponse<unknown>): string {
  const reason = (res.body as { error?: unknown } | null)?.error;
  return typeof reason === 'string' ? reason : '';
}

/** The day of a moment as the wallet writes every date, in the language whose tag is given, by the phone's own clock: "Dec 24, 2026", "24 ธ.ค. 2026". */
export function sharedDay(moment: string, tag: string): string {
  return new Date(moment).toLocaleDateString(tag, { dateStyle: 'medium' });
}

/**
 * anoShare in this wallet: a member shares keepers with their anoCircles.
 * An anoCircle, a circle for short, is a list of people that belongs to
 * one member, its owner. The people in a circle see what its owner
 * shared with it, like it, comment on it and download a shared photo.
 * Only the owner sees a circle's name and who is in it.
 *
 * A shared keeper is not copied. A circle has a secret, 96 random bytes
 * that the owner's wallet makes; the owner and each person in the circle
 * have a copy of it, encrypted to that pod's chat keys, and the
 * masterpod can decrypt none of them. When a keeper is shared, the
 * owner's wallet works out the keys of the keeper's three sizes, and of
 * a video keeper's video, and encrypts them with a key from the circle's
 * secret (share). The wallet of a person in the circle decrypts those
 * keys with its copy of the secret, and with them a size as the
 * masterpod hands it out from the owner's own file. A comment's text is
 * encrypted with a second key from the circle's secret, so the masterpod
 * cannot read it.
 *
 * When a keeper is shared with its first circle, the wallet also hands
 * the masterpod the key of the keeper's 720-pixel size, with which the
 * masterpod decrypts that size and has it judged by the picture check,
 * and for a video keeper the video's key, with which it checks six
 * pictures from inside the video before it shares it.
 *
 * This service is what the pages of anoShare share, and it lives longer
 * than a page. It holds, in the page's memory alone and for the pod that
 * is logged in: the keys of the circles that it has met; what the
 * anoShare page showed last (`now`); the list of what one member shares
 * with this pod, as far as it was read, so that the way back from one
 * shared keeper shows the small pictures at once; every small picture
 * and every picture of 720 pixels that it decrypted; and the original
 * that Download fetched last. Nothing of it is written to the phone,
 * and everything is dropped when the session ends or another pod
 * unlocks in this tab.
 *
 * What several people share updates by itself. The answer of the
 * wallet's request of every few seconds (/check-anopod-status) carries
 * the pod's number of anoShare, which the masterpod raises at every
 * change that concerns this pod (`number`). A page that shows something
 * of anoShare reads it again when the number is another one. The list of
 * one member's shared keepers is read again without its small pictures
 * (rereadList): the wallet has them, and fetches only the small picture
 * of a keeper that is new to it.
 *
 * Every member has four circles from the start: Family, Friends,
 * Business and Acquaintances. The masterpod cannot make them, because it
 * can read neither a circle's name nor its secret. So this wallet makes
 * them, at the first read of the pod's circles (read), and writes into
 * the pod's settings that it did (settings.service, `anoCircles`), so
 * that a member who deletes them all does not get them again.
 */
@Injectable({ providedIn: 'root' })
export class AnoShareService {
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly session = inject(SessionService);
  private readonly settings = inject(SettingsService);
  private readonly lang = inject(LanguageService);

  /** The pod whose things these are. Another pod in the same tab starts with nothing. */
  private pod: string | null = null;

  /** The pod's number of anoShare, as the last answer of /check-anopod-status carried it; null while there is no answer, and from a masterpod that sends none. */
  readonly number = computed(() => this.session.status()?.anoShare ?? null);

  /** What the last read of the anoShare page's things brought; null until the first one. The Share dialog and the page of one keeper take the circles' names from it. */
  readonly now = signal<AnoShareNow | null>(null);

  /** This pod's own copy of the secret of each of its own circles, as the masterpod handed it out last, by the circle's id, as hex. */
  private readonly copies = new Map<string, string>();
  /** The keys of the circles that this wallet has met, its own and other members', by the circle's id. */
  private readonly circleKeys = new Map<string, CircleKeys>();
  /** The decrypted keys of the shared keepers that this wallet has met, by the id under which each is shared: three for a photo, four for a video. */
  private readonly keeperKeys = new Map<string, Bytes[]>();
  /** The decrypted small pictures, by the id under which the keeper is shared, each as an address of the browser's own. */
  private readonly smallPictures = new Map<string, string>();
  /** The shared keepers that were opened for their own page, by the id under which each is shared. */
  private readonly opened = new Map<string, OpenedSharedKeeper>();
  /** The original that Download fetched last, as the file that is handed over. */
  private original: { sharedId: string; file: File } | null = null;
  /** The shared keeper whose original is held and whose share sheet the phone would not open, because the tap was too old by the time the original had come; null otherwise. */
  readonly sheetRefused = signal<string | null>(null);

  // --- the list of what one member shares with this pod -----------------------

  /** The member whose shared keepers the list holds: their id, from the page's address. */
  private listOf: string | null = null;
  /** That member's profile, by the last answer; null until one has come. */
  readonly listOwner = signal<Profile | null>(null);
  /** The shared keepers as far as they were read, the one that was shared last first. */
  readonly shared = signal<SharedKeeper[]>([]);
  /** How many keepers that member shares with this pod in all, by the last answer; null until the first answer has come. */
  readonly sharedTotal = signal<number | null>(null);
  /** Keepers are left after the ones that were read. */
  readonly sharedMore = signal(false);
  /** A read of the list is on its way. */
  readonly sharedReading = signal(false);
  /** The last read of the list failed (`failed`), or the masterpod answered that this member shares nothing with this pod (`gone`). */
  readonly sharedFailed = signal<'failed' | 'gone' | null>(null);
  /** Where the last page ended, as the masterpod handed it out. */
  private listNext: number | null = null;
  /** The pod's number of anoShare at the moment the list was last read from its top, or read again. */
  private listNumber: number | null = null;
  /** The reads of the list, one after the other: a read again never runs beside a read of the next page. */
  private listTurn: Promise<void> = Promise.resolve();
  /** The lists counted, so an answer that comes after the list was forgotten is dropped. */
  private lists = 0;
  /** How far the page of the list was scrolled when a keeper was opened from it; null when none was, and after the page has taken it. */
  private place: number | null = null;

  constructor() {
    // The session ended, or another pod unlocked in this tab: everything here is dropped.
    effect(() => {
      const pod = this.session.anopodId();
      untracked(() => {
        if (pod !== this.pod) this.drop(pod);
      });
    });
  }

  /** Hands every decrypted picture's address back to the browser, writes zeros over every key, forgets everything, and takes `pod` as the pod of whatever comes next. */
  private drop(pod: string | null): void {
    this.forgetList(null);
    this.now.set(null);
    this.copies.clear();
    for (const one of this.circleKeys.values()) {
      one.secret.fill(0);
      one.keys.fill(0);
      one.text.fill(0);
    }
    this.circleKeys.clear();
    for (const keys of this.keeperKeys.values()) for (const key of keys) key.fill(0);
    this.keeperKeys.clear();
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

  // --- the circles of this pod, and who shares with it ---------------------------

  /**
   * Reads what the anoShare page shows (/list-anoshare), with the names
   * of this pod's circles decrypted, and holds it (`now`). Null when the
   * masterpod did not answer. `quiet` keeps the read out of the wallet's
   * log, for a read that a page makes by itself.
   *
   * This pod's own copy of each circle's secret is 1,725 bytes, so the
   * copies travel once in a login: the first read brings them, and each
   * later read asks for an answer without them. When such an answer
   * names a circle whose copy this wallet does not have, the read is
   * made once more with the copies.
   *
   * The first read of a pod whose settings do not say that the four
   * circles of the start were made makes them, named in the wallet's
   * language of that moment, and then writes into the pod's settings
   * that they were made. When an earlier making broke off after a
   * request that failed, the read makes the ones that are missing. A pod
   * whose settings say that they were made, or cannot be read, gets
   * none: a member who deleted them all has none.
   */
  async read(quiet = false): Promise<AnoShareNow | null> {
    this.own();
    const pod = this.pod;
    let res = await this.api.listAnoShare(ANSWER_TIMEOUT_MS, quiet, this.copies.size === 0);
    if (!res.ok || pod !== this.pod) return null;
    if ((await this.makeFirstCircles(res.body.circles)) || res.body.circles.some((one) => one.secret === undefined && !this.copies.has(one.circleId))) {
      res = await this.api.listAnoShare(ANSWER_TIMEOUT_MS, true);
      if (!res.ok || pod !== this.pod) return null;
    }
    const key = this.session.getEncryptionKey();
    const nameKey = key === null ? null : await this.crypto.circleNameKey(key);
    const circles: AnoCircle[] = [];
    for (const one of res.body.circles) {
      let name: string | null = null;
      try {
        if (nameKey !== null) name = await this.crypto.openCircleName(nameKey, one.circleId, one.name);
      } catch {
        name = null;
      }
      circles.push({ circleId: one.circleId, name, people: one.people, invited: one.invited });
    }
    if (pod !== this.pod) return null;
    // The copies of the circles that the pod has now are kept, the newly answered ones in the place of the held ones.
    const copies = new Map<string, string>();
    for (const one of res.body.circles) {
      const copy = one.secret ?? this.copies.get(one.circleId);
      if (copy !== undefined) copies.set(one.circleId, copy);
    }
    this.copies.clear();
    for (const [circleId, copy] of copies) this.copies.set(circleId, copy);
    const now: AnoShareNow = { circles, sharing: res.body.sharing, invites: res.body.invites, places: res.body.places, circlesMax: res.body.circlesMax };
    this.now.set(now);
    return now;
  }

  /**
   * The four circles of the start, for a pod whose settings do not say that they were made. Those of the four whose
   * names the pod's circles do not have are made: all four for a pod with no circle, and the ones that are missing
   * when an earlier making broke off after a request that failed. True when at least one was made, so that the list
   * is read once more.
   */
  private async makeFirstCircles(circles: { circleId: string; name: string }[]): Promise<boolean> {
    if (!this.settings.known()) await this.settings.load();
    if (!this.settings.known() || this.settings.settings()?.anoCircles === 'made') return false;
    const has = new Set<string>();
    if (circles.length > 0) {
      const key = this.session.getEncryptionKey();
      if (key === null) return false;
      const nameKey = await this.crypto.circleNameKey(key);
      for (const one of circles) {
        try {
          has.add(await this.crypto.openCircleName(nameKey, one.circleId, one.name));
        } catch {
          // A name that does not decrypt is none of the four.
        }
      }
    }
    let made = false;
    for (const name of this.lang.words().anoshare.firstCircles.filter((one) => !has.has(one))) {
      const res = await this.create(name);
      // A circle that was not made: the settings are not written, and the next read makes the ones that are missing.
      if (res === null || !res.ok) return made;
      made = true;
    }
    await this.settings.save({ anoCircles: 'made' }).catch(() => undefined);
    return made;
  }

  /** Makes a circle with that name: its id and its secret are made here, this pod's own copy of the secret is encrypted to its chat keys, and the name is encrypted with the pod's key of names. Null in a tab that has not the pod's keys. */
  async create(name: string): Promise<ApiResponse<{ circleId: string }> | null> {
    const chat = this.session.getChatKeys();
    const key = this.session.getEncryptionKey();
    if (chat === null || key === null) return null;
    const circleId = this.crypto.randomHex(32);
    const secret = this.crypto.newCircleSecret();
    const copy = await this.crypto.wrapSiteSecret(secret, this.crypto.toHex(chat.p256Public), this.crypto.toHex(chat.kemPublic));
    // The copy is decrypted once here: a circle whose secret this wallet could not decrypt again is never made.
    const back = await this.crypto.unwrapSiteSecret(copy, chat);
    const same = back.length === secret.length && back.every((byte, i) => byte === secret[i]);
    back.fill(0);
    secret.fill(0);
    if (!same) return null;
    const sealed = await this.crypto.sealCircleName(await this.crypto.circleNameKey(key), circleId, name);
    return this.api.createAnoCircle(circleId, this.crypto.toHex(copy), sealed, ANSWER_TIMEOUT_MS);
  }

  /** Gives a circle of this pod's own a new name. Null in a tab that has not the pod's encryption key. */
  async rename(circleId: string, name: string): Promise<ApiResponse<{ circleId: string }> | null> {
    const key = this.session.getEncryptionKey();
    if (key === null) return null;
    const sealed = await this.crypto.sealCircleName(await this.crypto.circleNameKey(key), circleId, name);
    return this.api.renameAnoCircle(circleId, sealed, ANSWER_TIMEOUT_MS);
  }

  /** Deletes a circle of this pod's own. */
  deleteCircle(circleId: string): Promise<ApiResponse<{ circleId: string }>> {
    return this.api.deleteAnoCircle(circleId, ANSWER_TIMEOUT_MS);
  }

  /** The first people in a circle of this pod's own and its first open invitations, 30 of each at the most. */
  people(circleId: string, quiet = false): Promise<ApiResponse<AnoCirclePeople>> {
    return this.api.listAnoCirclePeople(circleId, ANSWER_TIMEOUT_MS, quiet);
  }

  /** The next people of that circle after the username `after`, or with `invited` its next open invitations. */
  morePeople(circleId: string, invited: boolean, after: string): Promise<ApiResponse<AnoCircleMorePeople>> {
    return this.api.listMoreAnoCirclePeople(circleId, invited, after, ANSWER_TIMEOUT_MS);
  }

  /**
   * Puts somebody into a circle of this pod's own: the circle's secret is
   * encrypted to that person's chat keys and sent with the request. The
   * masterpod answers `invited` for a person who is in none of this
   * pod's circles, who is asked once, and `added` for a person who is in
   * another one already. `cannot` is the answer for a person whose
   * anoPod has no chat keys, which is one with no finished setup. Null
   * when this wallet does not have the circle's secret.
   */
  async invite(circleId: string, anopodId: string): Promise<ApiResponse<{ state: 'invited' | 'added' }> | 'cannot' | null> {
    this.own();
    const pod = this.pod;
    const mine = await this.ownKeys(circleId);
    if (mine === null) return null;
    const keys = await this.api.getChatPublicKeys([anopodId]);
    if (pod !== this.pod) return null;
    if (!keys.ok) return { ok: false, status: keys.status, body: keys.body as unknown as { state: 'invited' | 'added' } };
    const theirs = keys.body.keys.find((one) => one.anopodId === anopodId);
    if (theirs === undefined) return 'cannot';
    const copy = await this.crypto.wrapSiteSecret(mine.secret, theirs.chatPublicKey, theirs.chatPublicKeyPq);
    return this.api.inviteToAnoCircle(circleId, anopodId, this.crypto.toHex(copy), ANSWER_TIMEOUT_MS);
  }

  /** Takes back an invitation to a circle of this pod's own. */
  withdraw(circleId: string, anopodId: string): Promise<ApiResponse<Record<string, never>>> {
    return this.api.withdrawAnoCircleInvite(circleId, anopodId, ANSWER_TIMEOUT_MS);
  }

  /** Takes somebody out of a circle of this pod's own. */
  remove(circleId: string, anopodId: string): Promise<ApiResponse<Record<string, never>>> {
    return this.api.removeFromAnoCircle(circleId, anopodId, ANSWER_TIMEOUT_MS);
  }

  /** Answers the invitation of a member who wants to share keepers with this pod. */
  answer(anopodId: string, accept: boolean): Promise<ApiResponse<{ anopodId: string }>> {
    return this.api.answerAnoCircleInvite(anopodId, accept, ANSWER_TIMEOUT_MS);
  }

  /** Stops showing this pod what one member shares with it: it leaves every circle of that member, and what this wallet holds of that member's shared keepers is forgotten. */
  async leave(anopodId: string): Promise<ApiResponse<{ anopodId: string }>> {
    const res = await this.api.leaveAnoCircles(anopodId, ANSWER_TIMEOUT_MS);
    if (res.ok && this.listOf === anopodId) this.forgetList(null);
    return res;
  }

  /** The keys of a circle of this pod's own, from its copy of the secret, which the masterpod handed out with the circles; when this wallet has no copy of that circle, the circles are read once more. Null when it has none even then. */
  private async ownKeys(circleId: string): Promise<CircleKeys | null> {
    if (!this.copies.has(circleId)) await this.read(true);
    const copy = this.copies.get(circleId);
    return copy === undefined ? null : this.keysOf(circleId, copy);
  }

  /** The keys of a circle, from this pod's copy of the circle's secret, 1,725 bytes as hex: decrypted with the pod's chat keys once, and held. Null in a tab that has no chat keys, and for a copy that does not decrypt. */
  private async keysOf(circleId: string, copyHex: string): Promise<CircleKeys | null> {
    const held = this.circleKeys.get(circleId);
    if (held !== undefined) return held;
    const pod = this.pod;
    const chat = this.session.getChatKeys();
    if (chat === null) return null;
    try {
      const secret = await this.crypto.unwrapSiteSecret(this.crypto.fromHex(copyHex), chat);
      const made: CircleKeys = { secret, ...(await this.crypto.circleKeys(secret)) };
      // The session ended meanwhile, or another call for the same circle was the faster one.
      const first = pod === this.pod ? this.circleKeys.get(circleId) : undefined;
      if (pod !== this.pod || first !== undefined) {
        made.secret.fill(0);
        made.keys.fill(0);
        made.text.fill(0);
        return first ?? null;
      }
      this.circleKeys.set(circleId, made);
      return made;
    } catch {
      return null;
    }
  }

  // --- sharing a keeper of this pod's own ----------------------------------------

  /** The circles that a keeper of this pod's own is shared with, and for a video that the masterpod is checking, the circles that it will be shared with. */
  circlesOf(keeperId: string, quiet = false): Promise<ApiResponse<KeeperCircles>> {
    return this.api.listKeeperCircles(keeperId, ANSWER_TIMEOUT_MS, quiet);
  }

  /**
   * A Save of the Share dialog: the keeper is shared with the circles of
   * `add`, and taken out of the circles of `remove`. `video` says that
   * the keeper is a video, and `first` that it is shared with no circle
   * at this moment.
   *
   * For the circles of `add` the wallet asks for the heads of the
   * keeper's sizes (/get-keeper-heads), works out the key of each size
   * from its head, and for a video the video's key, and encrypts them
   * for each circle with that circle's key. With `first` the request
   * also carries the key of the 720-pixel size, for the picture check,
   * and for a video the video's key, for the check of the video; a
   * keeper that is shared with a circle already was checked then, and no
   * key is sent for it. When the masterpod answers that it needs the
   * keys after all, because the keeper was taken out of its last circle
   * meanwhile, the request is sent once more with them. The keys are
   * worked out anew at every Save and are held nowhere in this wallet.
   *
   * The circles of `add` are written first, so that a keeper that moves
   * from one circle to another is never shared with none in between and
   * is not checked a second time.
   */
  async share(keeperId: string, video: boolean, add: string[], remove: string[], first: boolean): Promise<ShareOutcome> {
    this.own();
    const pod = this.pod;
    let checking = false;
    try {
      if (add.length > 0) {
        const chat = this.session.getChatKeys();
        if (chat === null) return { kind: 'failed' };
        const heads = await this.api.getKeeperHeads(keeperId, ANSWER_TIMEOUT_MS);
        if (pod !== this.pod) return { kind: 'failed' };
        if (!heads.ok) return { kind: heads.status === 503 ? 'busy' : 'failed' };
        if (heads.body.heads.length !== 3 || (video && heads.body.videoHead === null)) return { kind: 'failed' };
        const keys: Bytes[] = [];
        for (const head of heads.body.heads) keys.push(await this.crypto.keeperSizeKey(this.crypto.fromBase64(head), chat));
        if (video && heads.body.videoHead !== null) keys.push(await this.crypto.videoKey(this.crypto.fromBase64(heads.body.videoHead), chat));
        try {
          const circles: KeeperShare[] = [];
          for (const circleId of add) {
            const mine = await this.ownKeys(circleId);
            if (mine === null || pod !== this.pod) return { kind: 'failed' };
            circles.push({ circleId, keys: this.crypto.toHex(await this.crypto.sealKeeperKeys(mine.keys, circleId, keeperId, keys)) });
          }
          const checkKey = this.crypto.toHex(keys[1]);
          const videoKey = video ? this.crypto.toHex(keys[3]) : null;
          let res = await this.api.shareKeeper(keeperId, circles, first ? checkKey : null, first ? videoKey : null, SHARE_TIMEOUT_MS);
          const reason = shareErrorOf(res);
          if (!res.ok && !first && res.status === 400 && (reason === 'check key needed' || reason === 'video key needed')) res = await this.api.shareKeeper(keeperId, circles, checkKey, videoKey, SHARE_TIMEOUT_MS);
          if (pod !== this.pod) return { kind: 'failed' };
          if (!res.ok) {
            const rule = STOPPED.exec(shareErrorOf(res));
            if (res.status === 422 && rule !== null) return { kind: 'stopped', rule: rule[1] };
            // The video is being checked already: it is shared when that is done.
            if (res.status === 409 && shareErrorOf(res) === 'being checked') return { kind: 'checking' };
            return { kind: res.status === 503 || res.status === 0 ? 'busy' : 'failed' };
          }
          checking = res.body.checking === true;
        } finally {
          for (const key of keys) key.fill(0);
        }
      }
      if (remove.length > 0) {
        const res = await this.api.unshareKeeper(keeperId, remove, ANSWER_TIMEOUT_MS);
        if (!res.ok || pod !== this.pod) return { kind: 'failed' };
      }
      return { kind: checking ? 'checking' : 'shared' };
    } catch {
      return { kind: 'failed' };
    }
  }

  // --- the keepers that one member shares with this pod --------------------------

  /** The page of one member's shared keepers says that it opens, with that member's id. A list of another member is forgotten, and so is one that the masterpod last answered with "not shared with you"; the list of this member stays otherwise, so that the way back from one keeper shows the small pictures at once. */
  openList(ownerId: string): void {
    this.own();
    if (this.listOf !== ownerId || this.sharedFailed() === 'gone') this.forgetList(ownerId);
  }

  /** Forgets the list, and takes `ownerId` as the member whose keepers the next read brings. The decrypted pictures stay. */
  private forgetList(ownerId: string | null): void {
    this.lists += 1;
    this.listOf = ownerId;
    this.listOwner.set(null);
    this.shared.set([]);
    this.sharedTotal.set(null);
    this.sharedMore.set(false);
    this.sharedReading.set(false);
    this.sharedFailed.set(null);
    this.listNext = null;
    this.listNumber = null;
    this.listTurn = Promise.resolve();
    this.place = null;
  }

  /** The page of the list hands over how far it is scrolled, when a keeper is opened from it. */
  keepPlace(place: number): void {
    this.place = place;
  }

  /** The page of the list asks, when it opens, how far it was scrolled when a keeper was opened from it. It is handed out once. */
  takePlace(): number | null {
    const place = this.place;
    this.place = null;
    return place;
  }

  /**
   * Reads the list on: the 30 keepers that were shared last when nothing
   * was read yet, and the 30 before the ones that are held otherwise,
   * each with its small picture (/list-shared-keepers). It does nothing
   * once no keeper is left. A read that fails leaves the list as it
   * stands and sets `sharedFailed`; the next call makes the same read
   * again.
   */
  readList(): Promise<void> {
    return this.inTurn(async (list, pod) => {
      const ownerId = this.listOf;
      if (ownerId === null || (this.sharedTotal() !== null && !this.sharedMore())) return;
      this.sharedReading.set(true);
      this.sharedFailed.set(null);
      const top = this.listNext === null;
      const number = this.number();
      const res = await this.api.listSharedKeepers(ownerId, this.listNext, true, PICTURES_TIMEOUT_MS);
      if (list !== this.lists || pod !== this.pod) return;
      if (!res.ok) {
        this.sharedFailed.set(res.status === 404 ? 'gone' : 'failed');
        this.sharedReading.set(false);
        return;
      }
      const keepers = await this.withPictures(res.body.keepers, res.body.secrets ?? {});
      if (list !== this.lists || pod !== this.pod) return;
      const held = new Set(this.shared().map((one) => one.sharedId));
      this.listOwner.set(res.body.owner);
      this.shared.update((now) => [...now, ...keepers.filter((one) => !held.has(one.sharedId))]);
      this.sharedTotal.set(res.body.total);
      this.listNext = res.body.next;
      this.sharedMore.set(res.body.next !== null);
      if (top) this.listNumber = number;
      this.sharedReading.set(false);
    });
  }

  /**
   * Reads the top of the list again, when the pod's number of anoShare is
   * no longer the one of the last read: the 30 keepers that were shared
   * last, with no small picture and no secret (/list-shared-keepers with
   * `thumbnails` false). A keeper that this wallet has keeps its
   * picture. A keeper that is new to it gets its small picture by a
   * request of its own (/get-shared-keeper). A keeper that is no longer
   * among them is taken off. When the masterpod's count of all keepers
   * says that something changed further down as well, the keepers below
   * those 30 are taken off the page, and scrolling down reads them
   * again. A read that fails changes nothing, and the next change of the
   * number reads again.
   */
  rereadList(): Promise<void> {
    return this.inTurn(async (list, pod) => {
      const ownerId = this.listOf;
      const number = this.number();
      if (ownerId === null || this.sharedTotal() === null || number === this.listNumber) return;
      const res = await this.api.listSharedKeepers(ownerId, null, false, ANSWER_TIMEOUT_MS, true);
      if (list !== this.lists || pod !== this.pod) return;
      if (!res.ok) {
        if (res.status === 404) {
          this.forgetList(ownerId);
          this.sharedFailed.set('gone');
        }
        return;
      }
      const held = this.shared();
      const byId = new Map(held.map((one) => [one.sharedId, one]));
      const page = res.body.keepers;
      const top: SharedKeeper[] = [];
      let added = 0;
      for (const row of page) {
        const have = byId.get(row.sharedId);
        if (have !== undefined) {
          top.push(have);
          continue;
        }
        added += 1;
        top.push({ sharedId: row.sharedId, keeperId: row.keeperId, sharedAt: row.sharedAt, seq: row.seq, videoMs: row.videoMs, picture: await this.smallPictureOf(row.sharedId) });
        if (list !== this.lists || pod !== this.pod) return;
      }
      const lowest = page.length === 0 ? Infinity : page[page.length - 1].seq;
      const inPage = new Set(page.map((row) => row.sharedId));
      const removed = held.filter((one) => one.seq >= lowest && !inPage.has(one.sharedId)).length;
      // What stands below the 30 stays while the masterpod's count agrees with it.
      const agrees = res.body.next !== null && res.body.total === (this.sharedTotal() ?? 0) + added - removed;
      this.listOwner.set(res.body.owner);
      this.shared.set(agrees ? [...top, ...held.filter((one) => one.seq < lowest)] : top);
      this.sharedTotal.set(res.body.total);
      if (!agrees) this.listNext = res.body.next;
      this.sharedMore.set(this.listNext !== null);
      this.listNumber = number;
    });
  }

  /** Runs a read of the list when every one that was asked before it has ended. The work is handed the list's count and the pod of the moment it was asked, and stops when either is no longer so. */
  private inTurn(work: (list: number, pod: string | null) => Promise<void>): Promise<void> {
    this.own();
    const list = this.lists;
    const pod = this.pod;
    const run = this.listTurn.then(() => (list === this.lists && pod === this.pod ? work(list, pod) : undefined));
    this.listTurn = run.then(
      () => undefined,
      () => undefined,
    );
    return run.catch(() => {
      if (list === this.lists && pod === this.pod) {
        this.sharedFailed.set('failed');
        this.sharedReading.set(false);
      }
    });
  }

  /** The keepers of an answer as the page draws them, each with its small picture decrypted. `secrets` is this pod's copy of the secret of each circle of the answer, by the circle's id. */
  private async withPictures(items: SharedKeeperItem[], secrets: Record<string, string>): Promise<SharedKeeper[]> {
    const pod = this.pod;
    const keepers: SharedKeeper[] = [];
    for (const item of items) {
      let picture = this.smallPictures.get(item.sharedId) ?? null;
      if (picture === null && typeof item.thumbnail === 'string') {
        const copy = Object.hasOwn(secrets, item.circleId) ? secrets[item.circleId] : undefined;
        const bytes = copy === undefined ? null : await this.bytesOf(item, copy, item.thumbnail, 'thumbnail');
        if (pod !== this.pod) return [];
        picture = bytes === null ? null : this.keepSmall(item.sharedId, imageObjectUrl(bytes.picture, bytes.type));
      }
      keepers.push({ sharedId: item.sharedId, keeperId: item.keeperId, sharedAt: item.sharedAt, seq: item.seq, videoMs: item.videoMs, picture });
    }
    return keepers;
  }

  /** The small picture of one shared keeper, by a request of its own: for a keeper that is new to a list that was read again without small pictures. Null when it did not come or did not decrypt. */
  private async smallPictureOf(sharedId: string): Promise<string | null> {
    const held = this.smallPictures.get(sharedId);
    if (held !== undefined) return held;
    const pod = this.pod;
    try {
      const res = await this.api.getSharedKeeper(sharedId, 'thumbnail', PICTURES_TIMEOUT_MS);
      if (!res.ok || pod !== this.pod) return null;
      const bytes = await this.bytesOf(res.body, res.body.secret, res.body.picture, 'thumbnail');
      if (bytes === null || pod !== this.pod) return null;
      return this.keepSmall(sharedId, imageObjectUrl(bytes.picture, bytes.type));
    } catch {
      return null;
    }
  }

  /** Holds a decrypted small picture's address. Two reads may decrypt the same one at the same moment: the one that was first stays, and the other's address goes back to the browser. */
  private keepSmall(sharedId: string, address: string | null): string | null {
    const first = this.smallPictures.get(sharedId);
    if (first !== undefined) {
      if (address !== null) URL.revokeObjectURL(address);
      return first;
    }
    if (address !== null) this.smallPictures.set(sharedId, address);
    return address;
  }

  /**
   * One size of a shared keeper decrypted: the picture's bytes and its
   * type, read off its own first bytes. `row` is the shared keeper as the
   * masterpod handed it out, `copyHex` this pod's copy of the secret of
   * its circle, and `locked` the size as base64. The circle's keys come
   * from the copy, the keeper's keys from the row, and the size is
   * decrypted with the key of that size. Null in a tab that has no chat
   * keys, when one of the three does not decrypt, and when what the size
   * decrypts to is no picture.
   */
  private async bytesOf(row: SharedKeeperRow, copyHex: string, locked: string, size: KeeperSize): Promise<{ picture: Uint8Array; type: string } | null> {
    try {
      const keys = await this.keysOfKeeper(row, copyHex);
      if (keys === null) return null;
      const picture = await this.crypto.openKeeperWithKey(this.crypto.fromBase64(locked), keys[SIZE_NUMBER[size] - 1], row.keeperId, SIZE_NUMBER[size]);
      const type = pictureTypeOf(picture);
      return type === null ? null : { picture, type };
    } catch {
      return null;
    }
  }

  /** The keys of a shared keeper, decrypted with the key of its circle, and held: three for a photo, four for a video. Null when the circle's secret or the keys do not decrypt. */
  private async keysOfKeeper(row: SharedKeeperRow, copyHex: string): Promise<Bytes[] | null> {
    const held = this.keeperKeys.get(row.sharedId);
    if (held !== undefined) return held;
    const pod = this.pod;
    const circle = await this.keysOf(row.circleId, copyHex);
    if (circle === null) return null;
    try {
      const keys = await this.crypto.openKeeperKeys(circle.keys, row.circleId, row.keeperId, this.crypto.fromHex(row.keys));
      const first = pod === this.pod ? this.keeperKeys.get(row.sharedId) : undefined;
      if (pod !== this.pod || first !== undefined) {
        for (const key of keys) key.fill(0);
        return first ?? null;
      }
      this.keeperKeys.set(row.sharedId, keys);
      return keys;
    } catch {
      return null;
    }
  }

  // --- one shared keeper -----------------------------------------------------------

  /**
   * One shared keeper for its own page: its picture of 720 pixels,
   * decrypted, with who shares it and its numbers
   * (/get-shared-keeper). The keeper's owner opens it the same way, with
   * the owner's own copy of the circle's secret. A keeper that was
   * opened before in this session is handed out at once, with the
   * numbers of that moment: the page reads the comments right after,
   * which brings the numbers of now, and says when the keeper is no
   * longer shared with this pod (forget). `gone` when the masterpod
   * answered that no such keeper is shared with this pod; null when the
   * picture did not come, or this wallet could not decrypt it.
   */
  async open(sharedId: string): Promise<OpenedSharedKeeper | 'gone' | null> {
    this.own();
    const held = this.opened.get(sharedId);
    if (held !== undefined) return held;
    const pod = this.pod;
    try {
      const res = await this.api.getSharedKeeper(sharedId, 'medium', PICTURES_TIMEOUT_MS);
      if (pod !== this.pod) return null;
      if (!res.ok) return res.status === 404 ? 'gone' : null;
      const bytes = await this.bytesOf(res.body, res.body.secret, res.body.picture, 'medium');
      const picture = bytes === null ? null : imageObjectUrl(bytes.picture, bytes.type);
      if (picture === null) return null;
      const before = pod === this.pod ? this.opened.get(sharedId) : undefined;
      if (pod !== this.pod || before !== undefined) {
        URL.revokeObjectURL(picture);
        return before ?? null;
      }
      const body = res.body;
      const keeper: OpenedSharedKeeper = { sharedId, circleId: body.circleId, keeperId: body.keeperId, sharedAt: body.sharedAt, owner: body.owner, mine: body.mine, videoMs: body.videoMs, likes: body.likes, comments: body.comments, liked: body.liked, picture };
      this.opened.set(sharedId, keeper);
      return keeper;
    } catch {
      return null;
    }
  }

  /** A shared keeper is no longer shared with this pod: what this wallet holds of it is forgotten, and it is taken off the list. */
  forget(sharedId: string): void {
    const keeper = this.opened.get(sharedId);
    if (keeper !== undefined) URL.revokeObjectURL(keeper.picture);
    this.opened.delete(sharedId);
    const small = this.smallPictures.get(sharedId);
    if (small !== undefined) URL.revokeObjectURL(small);
    this.smallPictures.delete(sharedId);
    for (const key of this.keeperKeys.get(sharedId) ?? []) key.fill(0);
    this.keeperKeys.delete(sharedId);
    if (this.original?.sharedId === sharedId) this.original = null;
    if (this.shared().some((one) => one.sharedId === sharedId)) {
      this.shared.update((now) => now.filter((one) => one.sharedId !== sharedId));
      this.sharedTotal.update((total) => (total === null ? null : Math.max(0, total - 1)));
    }
  }

  /**
   * Download: fetches a shared photo's original, decrypts it, and hands
   * it to the person as a file, the way a keeper of their own is handed
   * over (keepers.service): the phone's own share sheet on an iPhone or
   * an iPad, a plain download everywhere else. False when the original
   * did not come or did not decrypt. The file that was fetched last is
   * held: when the phone would not open its share sheet because the
   * fetch took too long, `sheetRefused` names the keeper, and the next
   * tap on Download hands the held file over inside the tap.
   */
  async download(keeper: OpenedSharedKeeper): Promise<boolean> {
    this.own();
    this.sheetRefused.set(null);
    if (this.original?.sharedId === keeper.sharedId) {
      this.handOver(this.original);
      return true;
    }
    const pod = this.pod;
    try {
      const res = await this.api.getSharedKeeper(keeper.sharedId, 'original', PICTURES_TIMEOUT_MS);
      if (!res.ok || pod !== this.pod) return false;
      const bytes = await this.bytesOf(res.body, res.body.secret, res.body.picture, 'original');
      if (bytes === null || pod !== this.pod) return false;
      // The file is named by the day and time at which the keeper was shared, by this device's clock, as the page writes that day.
      const at = new Date(keeper.sharedAt);
      const two = (n: number): string => String(n).padStart(2, '0');
      const moment = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}-${two(at.getHours())}-${two(at.getMinutes())}-${two(at.getSeconds())}`;
      const name = `keeper-${moment}.${bytes.type === 'image/png' ? 'png' : bytes.type === 'image/webp' ? 'webp' : 'jpg'}`;
      const file = new File([bytes.picture as BlobPart], name, { type: bytes.type });
      this.original = { sharedId: keeper.sharedId, file };
      this.handOver(this.original);
      return true;
    } catch {
      return false;
    }
  }

  /** Hands the held original to the person, and takes note when the phone would not open its share sheet for it. */
  private handOver(held: { sharedId: string; file: File }): void {
    handOver(held.file, () => {
      if (this.original === held) this.sheetRefused.set(held.sharedId);
    });
  }

  /**
   * Starts a play of a shared video: the play's id, under which the
   * player asks this wallet's server for the video, or null when the
   * masterpod did not start the play. The video's key is the fourth of
   * the keeper's keys, which this wallet decrypted with the circle's
   * key; the masterpod is handed it for this one play, as for a video
   * keeper of the pod's own (keeper-videos.service).
   */
  async startPlay(sharedId: string): Promise<string | null> {
    const keeper = this.opened.get(sharedId);
    const keys = this.keeperKeys.get(sharedId);
    if (keeper === undefined || keys === undefined || keys.length !== 4) return null;
    try {
      const res = await this.api.startVideoPlay(keeper.keeperId, this.crypto.toHex(keys[3]), ANSWER_TIMEOUT_MS);
      return res.ok && /^[0-9a-f]{64}$/.test(res.body.playId) ? res.body.playId : null;
    } catch {
      return null;
    }
  }

  // --- the likes and the comments of one shared keeper ------------------------------

  /** This pod likes a shared keeper from now on, or no longer does. */
  like(sharedId: string, liked: boolean): Promise<ApiResponse<{ sharedId: string; liked: boolean; likes: number }>> {
    return this.api.likeSharedKeeper(sharedId, liked, ANSWER_TIMEOUT_MS);
  }

  /**
   * The comments on a shared keeper, the newest first: with null the
   * newest SHARED_COMMENTS_PAGE, and with the running number of a
   * comment the ones older than it. Each text is decrypted with the key
   * of the comments of the keeper's circle, into a copy: an answer stays
   * as it came, since the wallet's Log page keeps it. `gone` when the
   * masterpod answered that no such keeper is shared with this pod; null
   * when it did not answer.
   */
  async comments(sharedId: string, circleId: string, before: number | null, quiet = false): Promise<SharedCommentsRead | 'gone' | null> {
    const pod = this.pod;
    const res = await this.api.listSharedKeeperComments(sharedId, before, SHARED_COMMENTS_PAGE, ANSWER_TIMEOUT_MS, quiet);
    if (pod !== this.pod) return null;
    if (!res.ok) return res.status === 404 ? 'gone' : null;
    const key = this.circleKeys.get(circleId)?.text ?? null;
    const comments: SharedComment[] = [];
    for (const one of res.body.comments) comments.push(await this.shown(one, sharedId, key));
    return { comments, total: res.body.total, likes: res.body.likes, liked: res.body.liked };
  }

  /** A comment as the page draws it, its text decrypted with the comments' key of the circle; a text that does not decrypt is null. */
  private async shown(comment: SharedKeeperComment, sharedId: string, key: Bytes | null): Promise<SharedComment> {
    let text: string | null = null;
    try {
      if (key !== null) text = await this.crypto.openCircleText(key, sharedId, comment.sealed);
    } catch {
      text = null;
    }
    return { commentId: comment.commentId, seq: comment.seq, createdAt: comment.createdAt, from: comment.from, text };
  }

  /** Writes a comment on a shared keeper: the text is encrypted with the comments' key of the keeper's circle. Null when this wallet does not have that key. */
  async comment(sharedId: string, circleId: string, text: string): Promise<ApiResponse<{ commentId: string; seq: number; createdAt: string; comments: number }> | null> {
    const key = this.circleKeys.get(circleId)?.text;
    if (key === undefined) return null;
    return this.api.createSharedKeeperComment(sharedId, await this.crypto.sealCircleText(key, sharedId, text), ANSWER_TIMEOUT_MS);
  }

  /** Deletes a comment on a shared keeper: one that this pod wrote, or any comment on a keeper that this pod shared. */
  deleteComment(commentId: string): Promise<ApiResponse<{ commentId: string; deleted: boolean; comments: number }>> {
    return this.api.deleteSharedKeeperComment(commentId, ANSWER_TIMEOUT_MS);
  }
}
