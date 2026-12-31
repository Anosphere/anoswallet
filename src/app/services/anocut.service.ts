import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { sendAnoCutVideo } from '../anocut-upload';
import { videoFacts } from '../video-file';
import { CryptoService } from './crypto.service';
import { handOver, ownDayAndTime, whole } from './keepers.service';
import { LanguageService } from './language.service';
import { ApiError, ApiResponse, reasonOf } from './log.service';
import { AnoCutCategory, AnoCutClicks, AnoCutEdit, AnoCutFaceEffect, AnoCutLimits, AnoCutMade, AnoCutVideo, MasterpodApiService } from './masterpod-api.service';
import { SessionService } from './session.service';

/**
 * One video of the edit as the editor's page shows it: its place, in
 * whose order the videos are joined; the bytes of its file and how many
 * of them the editing server has; its length in seconds, as the editing
 * server read it or, before that, as the phone's own player did, null
 * when neither has; where it stands; and, while parts are on their way,
 * about how many minutes are left once that can be told.
 *
 * `queued`: its turn has not come, because another video is being sent.
 * `uploading`: parts are on their way. `waiting`: a part did not get
 * through, and the wallet sends it again by itself. `full`: the editing
 * server has no room for the part, and the wallet sends it again by
 * itself. `preparing`: the file is whole, and the editing server
 * converts it. `done`: the video is ready to be edited. `stopped`: a
 * part of the file is at the editing server and this wallet is not
 * sending it, as after the wallet was loaded anew. `notAVideo` and
 * `tooLong`: the editing server refused the file. `failed`: the upload
 * could not go on, or the video could not be converted. `removing`: the
 * video is being taken out.
 */
export interface AnoCutRow {
  place: number;
  bytes: number;
  sent: number;
  seconds: number | null;
  state: 'queued' | 'uploading' | 'waiting' | 'full' | 'preparing' | 'done' | 'stopped' | 'notAVideo' | 'tooLong' | 'failed' | 'removing';
  minutesLeft: number | null;
}

/** What /get-anocut said beside the pod's edit, as the editor's page holds it: whether a sentence can be written, the page's numbers, and the categories of the library, the music's by their two groups. */
export interface AnoCutOpened {
  sentences: boolean;
  limits: AnoCutLimits;
  face: AnoCutCategory[];
  mood: AnoCutCategory[];
  style: AnoCutCategory[];
}

/** Why picked videos were left out, as the page says it under its button: more videos than an edit takes, videos that would make the edit longer than it may be, and a file of more bytes than the masterpod takes. */
export interface AnoCutLeftOut {
  many: boolean;
  long: boolean;
  large: boolean;
}

/** One picked video that this wallet sends: its place, the picked file, its length as the phone's own player read it, how many bytes the editing server has, and where its sending stands. `sent` means that the file is whole there: from then on the masterpod says where the video stands. `begun` is true once its start was sent. */
interface AnoCutPick {
  place: number;
  file: File;
  seconds: number | null;
  sent: number;
  state: 'queued' | 'uploading' | 'waiting' | 'full' | 'sent' | 'failed';
  minutesLeft: number | null;
  begun: boolean;
}

/** How long the wallet waits for the masterpod's answer to a request of the editor's page that is no part of an upload. */
const ANSWER_TIMEOUT_MS = 30_000;

/** While a video is being prepared and while an edit is being made, the editor's page asks this often where the edit stands. */
const ASK_EVERY_MS = 5_000;

/** The finished video is read for a download in ranges of this many bytes: the most that the masterpod hands out in one answer. */
const DOWNLOAD_RANGE_BYTES = 2_097_152;

/** How long the wallet waits for one range of a download. */
const DOWNLOAD_RANGE_TIMEOUT_MS = 120_000;

/** A range that did not come is asked for again this many times in a row, each time under a new play and after this long, before the download is given up. */
const DOWNLOAD_TRIES = 3;
const DOWNLOAD_WAIT_MS = 3_000;

/** The places of an edit's videos: 1 to this number. */
const PLACES = 5;

/** The form of an id of the library: a category's and a face effect's. */
const LIBRARY_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** A small picture of a face effect, as base64, has this many characters at the most. */
const PICTURE_MAX_CHARS = 400_000;

/** What a member has clicked before any click. */
const NO_CLICKS: AnoCutClicks = { pauses: false, noise: false, captions: false, music: [], face: null };

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A whole number from `least` on, or null for anything else. */
function wholeFrom(value: unknown, least: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= least ? value : null;
}

/** A number of seconds, zero or more, or null for anything else. */
function seconds(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/** A name of the library as the page shows it: a text of 1 to 100 characters, or null. */
function name(value: unknown): string | null {
  return typeof value === 'string' && value.length >= 1 && value.length <= 100 ? value : null;
}

/** A category as /get-anocut hands it out, or null for anything of another form. A music category has to name one of the two groups. */
function categoryOf(value: unknown, music: boolean): AnoCutCategory | null {
  const row = value as Partial<AnoCutCategory> | null;
  const en = name(row?.en);
  const th = name(row?.th);
  if (typeof row?.id !== 'string' || !LIBRARY_ID.test(row.id) || en === null || th === null) return null;
  if (!music) return { id: row.id, en, th };
  return row.group === 'mood' || row.group === 'style' ? { id: row.id, en, th, group: row.group } : null;
}

/** The page's numbers as /get-anocut names them, or null when one of them is no whole number from 1 on, or an edit would take more videos than it has places. */
function limitsOf(value: unknown): AnoCutLimits | null {
  const row = value as Partial<AnoCutLimits> | null;
  const videos = wholeFrom(row?.videos, 1);
  const maxSeconds = wholeFrom(row?.maxSeconds, 1);
  const maxFileBytes = wholeFrom(row?.maxFileBytes, 1);
  const partBytes = wholeFrom(row?.partBytes, 1);
  const sentenceChars = wholeFrom(row?.sentenceChars, 1);
  const musicCategories = wholeFrom(row?.musicCategories, 1);
  if (videos === null || videos > PLACES || maxSeconds === null || maxFileBytes === null || partBytes === null || sentenceChars === null || musicCategories === null) return null;
  return { videos, maxSeconds, maxFileBytes, partBytes, sentenceChars, musicCategories };
}

/** What /get-anocut said beside the pod's edit, or null for an answer of another form. A category of another form is left out, and the others stay. */
export function openedOf(value: unknown): AnoCutOpened | null {
  const body = value as { sentences?: unknown; limits?: unknown; categories?: { face?: unknown; music?: unknown } | null } | null;
  const limits = limitsOf(body?.limits);
  if (typeof body?.sentences !== 'boolean' || limits === null || !Array.isArray(body.categories?.face) || !Array.isArray(body.categories.music)) return null;
  const kept = <T>(list: (T | null)[]): T[] => list.filter((one): one is T => one !== null);
  const music = kept(body.categories.music.map((one) => categoryOf(one, true)));
  return {
    sentences: body.sentences,
    limits,
    face: kept(body.categories.face.map((one) => categoryOf(one, false))),
    mood: music.filter((one) => one.group === 'mood'),
    style: music.filter((one) => one.group === 'style'),
  };
}

/** One video of an edit as the masterpod lists it, or null for anything of another form. */
function videoOf(value: unknown): AnoCutVideo | null {
  const row = value as Partial<AnoCutVideo> | null;
  const place = wholeFrom(row?.place, 1);
  const bytes = wholeFrom(row?.bytes, 0);
  const received = wholeFrom(row?.received, 0);
  const states = ['receiving', 'waiting', 'converting', 'done', 'refused', 'failed'] as const;
  const state = states.find((one) => one === row?.state);
  if (place === null || place > PLACES || bytes === null || received === null || received > bytes || state === undefined) return null;
  return { place, bytes, received, state, seconds: seconds(row?.seconds), width: wholeFrom(row?.width, 1), height: wholeFrom(row?.height, 1), reason: typeof row?.reason === 'string' ? row.reason : null };
}

/** The clicks of an edit as the masterpod hands them out, or null for anything of another form. */
function clicksOf(value: unknown): AnoCutClicks | null {
  const row = value as Partial<AnoCutClicks> | null;
  if (typeof row?.pauses !== 'boolean' || typeof row.noise !== 'boolean' || typeof row.captions !== 'boolean' || !Array.isArray(row.music)) return null;
  if (!row.music.every((id) => typeof id === 'string' && LIBRARY_ID.test(id))) return null;
  if (row.face !== null && (typeof row.face !== 'string' || !LIBRARY_ID.test(row.face))) return null;
  return { pauses: row.pauses, noise: row.noise, captions: row.captions, music: [...row.music], face: row.face };
}

/** What the editing program says it made, or null for anything of another form. A count that is no number reads as 0. */
function madeOf(value: unknown): AnoCutMade | null {
  const row = value as { [key: string]: unknown } | null;
  const secondsIn = seconds(row?.['secondsIn']);
  const secondsOut = seconds(row?.['secondsOut']);
  if (row === null || typeof row !== 'object' || secondsIn === null || secondsOut === null || !Array.isArray(row['cuts']) || !Array.isArray(row['leftOut'])) return null;
  const count = (key: string): number => wholeFrom(row[key], 0) ?? 0;
  const paused = row['pauses'] as { count?: unknown; seconds?: unknown } | null | undefined;
  const pauseCount = wholeFrom(paused?.count, 0);
  const pauseSeconds = seconds(paused?.seconds);
  const cuts: { from: number; to: number }[] = [];
  for (const one of row['cuts'] as { from?: unknown; to?: unknown }[]) {
    const from = seconds(one?.from);
    const to = seconds(one?.to);
    if (from === null || to === null || to < from) return null;
    cuts.push({ from, to });
  }
  const tracks = row['music'] as { found?: unknown; missing?: unknown } | null | undefined;
  let music: AnoCutMade['music'] = null;
  if (tracks !== null && tracks !== undefined) {
    if (typeof tracks.found !== 'boolean' || !Array.isArray(tracks.missing) || !tracks.missing.every((id) => typeof id === 'string')) return null;
    music = { found: tracks.found, missing: [...(tracks.missing as string[])] };
  }
  const leftOut: { kind: string; why: string }[] = [];
  for (const one of row['leftOut'] as { kind?: unknown; why?: unknown }[]) {
    if (typeof one?.kind !== 'string' || typeof one.why !== 'string') return null;
    leftOut.push({ kind: one.kind, why: one.why });
  }
  return {
    secondsIn,
    secondsOut,
    pauses: pauseCount === null || pauseSeconds === null ? null : { count: pauseCount, seconds: pauseSeconds },
    cuts,
    noise: row['noise'] === true,
    music,
    face: count('face'),
    stickers: count('stickers'),
    overlays: count('overlays'),
    texts: count('texts'),
    captions: count('captions'),
    looks: count('looks'),
    speeds: count('speeds'),
    changes: count('changes'),
    leftOut,
  };
}

/**
 * The pod's edit as /get-anocut and /get-anocut-edit hand it out, read
 * field by field: an AnoCutEdit, null for a pod that has none, and
 * `undefined` for an answer of another form, which the caller takes as
 * no answer. The videos come out in the order of their places. An edit
 * that is ready has to name its finished video.
 */
export function editOf(value: unknown): AnoCutEdit | null | undefined {
  if (value === null) return null;
  const row = value as { [key: string]: unknown } | undefined;
  const states = ['uploading', 'working', 'ready', 'failed'] as const;
  const state = states.find((one) => one === row?.['state']);
  const editId = row?.['editId'];
  if (row === undefined || typeof row !== 'object' || typeof editId !== 'string' || !/^[0-9a-f]{64}$/.test(editId) || state === undefined || !Array.isArray(row['videos'])) return undefined;
  const videos: AnoCutVideo[] = [];
  for (const one of row['videos']) {
    const video = videoOf(one);
    if (video === null || videos.some((before) => before.place === video.place)) return undefined;
    videos.push(video);
  }
  videos.sort((a, b) => a.place - b.place);
  const steps = ['waiting', 'reading', 'asking', 'making'] as const;
  const said = row['joy'] as { did?: unknown; couldNot?: unknown } | null | undefined;
  const finished = row['video'] as { bytes?: unknown; seconds?: unknown; width?: unknown; height?: unknown } | null | undefined;
  const bytes = wholeFrom(finished?.bytes, 1);
  const length = seconds(finished?.seconds);
  const width = wholeFrom(finished?.width, 1);
  const height = wholeFrom(finished?.height, 1);
  const video = bytes === null || length === null || width === null || height === null ? null : { bytes, seconds: length, width, height };
  if (state === 'ready' && video === null) return undefined;
  const text = (one: unknown): string | null => (typeof one === 'string' && one.trim() !== '' ? one : null);
  return {
    editId,
    state,
    videos,
    clicks: clicksOf(row['clicks']),
    sentence: typeof row['sentence'] === 'string' ? row['sentence'] : '',
    step: state === 'working' ? (steps.find((one) => one === row['step']) ?? null) : null,
    before: state === 'working' ? wholeFrom(row['before'], 0) : null,
    joy: said === null || said === undefined || typeof said !== 'object' ? null : { did: text(said.did), couldNot: text(said.couldNot) },
    made: state === 'ready' ? madeOf(row['made']) : null,
    video: state === 'ready' ? video : null,
    why: state === 'failed' ? (row['why'] === 'gone' ? 'gone' : 'failed') : null,
  };
}

/** A face effect as /list-anocut-face-effects hands it out, or null for anything of another form: the picture has to be base64 and nothing else, because the page makes an address of it. */
function effectOf(value: unknown): AnoCutFaceEffect | null {
  const row = value as Partial<AnoCutFaceEffect> | null;
  const en = name(row?.en);
  const th = name(row?.th);
  if (typeof row?.id !== 'string' || !LIBRARY_ID.test(row.id) || en === null || th === null) return null;
  if (typeof row.picture !== 'string' || row.picture.length > PICTURE_MAX_CHARS || !/^[A-Za-z0-9+/]+={0,2}$/.test(row.picture)) return null;
  return { id: row.id, en, th, picture: row.picture };
}

/** The rows of the editor's page, in the order of the places: this wallet's own picks while their files are on their way, and the videos as the masterpod lists them. A video that is being taken out keeps its row, and with it its place, until the masterpod has answered: a video that is picked meanwhile gets another place. */
function rowsOf(picks: AnoCutPick[], edit: AnoCutEdit | null, removing: ReadonlySet<number>): AnoCutRow[] {
  const rows: AnoCutRow[] = [];
  for (let place = 1; place <= PLACES; place += 1) {
    const pick = picks.find((one) => one.place === place);
    const video = edit?.videos.find((one) => one.place === place);
    const bytes = pick?.file.size ?? video?.bytes ?? 0;
    const length = video?.seconds ?? pick?.seconds ?? null;
    if (removing.has(place)) {
      rows.push({ place, bytes, sent: 0, seconds: length, state: 'removing', minutesLeft: null });
    } else if (pick === undefined && video === undefined) {
      continue;
    } else if (pick !== undefined && pick.state !== 'sent') {
      rows.push({ place, bytes, sent: pick.sent, seconds: length, state: pick.state, minutesLeft: pick.minutesLeft });
    } else if (video === undefined || video.state === 'receiving') {
      // A file of this wallet's that is whole is being prepared, also while the masterpod's list is of before its last part. Any other video of which parts are there is one that nobody sends.
      rows.push({ place, bytes, sent: pick === undefined ? (video?.received ?? 0) : bytes, seconds: length, state: pick === undefined ? 'stopped' : 'preparing', minutesLeft: null });
    } else {
      const state = video.state === 'done' ? 'done' : video.state === 'waiting' || video.state === 'converting' ? 'preparing' : video.state === 'failed' ? 'failed' : video.reason === 'not a video' ? 'notAVideo' : video.reason === 'too long' ? 'tooLong' : 'failed';
      rows.push({ place, bytes, sent: bytes, seconds: length, state, minutesLeft: null });
    }
  }
  return rows;
}

/**
 * anoCut in this wallet: the wallet's video editor. A member picks up to
 * five videos, clicks common edits, may write one sentence to Joy for
 * anything else, and gets one edited video back. The editing is done on
 * a server of its own, which the masterpod asks; this wallet sends the
 * videos, says what was clicked, follows where the edit stands, and
 * plays and downloads the finished video.
 *
 * A pod has one edit at the most, at the masterpod, named by an id that
 * this wallet makes when the first video is picked. This service is what
 * the editor's page (pages/anocut.page) shows, and it lives longer than
 * that page. It holds, in the page's memory alone and for the pod that
 * is logged in: what /get-anocut said; the edit as the masterpod
 * answered it last; the picked files that are still on their way; what
 * the member has clicked and written and not yet sent; and the finished
 * video's file once it was downloaded. Nothing of it is written to the
 * phone. When the session ends, by Lock, by a logout or because another
 * pod unlocks in this tab, everything here is dropped.
 *
 * THE VIDEOS. Before a picked video is taken, the wallet reads its
 * length with a player of the page's own (video-file.ts), so that the
 * page can say at once when the videos together would be too long. A
 * video's file is sent as it is, in parts (anocut-upload.ts), one video
 * at a time in the order of the places, and the editing server converts
 * each file as soon as it is whole. The sending goes on while the wallet
 * is open, whatever page of it is on the screen, and while parts are on
 * their way the wallet asks the phone to keep its screen on, where the
 * browser lets a page ask. A wallet that is loaded anew has forgotten
 * the files: a video of which only a part has arrived stands as stopped
 * then, and the member takes it out and picks it again.
 *
 * WHERE THE EDIT STANDS. While the editor's page is open (open, leave),
 * the wallet asks /get-anocut-edit every ASK_EVERY_MS for as long as a
 * video is being prepared or the edit is being made, and not otherwise:
 * each such request has the masterpod ask the editing server. With the
 * page closed nothing is asked, and a notification tells the member
 * that the video is ready or could not be made.
 *
 * THE FINISHED VIDEO. The browser's own player plays it, and it can
 * sign no request. So the wallet starts a play (startPlay), and the
 * player asks this wallet's server for /anocut-play/<the play's id>,
 * range after range, as for every video (components/video-player). The
 * masterpod keeps one play of an edit for a pod. Download reads the
 * whole video through a play of its own, from the same address, into
 * one file in the page's memory, and hands that file to the person as a
 * keeper's Download hands a photo over (keepers.service's handOver).
 */
@Injectable({ providedIn: 'root' })
export class AnoCutService {
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly session = inject(SessionService);
  private readonly lang = inject(LanguageService);

  /** The pod whose edit this is. Another pod in the same tab starts with nothing. */
  private pod: string | null = null;
  /** Counted up each time everything that is held is let go, so that work which began before ends at its next step. */
  private work = 0;
  /** Counted up at each change that this wallet makes to the edit, so that an answer of the masterpod's that was asked for before the change is dropped. */
  private changes = 0;
  /** Counted up each time the editor's page opens and each time it is left: the asking that an earlier visit began ends at its next step. */
  private visits = 0;

  /** The id of the edit that this wallet works on: the id of the pod's edit at the masterpod, or one that this wallet made at the first pick; null while there is neither. */
  private editId: string | null = null;

  /** What /get-anocut said beside the edit; null until it has answered in this session. */
  readonly opened = signal<AnoCutOpened | null>(null);
  /** Why the page could not be opened, when /get-anocut was refused, was not answered, or answered in another form; null otherwise. */
  readonly openFailed = signal<string | null>(null);
  /** The pod's edit as the masterpod answered it last; null while the pod has none there. */
  readonly edit = signal<AnoCutEdit | null>(null);
  /** The picked videos that this wallet sends, or has sent and not yet seen in the masterpod's list. */
  private readonly picks = signal<AnoCutPick[]>([]);
  /** The places of the videos that are being taken out. */
  private readonly removing = signal<ReadonlySet<number>>(new Set());
  /** The videos of the edit as the page lists them, in the order in which they are joined. */
  readonly videos = computed(() => rowsOf(this.picks(), this.edit(), this.removing()));
  /** The length of a picked video is being read: the page's button for a pick is off. */
  readonly reading = signal(false);
  /** Why videos of the last pick were left out; null when all of them were taken. */
  readonly leftOut = signal<AnoCutLeftOut | null>(null);
  /** What the member has clicked. It is kept here, as the sentence is, so that it outlives a visit to another page. */
  readonly clicks = signal<AnoCutClicks>(NO_CLICKS);
  /** The face effect that the member chose, with its name and its picture, when this wallet showed it; null when none is chosen, and when the edit that the masterpod handed out names one by its id alone. */
  readonly face = signal<AnoCutFaceEffect | null>(null);
  /** What the box for the sentence holds. */
  readonly sentence = signal('');
  /** The start of the edit, or its deletion, is on its way: the page's buttons are off. */
  readonly busy = signal(false);
  /** The page's red line: why the last request of the member's was refused or failed. Null when there is nothing to say. */
  readonly error = signal<string | null>(null);
  /** The download of the finished video that is under way: how many bytes of how many are read; null while there is none. */
  readonly downloading = signal<{ read: number; of: number } | null>(null);
  /** The last download could not be read to its end. */
  readonly downloadFailed = signal(false);
  /** The finished video's file is held and the phone would not open its share sheet for it, because the tap was too old by the time the file was read: the page says that the video is ready and that Download is to be tapped again. */
  readonly sheetRefused = signal(false);

  /** The finished video as the file that is handed over, once a download has read it, with the edit that it belongs to: a second tap on Download finds it here. It is let go when the edit is started anew, deleted or replaced. */
  private finished: { editId: string; file: File } | null = null;
  /** The video whose file is being sent at this moment, with what ends when its sender has left; null while no sender is at work. */
  private sending: { place: number; done: Promise<void> } | null = null;
  /** The screen is asked to stay on while parts are on their way: what the browser handed out for that, until it is given back. */
  private screen: { release(): Promise<void> } | null = null;

  constructor() {
    // The session ended, or another pod unlocked in this tab: everything here is dropped.
    effect(() => {
      const pod = this.session.anopodId();
      untracked(() => {
        if (pod !== this.pod) this.drop(pod);
      });
    });
    // A browser takes the screen's hold back when the page leaves the front: it is asked for again when the page is back and parts are still on their way.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.uploading()) void this.keepScreenOn();
    });
  }

  /** Everything that is held for the pod of before is let go, and `pod` is the pod of whatever comes next. */
  private drop(pod: string | null): void {
    this.work += 1;
    this.changes += 1;
    this.visits += 1;
    this.pod = pod;
    this.opened.set(null);
    this.openFailed.set(null);
    this.empty();
    this.busy.set(false);
    this.reading.set(false);
    this.downloading.set(null);
  }

  /** The editor is emptied: no edit, no video, nothing clicked and nothing written. */
  private empty(): void {
    this.editId = null;
    this.edit.set(null);
    this.picks.set([]);
    this.removing.set(new Set());
    this.leftOut.set(null);
    this.clicks.set(NO_CLICKS);
    this.face.set(null);
    this.sentence.set('');
    this.error.set(null);
    this.forgetFinished();
    this.letScreenGo();
  }

  /** The finished video's file is let go, with what the page says about a download. */
  private forgetFinished(): void {
    this.finished = null;
    this.sheetRefused.set(false);
    this.downloadFailed.set(false);
  }

  /** A call that comes before the effect above has run for a new pod drops what is held of the pod before, here. */
  private own(): void {
    const me = this.session.anopodId();
    if (me !== this.pod) this.drop(me);
  }

  /** True while the work that began under `work` is still this service's own and the pod that began it is the one that is logged in. */
  private mine(work: number, pod: string | null): boolean {
    return work === this.work && pod !== null && this.session.anopodId() === pod;
  }

  /** True while a file of this wallet's is on its way, or waits to be sent. */
  private uploading(): boolean {
    return this.picks().some((pick) => pick.state !== 'sent' && pick.state !== 'failed');
  }

  /** True while videos can be sent into the edit and taken out of it: the pod has no edit yet, or its edit was not started. The page offers neither for an edit that is being made, is ready or failed. */
  private takesVideos(): boolean {
    const edit = this.edit();
    return edit === null || edit.state === 'uploading';
  }

  // --- the page opens and is left ---------------------------------------------------

  /**
   * The editor's page opens: /get-anocut is read, and from then on the
   * wallet asks where the edit stands for as long as the page is open
   * and there is something to wait for. A read that fails says why, and
   * Retry on the page calls this again; when the page was open before in
   * this session, what is held stays on the screen instead.
   */
  async open(): Promise<void> {
    this.own();
    const visit = ++this.visits;
    const work = this.work;
    const pod = this.pod;
    const changes = this.changes;
    this.openFailed.set(null);
    void this.follow(visit, work, pod);
    const res = await this.api.getAnoCut(ANSWER_TIMEOUT_MS);
    if (visit !== this.visits || !this.mine(work, pod)) return;
    const opened = res.ok ? openedOf(res.body) : null;
    const edit = res.ok ? editOf((res.body as { edit?: unknown } | null)?.edit) : undefined;
    if (opened === null || edit === undefined) {
      if (this.opened() === null) this.openFailed.set(res.ok ? this.lang.words().anocut.openFailed : this.refusalWords('/get-anocut', res));
      return;
    }
    this.opened.set(opened);
    if (changes === this.changes) this.take(edit);
  }

  /** The editor's page was left: nothing more is asked. The sending of the picked videos goes on. */
  leave(): void {
    this.visits += 1;
  }

  /** Asks every ASK_EVERY_MS where the edit stands, for as long as the page of the visit `visit` is open, and only while a video is being prepared or the edit is being made. An answer that does not come is asked for again. */
  private async follow(visit: number, work: number, pod: string | null): Promise<void> {
    for (;;) {
      await sleep(ASK_EVERY_MS);
      if (visit !== this.visits || !this.mine(work, pod)) return;
      if (!this.waits()) continue;
      await this.read();
    }
  }

  /** True while there is something to wait for: an edit that is being made, or a video that is whole at the editing server and not yet prepared. */
  private waits(): boolean {
    return this.edit()?.state === 'working' || this.videos().some((row) => row.state === 'preparing');
  }

  /** Reads where the edit stands, and takes the answer unless this wallet changed the edit while it was on its way. */
  private async read(): Promise<void> {
    const work = this.work;
    const pod = this.pod;
    const changes = this.changes;
    const res = await this.api.getAnoCutEdit(ANSWER_TIMEOUT_MS, true);
    if (!this.mine(work, pod) || changes !== this.changes || !res.ok) return;
    const edit = editOf((res.body as { edit?: unknown } | null)?.edit);
    if (edit !== undefined) this.take(edit);
  }

  /**
   * Takes the pod's edit as the masterpod answered it. While a file of
   * this wallet's is on its way, an answer that names no edit, or another
   * edit than the one that the files go into, is passed over: the
   * masterpod makes the edit at the first start of a video, and the
   * sender's own requests say when the edit is no longer the pod's. An
   * edit that this wallet did not hold takes the place of what it held,
   * with the clicks and the sentence that it was last started with.
   */
  private take(edit: AnoCutEdit | null): void {
    if (edit === null || edit.editId !== this.editId) {
      if (this.uploading()) return;
      this.empty();
      if (edit === null) return;
      this.editId = edit.editId;
      this.clicks.set(edit.clicks ?? NO_CLICKS);
      this.sentence.set(edit.sentence);
    }
    if (edit.state !== 'ready') this.forgetFinished();
    this.edit.set(edit);
    // A file of this wallet's that the masterpod lists as whole is the masterpod's to tell of from now on.
    const listed = new Set(edit.videos.filter((video) => video.state !== 'receiving').map((video) => video.place));
    if (this.picks().some((pick) => pick.state === 'sent' && listed.has(pick.place))) this.picks.update((list) => list.filter((pick) => !(pick.state === 'sent' && listed.has(pick.place))));
  }

  // --- the videos -----------------------------------------------------------------

  /**
   * Takes picked videos into the edit, in the picker's order. A file of
   * more bytes than the masterpod takes is left out. The read of
   * video-file.ts then says how long a video is: one that would make the
   * videos together a second or more longer than they may be is left
   * out, and so is every video beyond the number that an edit takes. A
   * length that the browser cannot read does not stop a video: the
   * editing server says what the file is. Each video that is taken gets
   * the first free place after the edit's last video, and when there is
   * none, the first free place. The page says why videos were left out.
   */
  async pick(files: File[]): Promise<void> {
    this.own();
    const opened = this.opened();
    if (opened === null || this.reading() || files.length === 0 || !this.takesVideos()) return;
    const work = this.work;
    const pod = this.pod;
    const out: AnoCutLeftOut = { many: false, long: false, large: false };
    this.leftOut.set(null);
    this.error.set(null);
    this.reading.set(true);
    try {
      for (const file of files) {
        if (this.videos().length >= opened.limits.videos) {
          out.many = true;
          break;
        }
        if (file.size > opened.limits.maxFileBytes) {
          out.large = true;
          continue;
        }
        const facts = await videoFacts(file);
        if (!this.mine(work, pod)) return;
        const rows = this.videos();
        if (rows.length >= opened.limits.videos) {
          out.many = true;
          break;
        }
        const together = rows.reduce((sum, row) => sum + (row.seconds ?? 0), 0);
        if (facts !== null && together + facts.seconds >= opened.limits.maxSeconds + 1) {
          out.long = true;
          continue;
        }
        const place = this.freePlace(rows);
        if (place === null) {
          out.many = true;
          break;
        }
        if (this.editId === null) this.editId = this.crypto.randomHex(32);
        this.changes += 1;
        this.picks.update((list) => [...list, { place, file, seconds: facts === null ? null : facts.seconds, sent: 0, state: 'queued', minutesLeft: null, begun: false }]);
        this.send();
      }
    } finally {
      if (this.mine(work, pod)) {
        this.reading.set(false);
        this.leftOut.set(out.many || out.long || out.large ? out : null);
      }
    }
  }

  /** The place of the next picked video: the first free place after the last video, and when there is none, the first free place; null when every place is taken. */
  private freePlace(rows: AnoCutRow[]): number | null {
    const taken = new Set(rows.map((row) => row.place));
    const last = Math.max(0, ...taken);
    for (let place = last + 1; place <= PLACES; place += 1) if (!taken.has(place)) return place;
    for (let place = 1; place <= PLACES; place += 1) if (!taken.has(place)) return place;
    return null;
  }

  /** Has the queued videos sent, one after the other in the order of their places. A call while a sender is at work starts none: the sender finds the video that was queued meanwhile. */
  private send(): void {
    if (this.sending !== null) return;
    const work = this.work;
    const pod = this.pod;
    const next = this.picks().filter((pick) => pick.state === 'queued').sort((a, b) => a.place - b.place)[0];
    const editId = this.editId;
    if (next === undefined || editId === null) return;
    void this.keepScreenOn();
    const done = this.sendOne(work, pod, editId, next).catch(() => this.setPick(work, next, { state: 'failed' }));
    const held = { place: next.place, done };
    this.sending = held;
    void done.finally(() => {
      if (this.sending === held) this.sending = null;
      if (!this.mine(work, pod)) return;
      if (!this.uploading()) this.letScreenGo();
      this.send();
    });
  }

  /** Sends one picked video's file (sendAnoCutVideo, anocut-upload.ts), and takes note of how that ended. */
  private async sendOne(work: number, pod: string | null, editId: string, pick: AnoCutPick): Promise<void> {
    this.setPick(work, pick, { state: 'uploading', begun: true });
    const sent = await sendAnoCutVideo(this.api, this.crypto, editId, pick.place, pick.file, {
      mine: () => this.mine(work, pod) && this.holds(pick),
      stands: (state, bytes, minutesLeft) => this.setPick(work, pick, bytes === null ? { state, minutesLeft } : { state, sent: bytes, minutesLeft }),
    });
    if (sent.end === 'left' || !this.mine(work, pod)) return;
    if (sent.end === 'uploaded') return this.setPick(work, pick, { state: 'sent', sent: pick.file.size, minutesLeft: null });
    this.setPick(work, pick, { state: 'failed', minutesLeft: null });
    const words = this.lang.words().anocut;
    if (sent.end === 'tooLarge') this.leftOut.set({ many: false, long: false, large: true });
    else if (sent.end === 'off') this.error.set(words.off);
    else if (sent.end === 'underWay' || sent.end === 'gone') {
      // The edit is being made, or it is no longer the pod's: the files that wait are not sent into it, and the masterpod says what is there.
      this.picks.set([]);
      this.changes += 1;
      await this.read();
      if (this.mine(work, pod)) this.error.set(sent.end === 'underWay' ? words.underWay : words.editGone);
    }
  }

  /** True while the picked video is still among the ones that this wallet sends: false once it was taken out. */
  private holds(pick: AnoCutPick): boolean {
    return this.picks().some((one) => one.place === pick.place && one.file === pick.file);
  }

  /** Changes one picked video, unless it was taken out or everything was let go meanwhile. */
  private setPick(work: number, pick: AnoCutPick, change: Partial<Pick<AnoCutPick, 'state' | 'sent' | 'minutesLeft' | 'begun'>>): void {
    if (work !== this.work) return;
    this.picks.update((list) => list.map((one) => (one.place === pick.place && one.file === pick.file ? { ...one, ...change } : one)));
  }

  /**
   * Takes one video out of the edit. A file of this wallet's that is on
   * its way is no longer sent, and the part that travels at that moment
   * is waited for, so that it cannot arrive after the video was taken
   * out. Then the masterpod is told, unless nothing of the video was
   * ever sent. Until that is answered the video's row says that it is
   * being taken out.
   */
  async takeOut(place: number): Promise<void> {
    this.own();
    const editId = this.editId;
    if (editId === null || !this.takesVideos() || this.removing().has(place) || !this.videos().some((row) => row.place === place)) return;
    const work = this.work;
    const pod = this.pod;
    const pick = this.picks().find((one) => one.place === place);
    const listed = this.edit()?.videos.some((video) => video.place === place) === true;
    this.error.set(null);
    this.leftOut.set(null);
    this.changes += 1;
    this.removing.update((places) => new Set(places).add(place));
    this.picks.update((list) => list.filter((one) => one.place !== place));
    const still = (): void => {
      if (work === this.work) this.removing.update((places) => new Set([...places].filter((one) => one !== place)));
    };
    try {
      const sender = this.sending;
      if (sender !== null && sender.place === place) await sender.done;
      if (!this.mine(work, pod)) return;
      if (pick !== undefined && !pick.begun && !listed) return;
      const res = await this.api.removeAnoCutVideo(editId, place, ANSWER_TIMEOUT_MS);
      if (!this.mine(work, pod)) return;
      const gone = res.status === 404 && (res.body as Partial<ApiError> | null)?.error === 'edit not found';
      if (res.ok || gone) {
        this.changes += 1;
        this.edit.update((edit) => (edit === null ? edit : { ...edit, videos: edit.videos.filter((video) => video.place !== place) }));
      } else {
        this.error.set(this.refusalWords('/remove-anocut-video', res));
      }
      if (!res.ok) void this.read();
    } finally {
      still();
    }
  }

  // --- the clicks -----------------------------------------------------------------

  /** A tap on one of the three tick boxes: cut the pauses, remove background noise, captions of what is said. */
  setClick(click: 'pauses' | 'noise' | 'captions', on: boolean): void {
    this.clicks.update((clicks) => ({ ...clicks, [click]: on }));
  }

  /** A tap on a music category: it is put among the chosen ones, as long as fewer are chosen than a member may tap, and a tap on a chosen one takes it off again. */
  toggleMusic(id: string): void {
    const most = this.opened()?.limits.musicCategories ?? 0;
    this.clicks.update((clicks) => {
      if (clicks.music.includes(id)) return { ...clicks, music: clicks.music.filter((one) => one !== id) };
      return clicks.music.length >= most ? clicks : { ...clicks, music: [...clicks.music, id] };
    });
  }

  /** A tap on a face effect: it is the chosen one, and a tap on the chosen one takes it away again. */
  toggleFace(effect: AnoCutFaceEffect): void {
    const chosen = this.clicks().face === effect.id;
    this.clicks.update((clicks) => ({ ...clicks, face: chosen ? null : effect.id }));
    this.face.set(chosen ? null : effect);
  }

  /** Takes the chosen face effect away. */
  dropFace(): void {
    this.clicks.update((clicks) => ({ ...clicks, face: null }));
    this.face.set(null);
  }

  /** Twelve face effects of a category that the page has not shown, with how many the category holds, or null when they did not come. `shown` is the ids that the page has shown. */
  async faceEffects(category: string, shown: string[]): Promise<{ effects: AnoCutFaceEffect[]; total: number } | null> {
    this.own();
    const work = this.work;
    const pod = this.pod;
    const res = await this.api.listAnoCutFaceEffects(category, shown.slice(-240), ANSWER_TIMEOUT_MS);
    if (!this.mine(work, pod) || !res.ok || !Array.isArray(res.body?.effects)) return null;
    const effects = res.body.effects.map(effectOf).filter((one): one is AnoCutFaceEffect => one !== null);
    return { effects, total: wholeFrom(res.body.total, 0) ?? effects.length };
  }

  // --- the edit -------------------------------------------------------------------

  /**
   * The page's one button: starts the edit with what is clicked and with
   * the sentence, which goes only while the masterpod can have one read.
   * An edit that is ready, or that failed, is started anew in the same
   * way, from the same videos. A refusal stands in the page's red line.
   */
  async start(): Promise<void> {
    this.own();
    const editId = this.editId;
    const opened = this.opened();
    if (editId === null || opened === null || this.busy() || this.edit()?.state === 'working') return;
    const work = this.work;
    const pod = this.pod;
    const clicks = this.clicks();
    const sentence = opened.sentences ? whole(this.sentence()).trim() : '';
    this.busy.set(true);
    this.error.set(null);
    this.leftOut.set(null);
    try {
      const res = await this.api.startAnoCutEdit(editId, { pauses: clicks.pauses, noise: clicks.noise, captions: clicks.captions, music: [...clicks.music], face: clicks.face }, sentence, ANSWER_TIMEOUT_MS);
      if (!this.mine(work, pod)) return;
      if (!res.ok) {
        this.error.set(this.refusalWords('/start-anocut-edit', res));
        const reason = (res.body as Partial<ApiError> | null)?.error;
        if (reason === 'edit under way' || reason === 'edit not found' || reason === 'videos not ready' || reason === 'video refused') await this.read();
        return;
      }
      this.changes += 1;
      this.forgetFinished();
      this.edit.update((edit) => (edit === null ? edit : { ...edit, state: 'working', clicks, sentence, step: null, before: null, joy: null, made: null, video: null, why: null }));
      if (this.edit() === null) await this.read();
    } finally {
      if (this.mine(work, pod)) this.busy.set(false);
    }
  }

  /** Start over: the pod's edit is deleted at the masterpod, with its videos and its finished video, and the editor is empty again. True when it is. */
  async startOver(): Promise<boolean> {
    this.own();
    const editId = this.editId;
    if (this.busy()) return false;
    if (editId === null) {
      this.empty();
      return true;
    }
    const work = this.work;
    const pod = this.pod;
    this.busy.set(true);
    this.error.set(null);
    this.changes += 1;
    // The files that are on their way are no longer sent, and the part that travels at this moment is waited for.
    this.picks.set([]);
    try {
      await this.sending?.done;
      if (!this.mine(work, pod)) return false;
      const res = await this.api.deleteAnoCutEdit(editId, ANSWER_TIMEOUT_MS);
      if (!this.mine(work, pod)) return false;
      if (!res.ok && !(res.status === 404 && (res.body as Partial<ApiError> | null)?.error === 'edit not found')) {
        this.error.set(this.refusalWords('/delete-anocut-edit', res));
        void this.read();
        return false;
      }
      this.changes += 1;
      this.empty();
      return true;
    } finally {
      if (this.mine(work, pod)) this.busy.set(false);
    }
  }

  /** The sentence for a refusal of the masterpod: its own words for anoCut in the member's words, the total limit, the limit for Joy and the AI models, with the time at which it resets, and anything else as the wallet shows every refusal. */
  private refusalWords(path: string, res: ApiResponse<unknown>): string {
    const words = this.lang.words();
    const reason = (res.body as Partial<ApiError> | null)?.error;
    if (res.status === 503 && reason === 'anocut is off') return words.anocut.off;
    if (res.status === 503 && reason === 'anocut unavailable') return words.anocut.unavailable;
    if (res.status === 503 && reason === 'sentences are off') return words.anocut.sentencesOff;
    if (res.status === 409 && reason === 'edit under way') return words.anocut.underWay;
    if (res.status === 409 && reason === 'no video') return words.anocut.noVideo;
    if (res.status === 409 && reason === 'videos not ready') return words.anocut.videosNotReady;
    if (res.status === 409 && reason === 'video refused') return words.anocut.videoRefused;
    if (res.status === 409 && reason === 'videos too long') return words.anocut.tooLong(Math.floor((this.opened()?.limits.maxSeconds ?? 0) / 60));
    if (res.status === 404 && reason === 'edit not found') return words.anocut.editGone;
    if (res.status === 429 && reason === 'total limit reached') return words.joy.totalLimit(this.dayEnd((res.body as { nextAt?: unknown } | null)?.nextAt));
    return `${path}: ${reasonOf(res)}`;
  }

  /** When the masterpod's day ends, as a time of the member's own clock: the refusal of the total limit names that moment (`nextAt`), and when it names none, the day ends at the next midnight of UTC. */
  private dayEnd(nextAt: unknown): string {
    const now = new Date();
    const named = typeof nextAt === 'string' ? new Date(nextAt) : new Date(Number.NaN);
    const end = Number.isNaN(named.getTime()) ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)) : named;
    return end.toLocaleTimeString(this.lang.tag(), { hour: 'numeric', minute: '2-digit' });
  }

  // --- the finished video ---------------------------------------------------------

  /** Starts a play of the finished video: the play's id, under which the player asks this wallet's server for the video, or null when the masterpod did not start one. What the page hands to video-player. */
  readonly startPlay = async (): Promise<string | null> => {
    const editId = this.editId;
    if (editId === null || this.edit()?.state !== 'ready') return null;
    const res = await this.api.startAnoCutPlay(editId, ANSWER_TIMEOUT_MS);
    return res.ok && typeof res.body?.playId === 'string' && /^[0-9a-f]{64}$/.test(res.body.playId) ? res.body.playId : null;
  };

  /** Tells the masterpod that a play of the finished video is over. What the page hands to video-player. */
  readonly endPlay = (playId: string): Promise<unknown> => this.api.endAnoCutPlay(playId, ANSWER_TIMEOUT_MS);

  /**
   * Download: reads the finished video whole, through a play of its own,
   * and hands it to the person as a file named anocut- and the day and
   * time, the way a keeper's Download hands a photo over
   * (keepers.service's handOver): on an iPhone or an iPad through the
   * phone's own share sheet, and everywhere else as a plain download.
   *
   * The video is read range after range from /anocut-play/<the play's
   * id>, each range of DOWNLOAD_RANGE_BYTES at the most, and the page
   * shows how far the read is. A range that did not come is asked for
   * again under a new play, DOWNLOAD_TRIES times in a row at the most.
   * The file is held from then on. A share sheet opens only for a tap
   * that is a few seconds old, and a video takes longer than that to
   * read: when the phone would not open the sheet, `sheetRefused` is
   * true, the page says that the video is ready, and the next tap on
   * Download hands the held file over inside the tap.
   */
  async download(): Promise<void> {
    this.own();
    const edit = this.edit();
    if (edit === null || edit.state !== 'ready' || edit.video === null || this.downloading() !== null) return;
    this.sheetRefused.set(false);
    this.downloadFailed.set(false);
    // The held file is handed over only while it is the video that the edit names: one that was made anew meanwhile has another number of bytes.
    if (this.finished !== null && this.finished.editId === edit.editId && this.finished.file.size === edit.video.bytes) return this.handOver(this.finished);
    this.finished = null;
    const work = this.work;
    const pod = this.pod;
    const changes = this.changes;
    const total = edit.video.bytes;
    const parts: Blob[] = [];
    let at = 0;
    let tries = 0;
    let playId: string | null = null;
    this.downloading.set({ read: 0, of: total });
    try {
      while (at < total) {
        if (playId === null) {
          const res = await this.api.startAnoCutPlay(edit.editId, ANSWER_TIMEOUT_MS);
          if (res.ok && typeof res.body?.playId === 'string' && /^[0-9a-f]{64}$/.test(res.body.playId) && res.body.bytes === total) playId = res.body.playId;
        }
        const part = playId === null ? null : await readRange(playId, at, Math.min(total, at + DOWNLOAD_RANGE_BYTES) - 1, total);
        // The edit was started anew or deleted while the video was read: what was read is of a video that is no longer the edit's.
        if (!this.mine(work, pod) || changes !== this.changes) return;
        if (part !== null) {
          parts.push(part);
          at += part.size;
          tries = 0;
          this.downloading.set({ read: at, of: total });
          continue;
        }
        // The range did not come. The play may be over: the next try gets a new one.
        if (playId !== null) void this.endPlay(playId).catch(() => {});
        playId = null;
        tries += 1;
        if (tries > DOWNLOAD_TRIES) {
          this.downloadFailed.set(true);
          return;
        }
        await sleep(DOWNLOAD_WAIT_MS);
        if (!this.mine(work, pod) || changes !== this.changes) return;
      }
      const held = { editId: edit.editId, file: new File(parts, `anocut-${ownDayAndTime(new Date()).replace(/[T:]/g, '-')}.mp4`, { type: 'video/mp4' }) };
      this.finished = held;
      this.handOver(held);
    } finally {
      if (playId !== null) void this.endPlay(playId).catch(() => {});
      if (work === this.work) this.downloading.set(null);
    }
  }

  /** Hands the held file to the person, and takes note when the phone would not open its share sheet for it. The note is taken only while that file is still the one that is held. */
  private handOver(held: { editId: string; file: File }): void {
    handOver(held.file, () => {
      if (this.finished === held) this.sheetRefused.set(true);
    });
  }

  // --- the screen -----------------------------------------------------------------

  /** Asks the phone to keep its screen on, where the browser lets a page ask. A browser that refuses is let be. */
  private async keepScreenOn(): Promise<void> {
    if (this.screen !== null || !('wakeLock' in navigator)) return;
    try {
      const held = await navigator.wakeLock.request('screen');
      if (this.screen !== null || !this.uploading()) {
        void held.release().catch(() => {});
        return;
      }
      this.screen = held;
      held.addEventListener('release', () => {
        if (this.screen === held) this.screen = null;
      });
    } catch {
      // No hold: the phone's own setting says when the screen goes dark.
    }
  }

  /** Gives the screen's hold back. */
  private letScreenGo(): void {
    const held = this.screen;
    this.screen = null;
    if (held !== null) void held.release().catch(() => {});
  }
}

/**
 * One range of the finished video, from the address of a play at this
 * wallet's server: the bytes from `first` on, up to `last` at the most.
 * Null when the range did not come as asked: another status than 206, a
 * Content-Range that names another first byte or another length of the
 * video, or a body of another number of bytes than the range names.
 */
async function readRange(playId: string, first: number, last: number, total: number): Promise<Blob | null> {
  try {
    const res = await fetch(`/anocut-play/${playId}`, { headers: { Range: `bytes=${first}-${last}` }, cache: 'no-store', signal: AbortSignal.timeout(DOWNLOAD_RANGE_TIMEOUT_MS) });
    if (res.status !== 206) return null;
    const named = /^bytes ([0-9]{1,15})-([0-9]{1,15})\/([0-9]{1,15})$/.exec(res.headers.get('Content-Range') ?? '');
    const bytes = await res.blob();
    if (named === null || Number(named[1]) !== first || Number(named[3]) !== total) return null;
    const end = Number(named[2]);
    return end >= first && end <= last && bytes.size === end - first + 1 ? bytes : null;
  } catch {
    return null;
  }
}
