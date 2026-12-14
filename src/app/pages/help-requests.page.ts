import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router } from '@angular/router';
import { AvatarComponent } from '../components/avatar.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { HELP_LIST_MAX, HELP_LIST_STEP, HELP_POLL_MS } from '../constants';
import { ChatService } from '../services/chat.service';
import { LanguageService } from '../services/language.service';
import { ApiError, ApiResponse, reasonOf } from '../services/log.service';
import { HelpRequestLine, HelpRequestsAnswer, MasterpodApiService, RoomItem } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { moderationError } from './moderation.page';

/**
 * Help requests, at /help-requests in the moderator edition: the members
 * who ask the moderators for help, from /list-help-requests. Two lists,
 * each the oldest first by the moment of asking: under "Pending" the
 * members who wait for a moderator, and under "Current" the help chats
 * that are going on. A line shows the member's picture, name and
 * username and when they asked; a current line also who started the chat
 * and when. A help request holds no word of the member's, so a line has
 * none.
 *
 * The buttons of a line:
 *
 * - Start chat, on a pending line: the masterpod makes the chat with this
 *   moderator and the member in it, and every other moderator on its
 *   list gets a help invite (chat.service's startHelpChat). The page then
 *   opens the chat, where the moderator writes the first message and asks
 *   the member how they can help. When another moderator started the chat
 *   a moment before, the list is read again and the line says "ploy has
 *   already started this chat. You can join it."
 * - Join chat, on a current line of a moderator who has a help invite:
 *   the masterpod puts the moderator into the chat, and the page opens
 *   it.
 * - Open the chat, on a current line of a moderator who is in the chat.
 * - End chat, on every current line: the box "End this chat?" comes
 *   first, and only its second button sends /end-help-chat. The line then
 *   leaves the page, and nobody can write in the chat any more.
 *
 * A moderator's own help request stands in the lists too, with a line
 * that says so and without Start chat and End chat: another moderator
 * starts that chat and ends it. A moderator who has no help invite to a
 * current chat reads that they have no invite to it and has End chat
 * alone.
 * That is a moderator who was appointed, or finished the setup, after the
 * chat was started, and one whose appointment was revoked and given
 * again.
 *
 * Start chat, Join chat and Open the chat each end by opening a chat, so
 * while one of them is under way these three buttons are off on every
 * line.
 *
 * The page keeps nothing in the browser between two visits. The lists
 * are read when the page opens and, while the wallet is on the screen,
 * quietly every HELP_POLL_MS: each answer is both lists as they stood at
 * that moment, so the page works out nothing itself. A read that began
 * before the answer of one of the buttons is made again. The page shows
 * the oldest HELP_LIST_STEP of each list; "Show more" asks for
 * HELP_LIST_STEP more of each, up to HELP_LIST_MAX, the most that the
 * masterpod hands out, and beyond that a line says how many of how many
 * are shown. The number on the menu's entry is not this page's: the
 * masterpod counts the pending help requests and sends the number with
 * the status (session.helpPending).
 *
 * Whether the pod is a moderator is the masterpod's call: its refusal
 * shows as the Moderation page words it.
 */
@Component({
  selector: 'app-help-requests-page',
  imports: [MatCardModule, MatButtonModule, MatProgressSpinnerModule, AvatarComponent],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().helpRequests.title }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        <p>{{ t().helpRequests.intro }}</p>
        @if (error(); as text) {
          <p class="error">{{ text }}</p>
        }
        @if (lists(); as all) {
          <h3>{{ t().helpRequests.pending }}</h3>
          @if (cut(all.pending); as text) {
            <p class="muted">{{ text }}</p>
          }
          @for (line of all.pending.requests; track line.helpRequestId) {
            <div class="line">
              <app-avatar [anopodId]="line.anopodId" [username]="line.username" [size]="48" />
              <div class="texts">
                <div class="name">{{ line.firstName }} {{ line.lastName }} <code>{{ line.username }}</code></div>
                <div class="muted">{{ t().helpRequests.asked(lang.dateTime(line.askedAt)) }}</div>
                @if (own(line)) {
                  <div class="muted">{{ t().helpRequests.yourOwn }}</div>
                }
                @if (lineErrors().get(line.helpRequestId); as text) {
                  <div class="error">{{ text }}</div>
                }
              </div>
              @if (!own(line)) {
                <div class="buttons">
                  <button mat-flat-button type="button" (click)="start(line)" [disabled]="acting().has(line.helpRequestId) || opening()">{{ t().helpRequests.startChat }}</button>
                </div>
              }
            </div>
          } @empty {
            <p class="muted">{{ t().helpRequests.nonePending }}</p>
          }
          <h3>{{ t().helpRequests.current }}</h3>
          @if (cut(all.current); as text) {
            <p class="muted">{{ text }}</p>
          }
          @for (line of all.current.requests; track line.helpRequestId) {
            <div class="line">
              <app-avatar [anopodId]="line.anopodId" [username]="line.username" [size]="48" />
              <div class="texts">
                <div class="name">{{ line.firstName }} {{ line.lastName }} <code>{{ line.username }}</code></div>
                <div class="muted">{{ t().helpRequests.asked(lang.dateTime(line.askedAt)) }}</div>
                <div class="muted">{{ startedLine(line) }}</div>
                @if (own(line)) {
                  <div class="muted">{{ t().helpRequests.yourOwn }}</div>
                } @else if (line.caller === 'neither') {
                  <div class="muted">{{ t().helpRequests.notInvited }}</div>
                }
                @if (lineErrors().get(line.helpRequestId); as text) {
                  <div class="error">{{ text }}</div>
                }
              </div>
              <div class="buttons">
                @if (line.caller === 'member') {
                  <button mat-flat-button type="button" (click)="open(line)" [disabled]="acting().has(line.helpRequestId) || opening()">{{ t().helpRequests.openChat }}</button>
                } @else if (line.caller === 'invited') {
                  <button mat-flat-button type="button" (click)="join(line)" [disabled]="acting().has(line.helpRequestId) || opening()">{{ t().helpRequests.joinChat }}</button>
                }
                @if (!own(line)) {
                  <button mat-stroked-button type="button" (click)="end(line)" [disabled]="acting().has(line.helpRequestId)">{{ t().helpRequests.endChat }}</button>
                }
              </div>
            </div>
          } @empty {
            <p class="muted">{{ t().helpRequests.noneCurrent }}</p>
          }
          @if (canShowMore()) {
            <p><button mat-stroked-button type="button" (click)="showMore()" [disabled]="listing()">{{ t().helpRequests.showMore }}</button></p>
          }
        } @else if (!error()) {
          <p class="muted fetching"><mat-spinner [diameter]="24" /> {{ t().helpRequests.loading }}</p>
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    h3 { margin: 20px 0 8px; font-size: 1rem; font-weight: 500; }
    .line { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 12px; padding: 12px 0; border-top: 1px solid var(--mat-sys-outline-variant); }
    .texts { flex: 1 1 200px; min-width: 0; overflow-wrap: anywhere; }
    .name { font-weight: 500; }
    .buttons { display: flex; flex-wrap: wrap; gap: 8px; }
    .fetching { display: flex; align-items: center; gap: 12px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class HelpRequestsPage {
  protected readonly session = inject(SessionService);
  private readonly api = inject(MasterpodApiService);
  private readonly chat = inject(ChatService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  /** The two lists as the masterpod last answered them; null until the first answer has come. */
  protected readonly lists = signal<HelpRequestsAnswer | null>(null);
  /** How many help requests of each list the page asks for: HELP_LIST_STEP, and HELP_LIST_STEP more after each tap on Show more, up to HELP_LIST_MAX. */
  private readonly limit = signal(HELP_LIST_STEP);
  /** The lines with a button's request under way, each by its help request's id: only that line's buttons are off. */
  protected readonly acting = signal<ReadonlySet<string>>(new Set());
  /** A help request's id to what its line says in red: a refusal of one of its buttons, in the page's own words where it has them. */
  protected readonly lineErrors = signal<ReadonlyMap<string, string>>(new Map());
  /** The page's own reason when a read that is not quiet fails. */
  protected readonly error = signal<string | null>(null);
  /** How many list reads are under way: the timer's, and the one that follows a button's answer, can run side by side. */
  private readonly reads = signal(0);
  /** A list read is under way: the timer skips its tick, and Show more is off. */
  protected readonly listing = computed(() => this.reads() > 0);
  /** True while Start chat, Join chat or Open the chat is under way on one line: those three buttons are off on every line, since each of them ends by opening a chat, and the page opens one chat. */
  protected readonly opening = signal(false);
  /** How many answers of Start chat, Join chat and End chat have come. A list read that began before the latest of them holds the lists of before it. */
  private answers = 0;

  /** Show more stands while a list has more help requests than the page shows of it, and the page may still ask for more. */
  protected readonly canShowMore = computed(() => {
    const all = this.lists();
    if (all === null || this.limit() >= HELP_LIST_MAX) return false;
    return all.pending.count > all.pending.requests.length || all.current.count > all.current.requests.length;
  });

  constructor() {
    void this.load();
    // While the wallet is on the screen: every HELP_POLL_MS, quietly.
    const again = () => {
      if (document.visibilityState === 'visible' && !this.listing()) void this.load(true);
    };
    const timer = setInterval(again, HELP_POLL_MS);
    // Back at the front, the read is made at once: a phone freezes the timer while another app is in front.
    document.addEventListener('visibilitychange', again);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
    });
  }

  /** The two lists, from /list-help-requests. Quiet for the timer, which changes nothing on the screen when a read fails. A read during which an answer of one of the buttons came is made again: it may hold the lists of before that answer. */
  private async load(quiet = false): Promise<void> {
    this.reads.update((count) => count + 1);
    try {
      let before = this.answers;
      let res = await this.api.listHelpRequests(this.limit(), quiet);
      while (before !== this.answers) {
        before = this.answers;
        res = await this.api.listHelpRequests(this.limit(), quiet);
      }
      if (res.ok) {
        this.lists.set(res.body);
        this.error.set(null);
      } else if (!quiet) {
        this.error.set(moderationError(res, '/list-help-requests', this.t()));
      }
    } finally {
      this.reads.update((count) => count - 1);
    }
  }

  /** True for the line of this moderator's own help request: another moderator starts that chat and ends it. */
  protected own(line: HelpRequestLine): boolean {
    return line.anopodId === this.session.anopodId();
  }

  /** Who started the chat of a current line, and when. */
  protected startedLine(line: HelpRequestLine): string {
    const words = this.t().helpRequests;
    if (!line.startedBy || !line.startedAt) return '';
    const when = this.lang.dateTime(line.startedAt);
    return line.startedBy.anopodId === this.session.anopodId() ? words.startedByYou(when) : words.started(line.startedBy.username, when);
  }

  /** For a list of which the page shows the most that the masterpod hands out, and which has more: the line that says how many of how many are shown. Null otherwise. */
  protected cut(list: { count: number; requests: HelpRequestLine[] }): string | null {
    return this.limit() >= HELP_LIST_MAX && list.count > list.requests.length ? this.t().helpRequests.oldestOf(list.requests.length, list.count) : null;
  }

  /** Show more: HELP_LIST_STEP more of each list, up to HELP_LIST_MAX. */
  protected showMore(): void {
    this.limit.update((limit) => Math.min(limit + HELP_LIST_STEP, HELP_LIST_MAX));
    void this.load();
  }

  /** Start chat. After a start that went through, the page opens the chat: chat.service has brought it into the chat list in memory by then. A start that another moderator came before reads the lists again, and the line then says who started the chat and that it can be joined. */
  protected start(line: HelpRequestLine): Promise<void> {
    return this.opens(line, async () => {
      const res = await this.chat.startHelpChat(line.helpRequestId);
      if (res.ok) {
        await this.router.navigate(['/chat', res.body.chatRoomId]);
        return null;
      }
      if (refusedWith(res, 409, 'help chat already started')) {
        await this.load(true);
        const starter = this.lists()?.current.requests.find((entry) => entry.helpRequestId === line.helpRequestId)?.startedBy?.username;
        return starter ? this.t().helpRequests.alreadyStarted(starter) : reasonOf(res);
      }
      if (refusedWith(res, 409, 'moderator list changed')) return this.t().helpRequests.listChanged;
      return this.told(res);
    });
  }

  /** Join chat. After a join that went through, the page opens the chat. */
  protected join(line: HelpRequestLine): Promise<void> {
    return this.opens(line, async () => {
      const res = await this.chat.joinHelpChat(line.helpRequestId);
      if (!res.ok) return this.told(res);
      await this.router.navigate(['/chat', res.body.chatRoomId]);
      return null;
    });
  }

  /** Open the chat, for a moderator who is in it. The chat list is read first when the list in memory does not hold the chat yet (chat.service's readForHelpChat): the conversation page shows only a chat that the list holds. */
  protected open(line: HelpRequestLine): Promise<void> {
    return this.opens(line, async () => {
      const chatRoomId = line.chatRoomId;
      if (!chatRoomId) return null;
      const held = (rooms: RoomItem[]): boolean => rooms.some((room) => room.chatRoomId === chatRoomId);
      if (!held(this.session.chatRooms()?.rooms ?? [])) {
        const read = await this.chat.readForHelpChat(held);
        if (!read.ok) return `/list-chat-rooms: ${reasonOf(read)}`;
      }
      await this.router.navigate(['/chat', chatRoomId]);
      return null;
    });
  }

  /** End chat. The box "End this chat?" comes first, with what an end does and the member's name; its first button, and a step back in the browser's history, end nothing. */
  protected async end(line: HelpRequestLine): Promise<void> {
    const words = this.t().helpRequests;
    const yes = await askConfirm(this.dialog, { title: words.endTitle, lines: [], notes: [words.endText(line.username)], confirmLabel: words.endChat });
    if (!yes) return;
    await this.act(line, async () => {
      const res = await this.chat.endHelpChat(line.helpRequestId);
      return res.ok ? null : this.told(res);
    });
  }

  /** A refusal in the page's own words where it has them: a chat that was ended meanwhile. Every other refusal as it came. */
  private told(res: ApiResponse<unknown>): string {
    return refusedWith(res, 409, 'help chat ended') ? this.t().helpRequests.alreadyEnded : reasonOf(res);
  }

  /** The work of a button that ends by opening a chat, Start chat, Join chat or Open the chat: one at a time on the whole page. A tap on a second one while the first is under way does nothing. */
  private async opens(line: HelpRequestLine, work: () => Promise<string | null>): Promise<void> {
    if (this.opening()) return;
    this.opening.set(true);
    try {
      await this.act(line, work);
    } finally {
      this.opening.set(false);
    }
  }

  /** One button's work on one line: the line's buttons are off while it runs, what it answers stands in red on the line, and the lists are read again afterwards. */
  private async act(line: HelpRequestLine, work: () => Promise<string | null>): Promise<void> {
    const id = line.helpRequestId;
    if (this.acting().has(id)) return;
    this.acting.update((set) => new Set(set).add(id));
    this.lineErrors.update((map) => {
      const next = new Map(map);
      next.delete(id);
      return next;
    });
    try {
      let said: string | null;
      try {
        said = await work();
      } catch (err) {
        said = err instanceof Error ? err.message : String(err);
      }
      this.answers += 1;
      // The lists are read again, unless the button has opened the chat and the page is gone.
      if (this.router.url.startsWith('/help-requests')) await this.load(true);
      if (said !== null) this.lineErrors.update((map) => new Map(map).set(id, said));
    } finally {
      this.acting.update((set) => {
        const next = new Set(set);
        next.delete(id);
        return next;
      });
    }
  }
}

/** True for a refusal of the masterpod with this status and these words. */
function refusedWith(res: ApiResponse<unknown>, status: number, words: string): boolean {
  return !res.ok && res.status === status && (res.body as Partial<ApiError> | null)?.error === words;
}
