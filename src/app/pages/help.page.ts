import { Component, DestroyRef, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router } from '@angular/router';
import { LegalLinksComponent } from '../components/legal-links.component';
import { HELP_POLL_MS } from '../constants';
import { ChatService } from '../services/chat.service';
import { LanguageService } from '../services/language.service';
import { reasonOf } from '../services/log.service';
import { MasterpodApiService, OwnHelpRequest, RoomItem } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';

/**
 * Help, at /help: where a member asks the moderators for help. The menu
 * has the entry in every edition, for every anoPod that is vouched and
 * has finished its setup, since a help chat needs the pod's chat keys. A
 * pod that has not finished its setup reads here that Help comes once it
 * has.
 *
 * The page shows where the pod's own help request stands, as the
 * masterpod holds it (/get-help-request):
 *
 * - None: a few lines that say what the button does, and the button "Ask
 *   for help". The tap sends /request-help, which carries nothing: no
 *   text, nothing that the person typed.
 * - Pending: when the person asked, and that the moderators can see it.
 *   The button is gone: a pod has one help request at a time.
 * - Current: which moderator has started the chat, and the button "Open
 *   the chat". The person is in that chat from its start and is not asked
 *   whether they accept. The chat also stands under Chat.
 * - Ended: the masterpod hands out no ended help request, so the page
 *   shows "Ask for help" again.
 *
 * The page keeps nothing in the browser between two visits: what it shows
 * comes from the masterpod each time. It reads the help request when it
 * opens. While the pod has a help request that is not ended, and the
 * wallet is on the screen, it reads it again every HELP_POLL_MS, so a
 * chat that a moderator starts shows here within that time; with no help
 * request it reads no more until the person asks. The timer's reads are
 * quiet, and one that fails changes nothing on the screen. A first read
 * that failed stands in red, and the page reads again every HELP_POLL_MS
 * until an answer has come, which takes the red line away.
 *
 * An answer of a read that was sent before the answer of "Ask for help"
 * came can hold the state of before the tap: it is dropped (`asked`).
 * And each good answer is held against the chat list in memory: when the
 * help request is current and the list does not hold its chat yet, or
 * when the pod has no help request and the list still holds a help chat
 * of its own as current, the chat list is read (chat.service's
 * readForHelpChat).
 *
 * At the page's foot, under the card, stand the links to the Terms of
 * Service and to the Privacy Policy (legal-links.component.ts), in every
 * state of the page.
 */
@Component({
  selector: 'app-help-page',
  imports: [MatCardModule, MatButtonModule, MatProgressSpinnerModule, LegalLinksComponent],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().help.title }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        @if (!session.setupComplete()) {
          <p>{{ t().help.needsSetup }}</p>
        } @else if (known(); as answer) {
          @if (answer.helpRequest; as mine) {
            @if (mine.status === 'pending') {
              <p>{{ t().help.pending(lang.dateTime(mine.askedAt)) }}</p>
            } @else {
              <p>{{ t().help.current(lang.dateTime(mine.askedAt), mine.startedBy?.username ?? '') }}</p>
              <p><button mat-flat-button type="button" (click)="openChat(mine)" [disabled]="busy()">{{ t().help.openChat }}</button></p>
            }
          } @else {
            <p>{{ t().help.intro }}</p>
            <p><button mat-flat-button type="button" (click)="ask()" [disabled]="busy()">{{ t().help.ask }}</button></p>
          }
        } @else if (!error()) {
          <p class="muted fetching"><mat-spinner [diameter]="24" /> {{ t().help.loading }}</p>
        }
        @if (error(); as text) {
          <p class="error">{{ text }}</p>
        }
      </mat-card-content>
    </mat-card>
    <app-legal-links />
  `,
  styles: `
    .fetching { display: flex; align-items: center; gap: 12px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class HelpPage {
  protected readonly session = inject(SessionService);
  private readonly api = inject(MasterpodApiService);
  private readonly chat = inject(ChatService);
  private readonly router = inject(Router);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  /** The masterpod's last answer: the pod's help request that is not ended, or none. Null until the first answer has come. */
  protected readonly known = signal<{ helpRequest: OwnHelpRequest | null } | null>(null);
  /** True while "Ask for help" or "Open the chat" is under way: the button is off. */
  protected readonly busy = signal(false);
  /** Why the page's first read, or a button, failed, in red; null otherwise. */
  protected readonly error = signal<string | null>(null);
  /** How many answers of /request-help have come. A read that was sent before the latest of them can hold the state of before the tap. */
  private asked = 0;
  /** True while a read is under way, so the timer starts no second one beside it. */
  private reading = false;

  constructor() {
    if (!this.session.setupComplete()) return;
    void this.read(false);
    // While the wallet is on the screen: every HELP_POLL_MS, as long as the pod has a help request that is not ended, and as long as no answer has come at all. The second is for a first read that failed: the page then does not know whether the pod has a help request, and asks until it does.
    const again = () => {
      if (document.visibilityState !== 'visible') return;
      const known = this.known();
      if (known === null || known.helpRequest) void this.read(true);
    };
    const timer = setInterval(again, HELP_POLL_MS);
    // Back at the front, the read is made at once: a phone freezes the timer while another app is in front.
    document.addEventListener('visibilitychange', again);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
    });
  }

  /** /get-help-request. Quiet for the timer, which changes nothing on the screen when a read fails. */
  private async read(quiet: boolean): Promise<void> {
    if (this.reading) return;
    this.reading = true;
    try {
      const asked = this.asked;
      const res = await this.api.getHelpRequest(quiet);
      if (asked !== this.asked) return;
      if (res.ok) {
        this.put(res.body);
        this.error.set(null);
      } else if (!quiet) {
        this.error.set(`/get-help-request: ${reasonOf(res)}`);
      }
    } finally {
      this.reading = false;
    }
  }

  /** An answer of the masterpod becomes what the page shows, and is held against the chat list in memory: where the two disagree, the chat list is read (chat.service's readForHelpChat). */
  private put(answer: { helpRequest: OwnHelpRequest | null }): void {
    this.known.set(answer);
    const me = this.session.anopodId();
    const rooms = this.session.chatRooms()?.rooms;
    if (!rooms || me === null) return;
    const mine = answer.helpRequest;
    const agrees = (list: RoomItem[]): boolean => {
      const missing = mine !== null && mine.chatRoomId !== null && !list.some((room) => room.chatRoomId === mine.chatRoomId);
      const stale = list.some((room) => room.help?.status === 'current' && room.help.member.anopodId === me && room.help.helpRequestId !== mine?.helpRequestId);
      return !missing && !stale;
    };
    if (!agrees(rooms)) void this.chat.readForHelpChat(agrees);
  }

  /** The button "Ask for help": /request-help, which carries nothing. Its answer is the pod's help request, the one that was written or the one that was there. */
  protected async ask(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await this.api.requestHelp();
      this.asked += 1;
      if (res.ok) this.put(res.body);
      else this.error.set(reasonOf(res));
    } finally {
      this.busy.set(false);
    }
  }

  /** The button "Open the chat". The chat list is read first (chat.service's readForHelpChat) when the list in memory does not hold the chat yet: this page can know of the chat up to five seconds before the shell's read of the chat list brings it, and the conversation page shows only a chat that the list holds. */
  protected async openChat(mine: OwnHelpRequest): Promise<void> {
    const chatRoomId = mine.chatRoomId;
    if (chatRoomId === null || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const held = (rooms: RoomItem[]): boolean => rooms.some((room) => room.chatRoomId === chatRoomId);
      if (!held(this.session.chatRooms()?.rooms ?? [])) {
        const read = await this.chat.readForHelpChat(held);
        if (!read.ok) {
          this.error.set(`/list-chat-rooms: ${reasonOf(read)}`);
          return;
        }
      }
      await this.router.navigate(['/chat', chatRoomId]);
    } finally {
      this.busy.set(false);
    }
  }
}
