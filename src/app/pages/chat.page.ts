import { Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AvatarComponent } from '../components/avatar.component';
import { RoomPictureComponent } from '../components/room-picture.component';
import { ChatService, NO_PREVIEWS, RoomPreviews, withPreviews } from '../services/chat.service';
import { LanguageService } from '../services/language.service';
import { reasonOf } from '../services/log.service';
import { RoomItem } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';

/** A line of the Chat page's list: a room's row, or a heading, which has no room: "Closed" over the closed marketplace chats, and "Ended" over the help chats that a moderator has ended. `closed` marks the heading and the rows under it. */
interface ListLine {
  key: string;
  room: RoomItem | null;
  closed: boolean;
}

/**
 * Chat (wallet spec 8.2): the list of chats, and beside it on a desktop the
 * pane for the child route (a conversation, the requests, a new chat); on a
 * phone one or the other, the pane while a child route is open. The rows:
 * the other person's avatar or the kind's icon, the title, the newest
 * message decrypted as a one-line preview, the time; newest activity first;
 * a Requests row on top while invites or join requests wait; a pencil to
 * /chat/new. An unread room (session.unreadRooms) has a dot under its
 * time and a bold title. The rooms are session.chatRooms, which the shell's poll
 * refreshes every 5 seconds; the page refreshes them once when it opens.
 * Since 2026-11-24 (forclaude/chat-list-plan-1.md; wallet spec 4.17) both
 * reads ask the masterpod only for what is new and put it into that list
 * (chat.service's refreshNews); until then each read the whole list.
 * For the two traders of a marketplace chat (2026-11-19,
 * forclaude/wallet-chat-and-passkey-plan-1.md) a newest message that the
 * pinned card posted (trade-messages.ts) shows in the preview as the
 * conversation's grey line does, in its words and with no account id.
 * Since 2026-11-22 (forclaude/public-rooms-plan-1.md) the row of a public
 * room that has a picture shows that picture, round, where the kind's
 * icon stood (<app-room-picture>, wallet spec 8.6); the icon stands while
 * the picture loads and for every room without one. Since 2026-11-23
 * (forclaude/stickers-database-plan-1.md; wallet spec 4.16) a newest
 * message that is a sticker, its whole text a sticker's code
 * (../stickers), shows in the preview as the word "Sticker". That is
 * worked out from the message's text alone: this page does not ask for
 * the list of the sets. Since 2026-11-24
 * (forclaude/chat-edit-delete-plan-1.md; wallet spec 4.19) a room's
 * newest message comes as it stands now: one that was edited shows in
 * the preview with its new text, and one that was deleted as the words
 * "Message deleted", with no "You: " before them. An edit or a delete
 * moves no row and lights no dot: the row's time, the order and the dot
 * go by the message's own time and position, which neither changes.
 * Since the Home screen's change (wallet spec 18) the code of the preview
 * is chat.service's (preview, openPreviews): Home's list of the chats with
 * unread messages draws the same line. What this page has opened is still
 * its own (`opened`), kept for as long as the page is open, and it opens
 * the newest message of each room whose preview it does not hold yet each
 * time its list changed: all as before.
 * The list has two parts, picked by two tabs under the page's title:
 * Chats, and Marketplace for the marketplace chats, which are the private
 * rooms about a listing (chat.service's partOf). A tab carries a dot while
 * a room of its part is unread. The part that shows is chat.service's
 * `part`, so it is still the same when a person comes back from a
 * conversation; and when a conversation opens, from this list or from
 * anywhere else in the wallet, the list shows that conversation's part.
 * The list starts with Chats; for a person whose chats are all
 * marketplace chats it starts with Marketplace, so that it does not open
 * on "No chats yet." (chosen once in a tab, when the page first has the
 * chat list). A part that comes to show starts at its top.
 * Under Marketplace the open chats come first, and under the heading
 * "Closed" the chats whose listing is closed, grey, each with the word
 * "Closed" under its time; both newest activity first. The row of a
 * marketplace chat whose listing's owner is not in the chat shows the
 * owner's name and face (chat.service's ownerGone) and, where the newest
 * message stands in other rows, the line that says so. The Requests row
 * stands on top of both parts.
 * Under Chats the help chats that a moderator has ended stand last, in
 * the same way: under the heading "Ended", grey, each with the word
 * "Ended" under its time (chat.service's helpEnded). A help chat's row
 * reads "Help chat" for the member who asked and "Help chat with mai"
 * for a moderator.
 */
@Component({
  selector: 'app-chat-page',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatButtonModule, MatIconModule, MatTabsModule, AvatarComponent, RoomPictureComponent],
  template: `
    <div class="chat" [class.child-open]="childOpen()">
      <section class="list">
        <header class="list-head">
          <h1>{{ t().common.chats }}</h1>
          <a mat-icon-button class="pencil" routerLink="/chat/new" [attr.aria-label]="t().common.newChat"><mat-icon>edit</mat-icon></a>
        </header>
        <nav mat-tab-nav-bar class="parts" [tabPanel]="panel">
          <button mat-tab-link type="button" [active]="chat.part() === 'chats'" (click)="chat.part.set('chats')">
            {{ t().common.chats }}
            @if (unreadParts().chats) {
              <span class="news"></span>
            }
          </button>
          <button mat-tab-link type="button" [active]="chat.part() === 'market'" (click)="chat.part.set('market')">
            {{ t().nav.marketplace }}
            @if (unreadParts().market) {
              <span class="news"></span>
            }
          </button>
        </nav>
        @if (!session.hasChatKeys()) {
          <p class="error note">{{ t().common.noChatKeysUnlock }}</p>
        }
        @if (error(); as text) {
          <p class="error note">{{ text }}</p>
        }
        <mat-tab-nav-panel #panel class="rows">
          @if (requestCount() > 0) {
            <a class="row" routerLink="/chat/requests" routerLinkActive="open">
              <span class="disc"><mat-icon>person_add</mat-icon></span>
              <span class="texts">
                <span class="title">{{ t().common.requests }}</span>
                <span class="line">{{ requestLine() }}</span>
              </span>
            </a>
          }
          @for (line of lines(); track line.key) {
            @if (line.room; as room) {
              <a class="row" [routerLink]="['/chat', room.chatRoomId]" routerLinkActive="open" [class.unread]="unreadIds().has(room.chatRoomId)" [class.closed]="line.closed">
                @if (chat.otherPerson(room); as other) {
                  <app-avatar [anopodId]="other.anopodId" [username]="other.username" [size]="48" />
                } @else {
                  <app-room-picture [chatRoomId]="room.chatRoomId" [pictureAt]="room.pictureAt" [icon]="chat.icon(room)" [size]="48" />
                }
                <span class="texts">
                  <span class="title">{{ chat.title(room) }}</span>
                  <span class="line">{{ lineOf(room) }}</span>
                </span>
                <span class="meta">
                  <span class="when">{{ chat.shortWhen(chat.activityAt(room)) }}</span>
                  <span class="marks">
                    @if (unreadIds().has(room.chatRoomId)) {
                      <span class="dot"></span>
                    }
                    @if (line.closed) {
                      <span class="label">{{ doneWord() }}</span>
                    }
                    @if (room.call) {
                      <span class="join" role="link" tabindex="0" (click)="joinCall($event, room)" (keydown.enter)="joinCall($event, room)">{{ t().call.join }}</span>
                    }
                  </span>
                </span>
              </a>
            } @else {
              <h2 class="heading">{{ doneWord() }}</h2>
            }
          } @empty {
            @if (session.chatRooms() === null) {
              <p class="muted note">{{ t().chat.loading }}</p>
            } @else if (chat.part() === 'market') {
              <p class="muted note">{{ t().chat.noneMarket }}</p>
            } @else {
              <p class="muted note">{{ t().chat.none }}</p>
            }
          }
        </mat-tab-nav-panel>
        <a mat-fab class="fab" routerLink="/chat/new" [attr.aria-label]="t().common.newChat"><mat-icon>edit</mat-icon></a>
      </section>
      <section class="pane">
        @if (!childOpen()) {
          <p class="muted placeholder">{{ t().chat.pick }}</p>
        }
        <router-outlet />
      </section>
    </div>
  `,
  styles: `
    :host { display: block; height: calc(100dvh - 64px - 32px); }
    .chat { display: flex; height: 100%; border: 1px solid var(--mat-sys-outline-variant); border-radius: 12px; overflow: hidden; background: var(--mat-sys-surface); }
    .list { width: 360px; flex: none; display: flex; flex-direction: column; min-height: 0; position: relative; border-right: 1px solid var(--mat-sys-outline-variant); }
    .pane { flex: 1; min-width: 0; display: flex; flex-direction: column; min-height: 0; }
    .list-head { display: flex; align-items: center; justify-content: space-between; padding: 8px 8px 8px 16px; border-bottom: 1px solid var(--mat-sys-outline-variant); }
    h1 { font-size: 1.25rem; font-weight: 500; margin: 0; }
    .parts { flex: none; }
    .news { display: inline-block; width: 8px; height: 8px; margin-left: 6px; border-radius: 50%; background: var(--mat-sys-primary); }
    .rows { display: block; flex: 1; min-height: 0; overflow: auto; }
    .heading { margin: 0; padding: 14px 16px 4px; font-size: 13px; font-weight: 500; color: var(--mat-sys-on-surface-variant); border-top: 1px solid var(--mat-sys-outline-variant); }
    .row { display: flex; align-items: center; gap: 12px; padding: 10px 16px; color: inherit; text-decoration: none; }
    .row:hover { background: var(--mat-sys-surface-container); }
    .row.open { background: var(--mat-sys-secondary-container); }
    .disc { width: 48px; height: 48px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: var(--mat-sys-surface-container-high); color: var(--mat-sys-on-surface-variant); flex: none; }
    .texts { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .title { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .line { font-size: 13px; color: var(--mat-sys-on-surface-variant); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .meta { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; flex: none; align-self: flex-start; margin-top: 4px; }
    .when { font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .marks { display: flex; align-items: center; gap: 6px; }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--mat-sys-primary); }
    .label { font-size: 11px; font-weight: 500; padding: 1px 8px; border-radius: 10px; background: var(--mat-sys-surface-container-high); color: var(--mat-sys-on-surface-variant); white-space: nowrap; }
    .join { font-size: 12px; font-weight: 500; padding: 3px 12px; border-radius: 12px; background: var(--mat-sys-primary); color: var(--mat-sys-on-primary); white-space: nowrap; cursor: pointer; }
    .row.unread .title { font-weight: 700; }
    .row.unread .line { color: var(--mat-sys-on-surface); }
    .row.closed .title { color: var(--mat-sys-on-surface-variant); }
    .row.closed app-avatar, .row.closed app-room-picture { opacity: 0.55; }
    .fab { display: none; position: absolute; right: 16px; bottom: 16px; }
    .placeholder { margin: auto; }
    .note { padding: 8px 16px; margin: 0; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
    @media (max-width: 839px) {
      .list { width: 100%; border-right: none; }
      .pane { display: none; }
      .chat.child-open .list { display: none; }
      .chat.child-open .pane { display: flex; }
      .pencil { display: none; }
      .fab { display: inline-flex; }
    }
    @media (max-width: 599px) {
      :host { height: calc(100dvh - 56px - 32px); }
    }
  `,
})
export class ChatPage {
  protected readonly session = inject(SessionService);
  protected readonly chat = inject(ChatService);
  private readonly router = inject(Router);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  /** True while a child route (a conversation, the requests, a new chat) is open. */
  protected readonly childOpen = computed(() => this.url().startsWith('/chat/'));

  /** The rows, newest activity first. Since 2026-11-24 it also reads the day (chat.today): a row's time is worded by today's date ("14:32", "Yesterday"), so the rows are drawn again when the day changes; until then the list itself was set anew every 5 seconds. */
  protected readonly rooms = computed(() => {
    this.chat.today();
    return this.chat.sorted(this.session.chatRooms()?.rooms ?? []);
  });
  protected readonly unreadIds = computed(() => new Set(this.session.unreadRooms().map((r) => r.chatRoomId)));
  /** Whether a room of each part is unread: the tab of that part then carries a dot. */
  protected readonly unreadParts = computed(() => {
    const unread = this.session.unreadRooms();
    return { chats: unread.some((r) => this.chat.partOf(r) === 'chats'), market: unread.some((r) => this.chat.partOf(r) === 'market') };
  });
  /** The lines of the part that shows (chat.service's part), newest activity first in each group. Under Marketplace the open marketplace chats, then the heading "Closed" and the chats whose listing is closed. Under Chats its rooms, then the heading "Ended" and the help chats that a moderator has ended. No heading while the part has no such chat. */
  protected readonly lines = computed<ListLine[]>(() => {
    const part = this.chat.part();
    const rooms = this.rooms().filter((room) => this.chat.partOf(room) === part);
    const row = (room: RoomItem, closed: boolean): ListLine => ({ key: room.chatRoomId, room, closed });
    const done = (room: RoomItem) => (part === 'market' ? this.chat.isClosed(room) : this.chat.helpEnded(room));
    const closed = rooms.filter(done);
    if (closed.length === 0) return rooms.map((room) => row(room, false));
    return [...rooms.filter((room) => !done(room)).map((room) => row(room, false)), { key: 'closed', room: null, closed: true }, ...closed.map((room) => row(room, true))];
  });
  /** The word of the heading over the grey rows of the part that shows, and under the time of each of those rows: "Closed" under Marketplace, "Ended" under Chats. */
  protected readonly doneWord = computed(() => (this.chat.part() === 'market' ? this.t().common.closed : this.t().chat.ended));
  /** The conversation that is open, by the address; null while none is. */
  private readonly openId = computed(() => /^\/chat\/([0-9a-f]{64})/.exec(this.url())?.[1] ?? null);
  /** The conversation for which the list's part was last set (the effect in the constructor): once for each conversation that opens, so a person can still look at the other part while a conversation is open beside the list. */
  private partSetFor: string | null = null;
  /** The panel that holds the rows, which scrolls. */
  private readonly panel = viewChild('panel', { read: ElementRef });
  protected readonly requestCount = computed(() => {
    const answer = this.session.chatRooms();
    return answer ? answer.invites.length + answer.joinRequests.length : 0;
  });
  protected readonly requestLine = computed(() => {
    const answer = this.session.chatRooms();
    return answer ? this.t().chat.requestLine(answer.invites.length, answer.joinRequests.length) : '';
  });
  protected readonly error = signal<string | null>(null);
  /** The newest messages of the rooms that this page has opened for its rows, and for a trader's room what the pinned card posted (RoomPreviews in chat.service). */
  protected readonly opened = signal<RoomPreviews>(NO_PREVIEWS);

  constructor() {
    void this.chat.refreshNews().then((res) => {
      if (!res.ok) this.error.set(`/list-chat-rooms: ${reasonOf(res)}`);
    });
    effect(() => {
      const rooms = this.session.chatRooms()?.rooms ?? [];
      untracked(() => void this.openPreviews(rooms));
    });
    // The part that the list starts with, chosen once in a tab, when the page first has the chat list: Marketplace for a person whose chats are all marketplace chats, who would read "No chats yet." under Chats; Chats for everybody else.
    effect(() => {
      const rooms = this.session.chatRooms()?.rooms;
      if (!rooms || this.chat.partChosen) return;
      this.chat.partChosen = true;
      if (rooms.length > 0 && rooms.every((room) => this.chat.isMarketChat(room))) untracked(() => this.chat.part.set('market'));
    });
    // The two parts are drawn in the one panel, which keeps the depth that a person scrolled to: a part that comes to show starts at its top.
    effect(() => {
      this.chat.part();
      const panel = this.panel();
      if (panel) panel.nativeElement.scrollTop = 0;
    });
    // A conversation opened, from this list or from anywhere else in the wallet: the list shows the part that holds it, once the chat list has the room.
    effect(() => {
      const id = this.openId();
      const rooms = this.session.chatRooms()?.rooms;
      if (id === null) {
        this.partSetFor = null;
        return;
      }
      if (id === this.partSetFor || !rooms) return;
      const room = rooms.find((r) => r.chatRoomId === id);
      if (!room) return;
      this.partSetFor = id;
      untracked(() => this.chat.part.set(this.chat.partOf(room)));
    });
  }

  /** The second line of a room's row: the newest message as one line (chat.service's preview), and for a marketplace chat whose listing's owner is not in the chat the line that says so. While a video call is running in the room, the words "Video call" stand there, with Join at the row's right. */
  protected lineOf(room: RoomItem): string {
    if (room.call) return this.t().call.inList;
    const gone = this.chat.ownerGone(room);
    return gone ? this.t().chatRoom.notHere(gone.username) : this.chat.preview(room, this.opened());
  }

  /** Join, in the row of a chat in which a video call is running: the page of that call opens, in the place of the conversation that a tap on the row opens. */
  protected joinCall(event: Event, room: RoomItem): void {
    event.preventDefault();
    event.stopPropagation();
    void this.router.navigate(['/call', room.chatRoomId]);
  }

  /** Opens the newest message of each room whose preview this page does not hold yet (chat.service's openPreviews), and adds what was opened to what the page holds. */
  private async openPreviews(rooms: RoomItem[]): Promise<void> {
    const more = await this.chat.openPreviews(rooms, this.opened());
    if (more) this.opened.update((held) => withPreviews(held, more));
  }
}
