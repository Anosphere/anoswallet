import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { LIVE_READS, LIVE_READ_APART_MS, LIVE_STATUS_MAX } from '../constants';
import { LiveNow, LiveStreamNews } from './masterpod-api.service';
import { SessionService, StatusAnswer } from './session.service';

/** What a status request named of the live streams: the site whose page was on the screen, or null, and the live streams whose posts were on it. */
export interface LiveAsked {
  site: string | null;
  liveStreams: string[];
}

/**
 * What an open wallet knows of the live streams of the sites without a
 * request of its own (the plan is forclaude/live-streams-plan-1.md). The
 * shell reads the pod's status every five seconds (app.ts). That request
 * names the site whose page is on the screen and the live streams whose
 * posts are on it, and its answer says which followed sites are live,
 * whether the named site is, and for each named live stream its number
 * of viewers, its end and where the comments under its post stand. So a
 * live stream's post appears, changes its number and changes to its end
 * by itself, and its comments arrive by themselves.
 *
 * A page says which site it shows (`site`), and each post of a live
 * stream says that it is on the screen (`show`). The pages and the posts
 * read what came from the three signals below. Nothing is kept beyond
 * the page's memory, and all of it is dropped when the session ends.
 */
@Injectable({ providedIn: 'root' })
export class LiveStatusService {
  private readonly session = inject(SessionService);

  /** The site whose page is on the screen, by its pod's id; null while no site's page is. */
  readonly site = signal<string | null>(null);
  /** The running live streams whose posts are in this pod's anoBox, as the newest status answer named them. */
  readonly live = signal<LiveNow[]>([]);
  /** A status answer of this session has named them: until then `live` is empty because nothing was heard. */
  readonly answered = signal(false);
  /** Whether the site whose page is on the screen is live, by the newest answer to a request that named it: that site and its running live stream, or null in `liveStreamId`. Null until such an answer has come. */
  readonly siteLive = signal<{ site: string; liveStreamId: string | null } | null>(null);
  /** What the newest answers said of the live streams whose posts are on the screen, by the live stream's id. Null for one that the masterpod no longer hands out: its post was removed, or this pod no longer follows the site. A live stream that no answer has named yet has no entry. */
  readonly news = signal<ReadonlyMap<string, LiveStreamNews | null>>(new Map());

  /** How many posts on the screen show each live stream. */
  private readonly shown = new Map<string, number>();
  /** How often a page has read its newest posts by itself for one live stream, and when last (mayRead). */
  private readonly readsBy = new Map<string, { n: number; at: number }>();
  /** The live stream that this wallet, as its streamer, saw end last (ended). */
  private endedHere: string | null = null;

  constructor() {
    // The session ended, or another pod unlocked in this tab: what was heard is dropped.
    effect(() => {
      this.session.anopodId();
      untracked(() => {
        this.live.set([]);
        this.answered.set(false);
        this.siteLive.set(null);
        this.news.set(new Map());
        this.readsBy.clear();
      });
    });
  }

  /** A page asks whether it may read its newest posts by itself for the live stream `liveStreamId`, whose post is not on its screen: LIVE_READS times at the most for one live stream, and no sooner than LIVE_READ_APART_MS after the read before. */
  mayRead(liveStreamId: string): boolean {
    const now = Date.now();
    const had = this.readsBy.get(liveStreamId);
    if (had !== undefined && (had.n >= LIVE_READS || now - had.at < LIVE_READ_APART_MS)) return false;
    this.readsBy.set(liveStreamId, { n: (had?.n ?? 0) + 1, at: now });
    return true;
  }

  /** A post of the live stream `liveStreamId` is on the screen. Returns the call that takes it off again. */
  show(liveStreamId: string): () => void {
    this.shown.set(liveStreamId, (this.shown.get(liveStreamId) ?? 0) + 1);
    let off = false;
    return () => {
      if (off) return;
      off = true;
      const left = (this.shown.get(liveStreamId) ?? 1) - 1;
      if (left > 0) {
        this.shown.set(liveStreamId, left);
        return;
      }
      this.shown.delete(liveStreamId);
      this.news.update((all) => {
        const next = new Map(all);
        next.delete(liveStreamId);
        return next;
      });
    };
  }

  /** This wallet, as the streamer, has seen the live stream `liveStreamId` end. The site is no longer live with it from this moment, and an answer that was under way then and still names it is not believed. */
  ended(liveStreamId: string): void {
    this.endedHere = liveStreamId;
    const heard = this.siteLive();
    if (heard !== null && heard.liveStreamId === liveStreamId) this.siteLive.set({ site: heard.site, liveStreamId: null });
  }

  /** What the next status request names: the site on the screen and the live streams on it, LIVE_STATUS_MAX at the most. Null when there is neither. A request that names no site drops what was heard of the site that was on the screen before, so that a page of it that opens later takes nothing from an old answer. */
  asked(): LiveAsked | null {
    const site = this.site();
    if (site === null && this.siteLive() !== null) this.siteLive.set(null);
    const liveStreams = [...this.shown.keys()].slice(0, LIVE_STATUS_MAX);
    return site === null && liveStreams.length === 0 ? null : { site, liveStreams };
  }

  /** The answer of /check-anopod-status came, for a request that named `asked`. What it says of a site that is no longer on the screen, or of a live stream whose post is no longer on it, is dropped. */
  heard(asked: LiveAsked | null, status: StatusAnswer): void {
    if (status.live !== undefined) {
      // The same live streams as in the answer before change nothing, so nothing is drawn again for them.
      if (JSON.stringify(status.live) !== JSON.stringify(this.live())) this.live.set(status.live);
      this.answered.set(true);
    }
    if (asked === null) return;
    if (asked.site !== null && asked.site === this.site() && status.siteLive !== undefined) {
      const id = status.siteLive?.liveStreamId ?? null;
      this.siteLive.set({ site: asked.site, liveStreamId: id === this.endedHere ? null : id });
    }
    if (asked.liveStreams.length === 0 || status.liveStreams === undefined) return;
    const answered = new Map(status.liveStreams.map((one) => [one.liveStreamId, one]));
    this.news.update((all) => {
      const next = new Map(all);
      let changed = false;
      for (const id of asked.liveStreams) {
        if (!this.shown.has(id)) continue;
        const now = answered.get(id) ?? null;
        // An answer that says what the answer before said changes nothing, so nothing is drawn again for it.
        if (all.has(id) && JSON.stringify(all.get(id)) === JSON.stringify(now)) continue;
        next.set(id, now);
        changed = true;
      }
      return changed ? next : all;
    });
  }
}
