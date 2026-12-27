import { typeName, type FrameRoom, type ToolLine } from './anotool-frame';
import type { Words } from './i18n/en';
import type { ApiResponse } from './services/log.service';
import type { AnoCloudToolNews, AnoStoreData, AnoStoreRequest } from './services/masterpod-api.service';

/**
 * The page of an added tool inside the wallet, as far as it is the
 * wallet's page's own matter: the iframe that shows a tool that a member
 * added from the anoStore, and everything that such a tool's page needs
 * the wallet for (StoreFrame). It is to an added tool what
 * anotool-frame.ts is to a tool that Joy made, and far smaller, because
 * the wallet builds nothing of an added tool's page. This file holds no
 * Angular: the page of one tool (pages/anotool.page.ts) hands it a place
 * to put the iframe, where the tool's files are, where the tool's data
 * store stands, and what needs the wallet's services (StoreOwner).
 *
 * A tool of the anoStore is one folder of files that an approved maker
 * made: its pages, its scripts, its pictures and whatever else it loads.
 * The wallet wrote none of it and reads none of it. So an added tool is
 * shown as a stranger:
 *
 * - The tool's page stands in <iframe sandbox="allow-scripts
 *   allow-same-origin allow-popups allow-popups-to-escape-sandbox
 *   allow-downloads allow-modals allow-forms allow-pointer-lock
 *   allow-orientation-lock" allowfullscreen
 *   src="<the tool's origin>/index.html">: the tool's own page is its
 *   `src`. The tool's origin is the tool's own host name under the
 *   anoStore's domain name, its folder's name in front
 *   (AnoStoreService.origin), and never a name of the wallet. With
 *   allow-same-origin the page in the iframe has that origin, and the
 *   browser's same-origin policy keeps it away from the wallet's page,
 *   its memory, its keys and what the browser keeps for the wallet's
 *   origin, as it keeps any website away from any other. The `sandbox`
 *   attribute never has allow-top-navigation, so a tool cannot send the
 *   wallet's tab to another page. The iframe has no `allow` attribute,
 *   so a tool gets no camera, no microphone, no location and no passkey.
 * - The wallet's server program serves the tool's files under that host
 *   name, in its edition "anostore" (createStoreApp in server/app.js),
 *   each with a policy whose one rule is sandbox, with the same values.
 *   No file of a tool is served under a name of the wallet, so no
 *   mistake in the attribute or in that policy can give a tool the
 *   wallet's origin. Unlike a tool that Joy made, a tool of the anoStore
 *   loads any file of its folder, runs any script and may connect to the
 *   internet. With an origin of its own it can also keep things in the
 *   browser on the phone, which are no part of its data store.
 * - Nothing passes between the iframe and the wallet's page but
 *   messages (postMessage). No message carries a key, in either
 *   direction, and none carries the added tool's id: the id of the tool
 *   that the wallet's page read itself goes into every request.
 *
 * A tool reaches one thing through the wallet: its data store, which is
 * everything that the added tool has saved, as records, each a name and
 * a value of any JSON. Inside the tool's page the anoStore's own script,
 * anostore.js (public/anostore.js), offers the functions for it and
 * sends this file one message for each call; its head lists the
 * functions. A file of its own folder the tool's page loads by itself,
 * by the file's path or with the function file() of anostore.js, which
 * fetches the file in the tool's page. A tool of the anoStore can be
 * updated, so the browser keeps a tool's files and asks at each opening
 * whether a file has changed (server/app.js).
 *
 * The messages. From the iframe: { anoStore: <what>, id, ... }, one
 * call, to which one answer with the same id goes back; and { anoStore:
 * 'hello' }, a page of the tool has begun. To the iframe:
 * { anoStoreAnswer: true, id, ... }, the answer to the call `id`, which
 * for a call that failed is { anoStoreAnswer: true, id, error, code,
 * names }; and { anoStoreChange: true, names }, the names of records
 * that somebody else in the tool has written or deleted.
 *
 * A tool's script can post any message, so this file takes each one as
 * a stranger's (heard):
 *
 * - It hears a message only from the `contentWindow` of the iframe that
 *   it made, and only when the message's origin is the tool's own. It
 *   posts only to that window, with the tool's origin as the target. So
 *   a page of another origin that stands in the iframe, another tool's
 *   among them, is not heard and is told nothing.
 * - A message is an object whose `anoStore` is a text, and a call's `id`
 *   is a whole number. Anything else is dropped.
 * - A call is one of eight (`what`). `me` and `people` are answered
 *   here, from what the wallet's page read: this member's username, and
 *   the usernames of everybody in the tool. `get`, `list`, `find`,
 *   `count`, `load` and `write` each become one signed request to the
 *   masterpod (/anostore-data). The request is built from the named
 *   parts that the call takes, as JSON, and from nothing else of the
 *   message. A part that JSON cannot say, and any other `what`, is
 *   answered with the code `wrong`.
 * - The calls are counted (counted), as the requests of a tool that Joy
 *   made are: 300 in one minute of the clock are sent on. One beyond
 *   that waits until the next minute begins, and the wallet says so
 *   under its pill while calls wait. At most 300 wait; one beyond those
 *   is answered at once with the code `too-many`.
 * - Nothing of a message is ever written into the wallet's page.
 *
 * An answer of the masterpod goes back with the parts that anostore.js
 * reads: `records` and `next`, `names`, `count` or `changes`. A refusal
 * goes back as { error, code, names }. `code` is the masterpod's own for
 * what the data store itself refused: `wrong`, `too-large`, `full`,
 * `changed`, with the names of the records, and `gone`. For everything
 * else it is `no-answer`: a request that got no answer, a wallet that is
 * logged out, a tool that this member is no longer in.
 *
 * A closed data store. While a tool is in use, and for an hour after,
 * its records are rows at the masterpod. Then the masterpod encrypts
 * them as one blob and deletes the rows, and the data store is closed
 * (services/anostore.service.ts). When the tool opens with a closed data
 * store, the key of its newest blob is worked out and handed to the
 * masterpod before the iframe is made (open). A tool that stood on the
 * screen for more than an hour with no call finds its data store closed
 * at its next call: the masterpod's refusal names the blob, the key is
 * handed over, and the call is sent again, once.
 *
 * What somebody else wrote. In an anoCloudTool, a tool that its owner
 * uses together with the members whom they invite, everybody reads and
 * writes one data store. The wallet's request of every few seconds
 * brings the number of the data store's last change (told). When it has
 * grown, this file asks for the names of the records that somebody else
 * has written or deleted since, and posts them into the iframe, where
 * anostore.js runs the tool's own function with them. It counts from the
 * moment at which a page of the tool said `hello`: what was written
 * before, that page reads itself. When the owner has had an earlier
 * save restored, the page of the tool opens the tool anew. In a tool
 * that one member has alone nothing of this happens.
 *
 * A full data store. A write that would take the data store over what
 * it can hold is refused with the code `full`. The tool's function is
 * rejected, so that the tool can say it in its own way, and the wallet
 * says a sentence of its own under its pill.
 *
 * The iframe fills the screen (components/anotool-screen.component.ts),
 * and the wallet's pill stands over its top right corner, which a maker
 * leaves free. The tool's page is told nothing of the screen around it.
 */

/** The values of the iframe's `sandbox` attribute. They are the words of the sandbox rule in the policy of each of the tool's files (ANOSTORE_SANDBOX in server/app.js): a page gets only what both allow. allow-same-origin lets the tool's page keep the origin of its own URL, which is never the wallet's. */
const SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals allow-forms allow-pointer-lock allow-orientation-lock';

/** How many calls of one open tool are sent on in one minute of the clock, and how many more wait for the next minute at the most: the numbers of a tool that Joy made (anotool-frame.ts). */
const REQUESTS_PER_MINUTE = 300;

/** How many names one message of changed records carries at the most. anostore.js runs the tool's function once for each message. */
const NAMES_AT_ONCE = 1_000;

/** How many characters one request of a tool's page has at the most, as JSON. The masterpod takes ten megabytes of records in one request, and anostore.js sends no more: this bound stands far above that, and keeps a message that no honest call makes from being signed. */
const REQUEST_MAX_CHARS = 80_000_000;

/** The parts of a call that go into its request, by what the call asks: the named parts that the masterpod takes for it, and nothing else of the message. */
const TAKEN = new Map<string, readonly string[]>([
  ['get', ['names']],
  ['list', ['prefix']],
  ['find', ['query']],
  ['count', ['query']],
  ['load', ['after']],
  ['write', ['set', 'remove', 'expect']],
]);

/** The codes with which the data store itself refuses a request. The tool's page is told them as the masterpod named them; every other refusal is told as `no-answer`. */
const CODES = new Set(['wrong', 'too-large', 'full', 'changed', 'gone']);

/**
 * The screen that shows the iframe (components/anotool-screen.component.ts):
 * the place for it, and when the opening picture over it can go.
 */
export interface StoreScreen {
  /** Where the iframe goes: an empty element of the screen's own. */
  place(): HTMLElement;
  /** The StoreFrame whose iframe stands there from now on, or null when it was taken away. */
  holds(frame: StoreFrame | null): void;
  /** A page of the tool stands in the iframe. */
  stands(): void;
}

/** What the page of one tool gives this file: everything that needs one of the wallet's services. */
export interface StoreOwner {
  /** Sends one request of the tool's page to its data store, signed, with the tool's id as the wallet's page read it. */
  data(taken: AnoStoreRequest): Promise<ApiResponse<unknown>>;
  /** Opens the tool's data store, which is closed: works the key of the blob `blobId` out from the blob's head and hands it to the masterpod. True when the data store is open. */
  open(blobId: string, head: string): Promise<boolean>;
  /** For an anoCloudTool, read again: the usernames of everybody in it, the owner's first, and how many bytes its data store can hold, which grows with the people in it. Null when the read failed. */
  facts(): Promise<{ people: string[]; limit: number } | null>;
  /** Shows what the wallet says under its pill; null takes it away. */
  line(line: ToolLine | null): void;
  /** The owner of the anoCloudTool has had an earlier save restored since this page opened the tool: the tool is opened anew. */
  restored(): void;
  /** The wallet's words in the language on screen. */
  words(): Words;
}

/** A whole number that is not below 0, or 0 for anything else. */
function whole(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

/** The newest blob of a data store, as the masterpod's refusal of a request to a closed data store names it; null for any other answer. */
function closedOf(res: ApiResponse<unknown>): { blobId: string; head: string } | null {
  if (res.ok || res.status !== 409 || typeof res.body !== 'object' || res.body === null) return null;
  const { error, blobId, head } = res.body as { error?: unknown; blobId?: unknown; head?: unknown };
  return error === 'data store closed' && typeof blobId === 'string' && typeof head === 'string' ? { blobId, head } : null;
}

/**
 * One added tool's page in its iframe, as far as it is the wallet's
 * page's matter: the wallet's side. `open` hands over the key of a
 * closed data store and makes the iframe; `close` takes it away. It
 * hears the calls of anostore.js, counts them, has each signed and sent
 * through the page's service (StoreOwner) and posts the answer back,
 * answers who is in the tool, tells the tool's page what somebody else
 * wrote, and says the wallet's own sentence when the data store is full.
 * Everything that it holds is in this object, for as long as the page of
 * the tool stands: no record of the tool is kept here, and nothing is
 * written to the phone. What the masterpod answered to a call of a
 * tool's page is not in the wallet's activity log either.
 */
export class StoreFrame {
  /** The iframe with the tool's page; null until `open` has made it. */
  private frame: HTMLIFrameElement | null = null;
  /** The tool of the anoStore that was added: its title. */
  private readonly title: string;
  /** The name of the tool's type, for the wallet's sentences. */
  private readonly typeName: string;
  /** What hears the iframe's messages, and that a page has loaded in it. */
  private readonly hears = (event: MessageEvent): void => this.heard(event);
  private readonly loaded = (): void => this.screen.stands();
  /** The newest blob of a data store that was closed when the wallet's page read the tool: its key is handed to the masterpod before the iframe is made. Null for an open data store, and `none` for a closed one whose blob the masterpod did not name. */
  private readonly blob: { blobId: string; head: string } | 'none' | null;
  /** The opening of the closed data store that is under way; null while none is. Every call that met the closed data store waits for the same one. */
  private opening: Promise<boolean> | null = null;
  /** The usernames of everybody in an anoCloudTool, the owner's first, as the wallet's page read them last; null for a tool that one member has alone. */
  private people: string[] | null;
  /** How many bytes the data store can hold, as the wallet's page read it last. */
  private limit: number;
  /** The read of the people and of the limit that is under way; null while none is. */
  private factsRead: Promise<void> | null = null;
  /** The number of the data store's last change that the tool's page knows of: what somebody else wrote after it is told to the page. */
  private since: number;
  /** How often an earlier save had been restored when the wallet's page read the tool. */
  private readonly restores: number;
  /** The pages of the tool that have begun in the iframe, counted: names that were asked for under an earlier page are not posted to a later one. */
  private pages = 0;
  /** A page of the tool has said `hello`, and the number of the last change at that moment is known: from here on the names of what somebody else writes are asked for. */
  private counts = false;
  /** A question for the names of changed records is under way. */
  private reading = false;
  /** The count: the minute of the clock that is counted, how many calls were sent on in it, and how many wait for the next one. */
  private minute = 0;
  private sentOn = 0;
  private waiting = 0;
  /** The page of the tool was left: an answer that comes now changes nothing. */
  private closed = false;

  /**
   * `store` is the tool of the anoStore that was added, as /get-anotool
   * named it: its title. `origin` is the tool's origin, the URL of its
   * folder under the tool's own host name (AnoStoreService.origin), from
   * which the iframe's `src` is built, by which a message of the tool's
   * page is known and to which every message for it is posted; null for
   * a tool whose origin the wallet does not know, which cannot be shown.
   * `data` says where the added tool's data store stands. `me` is this
   * member's username. `people` holds, for an anoCloudTool, the
   * usernames of everybody in it, the owner's first, and is null for a
   * tool that one member has alone. No message carries the added tool's
   * id: the page's service adds it to each request.
   */
  constructor(
    private readonly screen: StoreScreen,
    store: { title: string },
    private readonly origin: string | null,
    data: AnoStoreData,
    private readonly owner: StoreOwner,
    private readonly me: string,
    people: string[] | null,
  ) {
    this.title = store.title;
    this.people = people;
    this.typeName = typeName(people !== null);
    this.since = whole(data.change);
    this.restores = whole(data.restores);
    this.limit = whole(data.limit);
    this.blob = data.open !== false ? null : typeof data.blobId === 'string' && typeof data.head === 'string' ? { blobId: data.blobId, head: data.head } : 'none';
  }

  /** Opens the tool: when its data store is closed, the key of its newest blob is worked out and handed to the masterpod first. Then the iframe is made and put into its place, where it loads the tool's own page. It resolves when the iframe is in its place, or when the page of the tool was left meanwhile. It throws for a tool that cannot be shown: a tool whose origin the wallet does not know, and a closed data store that could not be opened. */
  async open(): Promise<void> {
    if (this.origin === null || this.blob === 'none') throw new Error('the anoTool could not be loaded');
    if (this.blob !== null && !(await this.unlock(this.blob.blobId, this.blob.head)) && !this.closed) throw new Error("the anoTool's data store could not be opened");
    if (this.closed) return;
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', SANDBOX);
    frame.setAttribute('allowfullscreen', '');
    frame.setAttribute('src', `${this.origin}/index.html`);
    frame.title = this.title;
    frame.style.display = 'block';
    frame.style.width = '100%';
    frame.style.height = '100%';
    frame.style.border = '0';
    // White lies behind a tool that names no colour for its page.
    frame.style.background = '#fff';
    this.frame = frame;
    window.addEventListener('message', this.hears);
    frame.addEventListener('load', this.loaded);
    this.screen.place().append(frame);
    this.screen.holds(this);
  }

  /** Takes the iframe away. An answer that is still on its way changes nothing afterwards. */
  close(): void {
    this.closed = true;
    window.removeEventListener('message', this.hears);
    this.frame?.removeEventListener('load', this.loaded);
    this.frame?.remove();
    this.screen.holds(null);
  }

  /** What stands over the iframe, as the screen says it: the tool's page is told nothing of it. A maker leaves the corner under the wallet's pill free. */
  room(_room: FrameRoom): void {
    // Nothing to tell.
  }

  /** The wheel of a mouse turned beside the iframe: the wallet cannot scroll a page that it did not build. */
  wheel(_px: number): void {
    // Nothing to do.
  }

  // --- the iframe's messages ------------------------------------------------------

  /** Posts one message to the iframe's `contentWindow`, and to no other, with the tool's origin as the target: the browser hands the message over only while a page of that origin stands in the iframe. */
  private post(message: Record<string, unknown>): void {
    if (!this.closed && this.origin !== null) this.frame?.contentWindow?.postMessage(message, this.origin);
  }

  /** One message of whatever window: only one from the `contentWindow` of this file's own iframe is heard, and only when its origin is the tool's own, and it is taken as a stranger's. */
  private heard(event: MessageEvent): void {
    if (this.closed || this.frame === null || event.source === null || event.source !== this.frame.contentWindow || event.origin !== this.origin) return;
    const message: unknown = event.data;
    if (typeof message !== 'object' || message === null) return;
    const said = message as Record<string, unknown>;
    const what = said['anoStore'];
    if (typeof what !== 'string') return;
    if (what === 'hello') {
      void this.began();
      return;
    }
    // A call whose id is no whole number cannot be answered and is dropped.
    const id = said['id'];
    if (typeof id !== 'number' || !Number.isSafeInteger(id)) return;
    void this.called(id, what, said);
  }

  /** Answers the call `id` with what it asked for. */
  private answer(id: number, parts: Record<string, unknown>): void {
    this.post({ ...parts, anoStoreAnswer: true, id });
  }

  /** Answers the call `id` as one that failed: a sentence in English, for the console of whoever makes the tool, the code, and for a write that was refused as changed the names of the records. */
  private refuse(id: number, code: string, error: string, names?: string[]): void {
    this.post({ anoStoreAnswer: true, id, error, code, ...(names === undefined ? {} : { names }) });
  }

  /** One call of anostore.js: counted, held to its form, done, and answered once. */
  private async called(id: number, what: string, said: Record<string, unknown>): Promise<void> {
    try {
      if (!(await this.counted())) return this.refuse(id, 'too-many', 'the tool asks too fast');
      if (what === 'me') return this.answer(id, { me: this.me });
      if (what === 'people') {
        // A read of the people that is under way, because their number has changed, is waited for.
        if (this.factsRead !== null) await this.factsRead;
        return this.answer(id, { people: this.people ?? [this.me] });
      }
      const parts = TAKEN.get(what);
      if (parts === undefined) return this.refuse(id, 'wrong', 'anostore.js asked for something that the wallet does not know');
      const named: Record<string, unknown> = {};
      for (const part of parts) {
        if (said[part] !== undefined) named[part] = said[part];
      }
      // The request is the JSON of the named parts: what JSON cannot say is refused here, and nothing else of the message travels.
      let taken: AnoStoreRequest;
      try {
        const text = JSON.stringify({ ...named, do: what });
        if (text.length > REQUEST_MAX_CHARS) return this.refuse(id, 'too-large', 'the request is too large');
        taken = JSON.parse(text) as AnoStoreRequest;
      } catch {
        return this.refuse(id, 'wrong', 'an argument of the call is not JSON');
      }
      await this.sent(id, what, taken);
    } catch {
      // A request that threw is a request that got no answer.
      this.refuse(id, 'no-answer', 'no answer');
    }
  }

  /** Sends one request to the tool's data store and posts the masterpod's answer back. A request that met a closed data store is sent again, once, after the key of the newest blob was handed over. A write that the full data store refused also has the wallet say its own sentence. */
  private async sent(id: number, what: string, taken: AnoStoreRequest): Promise<void> {
    let res = await this.owner.data(taken);
    const shut = closedOf(res);
    if (shut !== null && !this.closed && (await this.unlock(shut.blobId, shut.head))) res = await this.owner.data(taken);
    if (this.closed) return;
    const body = (typeof res.body === 'object' && res.body !== null ? res.body : {}) as Record<string, unknown>;
    if (!res.ok) {
      const code = typeof body['code'] === 'string' && CODES.has(body['code']) ? body['code'] : 'no-answer';
      // A request that got no answer carries the wallet's own sentence, in the wallet's language: the tool's page is told in English. anostore.js takes an answer with no sentence for one that did not fail, so there is always one.
      const error = res.status !== 0 && typeof body['error'] === 'string' && body['error'] !== '' ? body['error'] : 'no answer';
      const names = Array.isArray(body['names']) ? body['names'].filter((name): name is string => typeof name === 'string') : undefined;
      this.refuse(id, code, error, names);
      if (code === 'full') this.owner.line({ kind: 'failed', text: this.owner.words().anotools.fullAdded(this.typeName, Math.floor(this.limit / 1_000_000)) });
      return;
    }
    const { records, next, names, count, changes } = body;
    if ((what === 'get' || what === 'find') && Array.isArray(records)) return this.answer(id, { records });
    if (what === 'load' && Array.isArray(records)) return this.answer(id, typeof next === 'string' ? { records, next } : { records });
    if (what === 'list' && Array.isArray(names)) return this.answer(id, { names });
    if (what === 'count' && typeof count === 'number') return this.answer(id, { count });
    if (what === 'write' && Array.isArray(changes)) return this.answer(id, { changes });
    // An answer that is not in its form is no answer.
    this.refuse(id, 'no-answer', 'no answer');
  }

  /** Has the closed data store opened: the page's service works the key of its newest blob out and hands it to the masterpod. One opening is under way at a time, and every call that met the closed data store waits for that one. */
  private unlock(blobId: string, head: string): Promise<boolean> {
    if (this.opening !== null) return this.opening;
    const opening = this.owner.open(blobId, head).catch(() => false);
    this.opening = opening;
    void opening.then(() => {
      if (this.opening === opening) this.opening = null;
    });
    return opening;
  }

  // --- the count ------------------------------------------------------------------

  /**
   * Counts one call of the tool's page, as anotool-frame.ts counts the
   * requests of a tool that Joy made. REQUESTS_PER_MINUTE in one minute
   * of the clock are sent on at once (true). One beyond that waits until
   * the next minute begins, and the wallet says under its pill while
   * calls wait that the tool is asking too fast. At most as many wait as
   * a minute takes: one beyond those is refused at once (false), so that
   * a flood of messages fills neither the masterpod nor this page's
   * memory. False also when the page of the tool was left meanwhile.
   */
  private async counted(): Promise<boolean> {
    let waits = false;
    for (;;) {
      if (this.closed) return false;
      const now = Math.floor(Date.now() / 60_000);
      if (now !== this.minute) {
        this.minute = now;
        this.sentOn = 0;
      }
      if (this.sentOn < REQUESTS_PER_MINUTE) {
        this.sentOn += 1;
        if (waits) {
          this.waiting -= 1;
          if (this.waiting === 0) this.showWaiting();
        }
        return true;
      }
      if (!waits) {
        if (this.waiting >= REQUESTS_PER_MINUTE) return false;
        waits = true;
        this.waiting += 1;
        if (this.waiting === 1) this.showWaiting();
      }
      await new Promise((resolve) => setTimeout(resolve, (this.minute + 1) * 60_000 - Date.now() + 20));
    }
  }

  /** While calls of the tool wait for the next minute, the ring turns in the pill with the sentence that the tool is asking too fast; when none waits any more, it goes. */
  private showWaiting(): void {
    if (this.closed) return;
    this.owner.line(this.waiting > 0 ? { kind: 'working', text: this.owner.words().anotools.tooFast(this.typeName) } : null);
  }

  // --- what others in an anoCloudTool have written --------------------------------

  /**
   * A page of the tool has begun in the iframe: anostore.js said `hello`.
   * The opening picture over the iframe can go. In an anoCloudTool the
   * masterpod is asked for the number of the data store's last change at
   * this moment: what somebody else writes from here on is told to this
   * page, and what was written before, the page reads itself. The
   * question is counted as a call of the tool is, so a page that starts
   * again and again asks no more often than a tool may.
   */
  private async began(): Promise<void> {
    this.screen.stands();
    if (this.people === null) return;
    const page = ++this.pages;
    this.counts = false;
    const res = (await this.counted()) ? await this.owner.data({ do: 'changes', since: this.since }).catch(() => null) : null;
    if (this.closed || page !== this.pages) return;
    const change = res !== null && res.ok ? (res.body as { change?: unknown } | null)?.change : undefined;
    if (typeof change === 'number') this.since = Math.max(this.since, change);
    this.counts = true;
  }

  /**
   * The wallet's request of every few seconds brought what is new in
   * this anoCloudTool. Another number of people has the people and the
   * data store's limit read again. A higher count of restores says that
   * the owner has had an earlier save restored: the tool is opened anew.
   * And when the number of the data store's last change has grown, the
   * names of what somebody else wrote are asked for. Each is held
   * against what this file knows with "higher", never "other": an answer
   * that was asked for earlier can arrive later.
   */
  told(news: AnoCloudToolNews): void {
    if (this.closed || this.people === null) return;
    if (news.people !== this.people.length) this.readFacts();
    if (typeof news.dataRestores === 'number' && news.dataRestores > this.restores) {
      this.owner.restored();
      return;
    }
    if (this.counts && typeof news.dataChange === 'number' && news.dataChange > this.since) void this.readChanges();
  }

  /** Reads who is in the anoCloudTool, and how much its data store can hold, again. One read is under way at a time. A read that failed leaves both as they were, and the next answer on the tool starts another. */
  private readFacts(): void {
    if (this.factsRead !== null) return;
    const read = this.owner
      .facts()
      .catch(() => null)
      .then((facts) => {
        if (this.factsRead === read) this.factsRead = null;
        if (facts === null || this.closed) return;
        this.people = facts.people;
        this.limit = facts.limit;
      });
    this.factsRead = read;
  }

  /** Asks for the names of the records that somebody else has written or deleted since the last change that the tool's page knows of, and posts them into the iframe, at most NAMES_AT_ONCE in one message. One question is under way at a time. Names that were asked for before the page in the iframe began are not posted: that page has read its records itself. */
  private async readChanges(): Promise<void> {
    if (this.reading) return;
    this.reading = true;
    const page = this.pages;
    try {
      const res = await this.owner.data({ do: 'changes', since: this.since });
      if (this.closed || !res.ok || typeof res.body !== 'object' || res.body === null) return;
      const { change, restores, names } = res.body as { change?: unknown; restores?: unknown; names?: unknown };
      if (typeof restores === 'number' && restores > this.restores) {
        this.owner.restored();
        return;
      }
      if (typeof change !== 'number') return;
      if (page === this.pages && Array.isArray(names)) {
        const changed = names.filter((name): name is string => typeof name === 'string');
        for (let from = 0; from < changed.length; from += NAMES_AT_ONCE) this.post({ anoStoreChange: true, names: changed.slice(from, from + NAMES_AT_ONCE) });
      }
      this.since = Math.max(this.since, change);
    } catch {
      // A question that threw is asked again when the next answer on the tool comes.
    } finally {
      this.reading = false;
    }
  }
}
