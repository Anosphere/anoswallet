import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { Router, RouterLink } from '@angular/router';
import { accountNames } from '../account-names';
import { AvatarComponent } from '../components/avatar.component';
import { RoomPictureComponent } from '../components/room-picture.component';
import { askSpendingReminder } from '../components/spending-reminder.component';
import { HOME_LISTS_WAIT_MS, HOME_LIST_LINES, HOME_LIST_RETRIES, NOTIFICATIONS_PAGE } from '../constants';
import { notificationGroupOf, notificationIconOf, notificationLabel, notificationWhen } from '../notifications';
import { AnosApiService, FundProposalItem } from '../services/anos-api.service';
import { BalancesService } from '../services/balances.service';
import { ChatService, NO_PREVIEWS, RoomPreviews, withPreviews } from '../services/chat.service';
import { EventsService } from '../services/events.service';
import { JoyService } from '../services/joy.service';
import { LanguageService } from '../services/language.service';
import { LiveStatusService } from '../services/live-status.service';
import { liveMinutes } from '../services/live.service';
import { reasonOf } from '../services/log.service';
import { AnoBoxPostItem, MasterpodApiService, RoomItem } from '../services/masterpod-api.service';
import { NavigationService, anoBoxCount } from '../services/navigation.service';
import { NotificationItem, SessionService } from '../services/session.service';
import { SettingsService } from '../services/settings.service';
import { SiteKeysService } from '../services/site-keys.service';
import { SpendingReminderService } from '../services/spending-reminder.service';

/** A business pod's license has a line under Things to do while fewer than this many days are left of it (wallet spec 15). */
const LICENSE_SOON_DAYS = 14;

/** A day in milliseconds. */
const DAY_MS = 86_400_000;

/** A post's line in Home's anoBox list holds this many characters of the post's text at the most; the screen shows fewer, cut with "…". */
const POST_LINE_CHARS = 200;

/** One line of Things to do: where it goes, its icon and its words. */
interface TodoLine {
  path: string;
  icon: string;
  words: string;
}

/**
 * The lines of Home's anoBox list as Home last read them, and for which
 * pod (wallet spec 18.2): kept in the page's memory alone, as the anoBox
 * page keeps which list was open. Home is made anew each time it is
 * opened. With these it draws the lines of the last time at once, while
 * its read is on its way, so the lists under them do not jump. Only the
 * pod that left them takes them up. `fresh` is how many of them were new
 * at that read, lowered when the status's number fell below it while
 * Home was open. `marks` is how many answers of a mark of the anoBox the
 * wallet had counted when that read was asked (session.anoBoxMarks; none
 * came while it was on its way, or the answer would have been dropped):
 * when one came since, the anoBox page was opened, and none of the kept
 * lines is new. Since the personal sites (wallet spec 19) a line can be a
 * post of a personal site, which comes encrypted: the kept posts are the
 * posts as Home drew them, with such a post's text opened. They lie in
 * the page's memory, where the keys that open them lie too
 * (site-keys.service). When the session ends or another pod unlocks in
 * this tab, with or without a new load of the page, that service zeroes
 * its keys and runs dropKept below, so both are gone together.
 */
let kept: { anopodId: string; posts: AnoBoxPostItem[]; fresh: number; marks: number } | null = null;

/** Drops the kept lines. Home hands this to site-keys.service (whenDropped), which runs it when the keys are dropped. */
function dropKept(): void {
  kept = null;
}

/**
 * Home (wallet spec 8.2 and, since the Home screen's change, section 18),
 * at /home, where an unlock lands once setup is complete; no outer card,
 * the pieces sit on the page. From the top: the greeting with the avatar
 * (8.6) and the first name, the username when it is empty; "Things to
 * do", a short list of links, hidden when none applies, "Protect your
 * passkey" among them on an Android phone while the recorded answer is
 * skipped (2026-11-07); three short lists of what is new, the anoBox,
 * Chat and Notifications, each with HOME_LIST_LINES lines at the most and
 * a heading that is a link to its own page and carries the number that
 * the menu's entry carries; and the tiles, one per side-panel entry
 * except Home itself and Log, drawn from navigation.service so the two
 * cannot drift apart, Chat, the anoBox and Notifications carrying their
 * numbers. The three lists and the tiles are drawn together, once the
 * lists have what they first draw, and after HOME_LISTS_WAIT_MS at the
 * latest: so that nothing moves under a finger while the lists fill, one
 * after the other, right after a login. Until then one word, "Loading",
 * stands in their place. A pod whose setup is not complete has no lists,
 * and its tiles are drawn at once.
 *
 * An event that this pod made or is coming to (the plan is
 * forclaude/events-plan-1.md) has a line under Things to do from one hour
 * before its time on: "English practice begins in 40 minutes", then
 * "English practice is about to begin" until its creator begins it, and
 * "English practice is happening now" while its video call runs. The
 * line leads to the event room, and it goes when the event is over. The
 * tile Events carries a dot for as long. Both are worked out from the
 * chat list in memory by this device's clock (events.service's near), so
 * Home asks nothing for them.
 *
 * Home shows no anos: the balance card is on the Wallet page
 * (balance-card.component). Home reads the balances from a validator in
 * two cases only, each time once and quietly. While a fund proposal is
 * open: the line "A fund proposal is open for your vote" goes by the
 * guardian votes of the pod's accounts (guardianVotes in a balance
 * entry). And for the spending account reminder, at the first opening of
 * Home after a login and at most once in 24 hours for an anoPod: Home
 * reads the wallet settings each time it opens (/get-wallet-settings,
 * quiet), which hold the reminder's switch and the time of the last such
 * read, and then asks spending-reminder.service for its look. When the
 * pod's spending accounts hold more than the limit of /api/config that
 * is free to send, the reminder's box comes up over Home
 * (spending-reminder.component), with three buttons and one link: to the
 * Wallet page, to Joy with a question put into her message box, "Not
 * now", and to the Reminders page, where the reminder is turned off.
 *
 * The three lists. The anoBox: the newest posts of the pod's anoBox, one
 * line each, the business's picture and name, the start of the text and
 * the time; a post that arrived since the pod last opened its anoBox is
 * bold with a dot. They are the one read that Home did not make before:
 * /list-anobox with `limit` HOME_LIST_LINES, quietly, when Home opens,
 * and again each time the status, which the shell reads every 5 seconds,
 * says that the number of new posts has changed while Home is on the
 * screen: a number that rose is a post that arrived, and one that fell
 * means that the anoBox was seen on another device, or that a new post
 * is gone from it. A read that got no answer, or an error of a server,
 * is made again when the shell has next read the status,
 * HOME_LIST_RETRIES times at the most. No timer asks for them. The read
 * marks nothing: the number goes when the anoBox page is opened. A post
 * of a personal site (wallet spec 19) comes encrypted, with this pod's
 * wrapped copy of the site's secret beside it; site-keys.service opens
 * its text right after the answer came, and the line shows the person's
 * picture and name and the start of that text.
 * Chat: the chats with unread messages, the newest first, each as the
 * Chat page's row (chat.service's preview, over the messages that Home
 * has opened for its rows), without the Chat page's marks of a
 * marketplace chat: the word "Closed" with its grey, and the line for a
 * listing's owner who is not in the chat. Notifications: the newest
 * notifications, each as the Notifications page's row, an unread one bold
 * with a dot. Both are drawn from the lists that the wallet holds in
 * memory and that the shell's read of every 5 seconds keeps, so Home asks
 * nothing for them, with one exception: in the first seconds after a
 * login the wallet has neither list yet, and for each of the two that it
 * does not have, Home makes that list's first read itself, when the
 * pod's setup is complete, as the Chat page and the Notifications page
 * do. A line leads to where its thing stands: a post's to the anoBox, a
 * chat's to that chat, a notification's to the Notifications page. Home
 * marks nothing read. The pictures at the left of a line are read as
 * every face and every room's mark is (avatar.component,
 * room-picture.component).
 *
 * On open the accounts are listed (/list-anos-accounts, quiet) into the
 * session, for the lines "Open your first anos account" and "Finish
 * creating". Beside them the open DAO proposals are listed (quiet) for
 * the line "2 proposals open for your vote" (2026-11-08), and the open
 * fund proposal (/list-fund-proposals, quiet) for the line "A fund
 * proposal is open for your vote", shown while one of the pod's guardian
 * accounts can still vote on it.
 */
@Component({
  selector: 'app-home-page',
  imports: [RouterLink, MatButtonModule, MatListModule, MatIconModule, AvatarComponent, RoomPictureComponent],
  template: `
    <div class="greeting">
      <app-avatar [anopodId]="session.anopodId() ?? ''" [username]="session.username()" [size]="56" />
      <h2>{{ t().home.hello(session.firstName() || session.username()) }}</h2>
    </div>
    @if (listError(); as text) {
      <p class="error">{{ text }}</p>
    }
    @if (todo().length > 0) {
      <h3>{{ t().home.todoTitle }}</h3>
      <mat-nav-list>
        @for (line of todo(); track $index) {
          <a mat-list-item [routerLink]="line.path">
            <mat-icon matListItemIcon>{{ line.icon }}</mat-icon>
            <span matListItemTitle>{{ line.words }}</span>
          </a>
        }
      </mat-nav-list>
    }
    @if (session.setupComplete() && !shown()) {
      <p class="muted waiting">{{ t().common.loading }}</p>
    } @else {
      @if (session.setupComplete()) {
        <div class="news">
          <section class="list anobox">
            <a class="head" routerLink="/anobox">
              <h3>{{ t().nav.anobox }}</h3>
              @if (session.anoBoxNew() > 0) {
                <span class="count">{{ anoBoxNumber() }}</span>
              }
              <span class="all">{{ t().home.seeAll }}</span>
            </a>
            @if (postsError(); as text) {
              <p class="error note">{{ text }}</p>
            }
            @for (post of posts(); track post.postId; let i = $index) {
              <a class="row" [class.fresh]="i < freshPosts()" routerLink="/anobox">
                <app-avatar [anopodId]="post.site.anopodId" [username]="post.site.username" [size]="40" />
                <span class="texts">
                  <span class="title">{{ post.site.name }}</span>
                  <span class="line">{{ postLine(post) }}</span>
                </span>
                <span class="meta">
                  <span class="when">{{ postWhen(post.createdAt) }}</span>
                  @if (i < freshPosts()) {
                    <span class="dot"></span>
                  }
                </span>
              </a>
            } @empty {
              @if (postsRead()) {
                <p class="muted note">{{ t().anobox.none }}</p>
                <a mat-stroked-button class="more" routerLink="/sites">{{ t().anobox.toSites }}</a>
              } @else if (!postsError()) {
                <p class="muted note">{{ t().common.loading }}</p>
              }
            }
          </section>
          <section class="list chats">
            <a class="head" routerLink="/chat">
              <h3>{{ t().nav.chat }}</h3>
              @if (session.unreadRoomCount() > 0) {
                <span class="count">{{ session.unreadRoomCount() }}</span>
              }
              <span class="all">{{ t().home.seeAll }}</span>
            </a>
            @for (room of unreadChats(); track room.chatRoomId) {
              <a class="row fresh" [routerLink]="['/chat', room.chatRoomId]">
                @if (chat.otherPerson(room); as other) {
                  <app-avatar [anopodId]="other.anopodId" [username]="other.username" [size]="40" />
                } @else {
                  <app-room-picture [chatRoomId]="room.chatRoomId" [pictureAt]="room.pictureAt" [icon]="chat.icon(room)" [size]="40" />
                }
                <span class="texts">
                  <span class="title">{{ chat.title(room) }}</span>
                  <span class="line">{{ chat.preview(room, opened()) }}</span>
                </span>
                <span class="meta">
                  <span class="when">{{ chat.shortWhen(chat.activityAt(room)) }}</span>
                  <span class="dot"></span>
                </span>
              </a>
            } @empty {
              <p class="muted note">{{ session.chatRooms() === null ? t().common.loading : t().home.noUnreadChats }}</p>
            }
          </section>
          <section class="list notifications">
            <a class="head" routerLink="/notifications">
              <h3>{{ t().nav.notifications }}</h3>
              @if (session.unread() > 0) {
                <span class="count">{{ session.unread() }}</span>
              }
              <span class="all">{{ t().home.seeAll }}</span>
            </a>
            @for (n of newestNotifications(); track n.notificationNumber; let i = $index) {
              <a class="row top" [class.fresh]="unreadRow(n, i)" routerLink="/notifications">
                <span class="disc" [class.alarm]="groupOf(n.kind) === 'security'"><mat-icon>{{ iconOf(n.kind) }}</mat-icon></span>
                <span class="texts">
                  <span class="title whole">{{ label(n) }}</span>
                  <span class="when">{{ when(n.createdAt) }}</span>
                </span>
                @if (unreadRow(n, i)) {
                  <span class="dot"></span>
                }
              </a>
            } @empty {
              <p class="muted note">{{ session.notifications() === null ? t().common.loading : t().notifications.none }}</p>
            }
          </section>
        </div>
      }
      <div class="tiles">
        @for (tile of tiles(); track tile.path) {
          <a class="tile" [routerLink]="tile.path">
            @if (tile.badge) {
              <span class="badge">{{ tile.badge }}</span>
            } @else if (tile.dot) {
              <span class="badge mark" [attr.aria-label]="t().events.dot"></span>
            }
            <mat-icon>{{ tile.icon }}</mat-icon>
            <span class="label">{{ tile.label }}</span>
          </a>
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .greeting { display: flex; align-items: center; gap: 16px; margin: 8px 0 16px; }
    .greeting h2 { margin: 0; font-size: 24px; font-weight: 500; line-height: 1.3; min-width: 0; overflow-wrap: anywhere; }
    h3 { margin: 24px 0 4px; }
    .error { color: var(--mat-sys-error); }
    a[mat-list-item] { height: auto; min-height: 48px; }
    a[mat-list-item] [matListItemTitle] { white-space: normal; }
    .waiting { margin: 24px 0 0; }
    .news { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 12px; margin-top: 24px; }
    .list { flex: 1 1 280px; min-width: 0; padding-bottom: 4px; border: 1px solid var(--mat-sys-outline-variant); border-radius: 16px; overflow: hidden; background: var(--mat-sys-surface); }
    .head { display: flex; align-items: center; gap: 8px; padding: 12px 16px 8px; color: inherit; text-decoration: none; }
    .head h3 { margin: 0; font-size: 16px; font-weight: 500; }
    .all { margin-left: auto; font-size: 13px; color: var(--mat-sys-primary); }
    .row { display: flex; align-items: center; gap: 12px; padding: 8px 16px; color: inherit; text-decoration: none; }
    .row.top { align-items: flex-start; }
    .row.top > .dot { margin-top: 6px; }
    .head:hover, .row:hover { background: var(--mat-sys-surface-container); }
    .head:focus-visible, .row:focus-visible { outline-offset: -2px; }
    .disc { width: 40px; height: 40px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: var(--mat-sys-surface-container-high); color: var(--mat-sys-on-surface-variant); flex: none; }
    .disc.alarm { background: var(--mat-sys-error-container); color: var(--mat-sys-on-error-container); }
    .texts { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .title { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .title.whole { font-weight: 400; white-space: normal; overflow-wrap: break-word; }
    .line { font-size: 13px; color: var(--mat-sys-on-surface-variant); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .meta { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; flex: none; align-self: flex-start; margin-top: 4px; }
    .when { font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--mat-sys-primary); flex: none; }
    .row.fresh .title { font-weight: 700; }
    .row.fresh .line { color: var(--mat-sys-on-surface); }
    .note { margin: 0; padding: 4px 16px 12px; }
    .more { margin: 0 16px 12px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; margin-top: 24px; }
    .tile { position: relative; aspect-ratio: 1; border-radius: 16px; background: var(--mat-sys-surface-container); color: var(--mat-sys-on-surface); text-decoration: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; }
    .tile mat-icon { font-size: 36px; width: 36px; height: 36px; color: var(--mat-sys-primary); }
    .label { font-weight: 500; }
    .badge, .count { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; background: var(--mat-sys-primary); color: var(--mat-sys-on-primary); font-size: 12px; font-weight: 500; display: inline-flex; align-items: center; justify-content: center; }
    .badge { position: absolute; top: 12px; right: 12px; }
    /* The dot of the tile Events, in the place of a count. */
    .badge.mark { min-width: 0; width: 10px; height: 10px; padding: 0; border-radius: 50%; }
  `,
})
export class HomePage {
  protected readonly session = inject(SessionService);
  private readonly liveStatus = inject(LiveStatusService);
  private readonly navigation = inject(NavigationService);
  private readonly balances = inject(BalancesService);
  private readonly masterpod = inject(MasterpodApiService);
  private readonly anos = inject(AnosApiService);
  private readonly settings = inject(SettingsService);
  private readonly reminder = inject(SpendingReminderService);
  private readonly joy = inject(JoyService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly siteKeys = inject(SiteKeysService);
  private readonly events = inject(EventsService);
  protected readonly chat = inject(ChatService);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  protected readonly groupOf = notificationGroupOf;
  protected readonly iconOf = notificationIconOf;

  protected readonly listError = signal<string | null>(null);
  /** True once /list-anos-accounts answered, so "Open your first anos account" waits for the list. */
  private readonly accountsLoaded = signal(false);
  /** The open DAO proposals this pod has votes in and has not voted on, from a quiet read of the open list when Home opens (wallet spec 8.2, DAO); 0 when the read was refused, since the line is a convenience. */
  private readonly openVotes = signal(0);
  /** The open fund proposal, from a quiet read of /list-fund-proposals when Home opens (wallet spec 8.2, Guardians); null when none is open or the read was refused, since the line is a convenience. */
  private readonly openFund = signal<FundProposalItem | null>(null);
  /** An Android phone, where the passkey is usually kept by Google: the Protect your passkey line shows while the recorded answer is skipped (wallet spec 8.2). */
  private readonly android = /Android/.test(navigator.userAgent);

  /** The lines of the anoBox list: the newest posts of the pod's anoBox as Home last read them, HOME_LIST_LINES at the most. */
  protected readonly posts = signal<AnoBoxPostItem[]>([]);
  /** How many of those lines were new at that read: the posts above the mark that the read's answer carried. It is lowered when the status's number falls below it: then fewer are new. */
  private readonly freshAtRead = signal(0);
  /** A read of the lines has come back, this time or the time before (`kept`): only then can the list say that the anoBox is empty. */
  protected readonly postsRead = signal(false);
  /** The reason of a read of the lines that failed, in red in the list, until a read comes back. */
  protected readonly postsError = signal<string | null>(null);
  /** The reads of the lines counted, and the number of the newest read whose good answer was taken: an answer is dropped when a newer read's lines stand already. */
  private reads = 0;
  private taken = 0;
  /** The newest read of the lines got no answer, or an error of a server: it is made again when the shell has next read the status. And how many times in a row that was done: HOME_LIST_RETRIES at the most. */
  private owed = false;
  private resends = 0;
  /** The status's number of new posts as the effect below last saw it; -1 until it has run with a finished setup, so the first run reads. */
  private newSeen = -1;
  /** Home was left: an answer for the anoBox's lines or for a chat's preview that comes afterwards changes nothing, the balances are not read, and the box of the spending account reminder is not opened. */
  private left = false;
  /** The newest messages of the chats on the Chat list that this page has opened for its rows (RoomPreviews in chat.service), kept for as long as Home is open, as the Chat page keeps its own. */
  protected readonly opened = signal<RoomPreviews>(NO_PREVIEWS);
  /** True once the three lists have what they first draw: the wallet holds its chat list and its notifications, and the read of the anoBox's lines has answered, or the lines of the last time stand. */
  private readonly listsKnown = computed(() => this.session.chatRooms() !== null && this.session.notifications() !== null && (this.postsRead() || this.postsError() !== null));
  /** The three lists and the tiles are drawn: from the moment the lists have what they first draw, or HOME_LISTS_WAIT_MS after Home was opened, whichever comes first. It never goes back. */
  protected readonly shown = signal(false);

  /** The number in the anoBox list's heading, as the menu draws it: itself, or "99+". */
  protected readonly anoBoxNumber = computed(() => anoBoxCount(this.session.anoBoxNew()));
  /** How many lines at the top of the anoBox list are bold with a dot. The new posts are the newest ones, so it is a number: as many as were new at Home's read, and no more than the status says are new now. So the dots go at once when the status's number falls, before the read that the change starts has answered. */
  protected readonly freshPosts = computed(() => Math.min(this.freshAtRead(), this.session.anoBoxNew()));
  /** The chats with unread messages, the newest first, HOME_LIST_LINES at the most. It also reads the day (chat.today): a row's time is worded by today's date, so the rows are drawn again when the day changes. */
  protected readonly unreadChats = computed(() => {
    this.chat.today();
    return this.chat.sorted(this.session.unreadRooms()).slice(0, HOME_LIST_LINES);
  });
  /** The newest notifications of the list in memory, HOME_LIST_LINES at the most. */
  protected readonly newestNotifications = computed(() => (this.session.notifications() ?? []).slice(0, HOME_LIST_LINES));

  /** True while a fund proposal is open for the vote and one of the pod's accounts with guardian votes (its balance entry's guardianVotes, from the read of the balances that Home makes while a fund proposal is open) neither proposed it nor voted on it. */
  private readonly openFundVote = computed(() => {
    const p = this.openFund();
    if (!p || p.status !== 'open') return false;
    const entries = this.balances.byAccount();
    return this.session.accounts().some((a) => (entries[a.accountId]?.guardianVotes ?? 0) >= 1 && a.accountId !== p.guardianId && !p.votes.some((v) => v.guardianId === a.accountId));
  });

  /** The tiles: the side panel's entries except Home itself and Log. */
  protected readonly tiles = computed(() => this.navigation.items().filter((i) => i.path !== '/home' && i.path !== '/log'));

  /** The Things to do lines, in the plan's order, each only when it applies; a lost account (its keyBlob does not open, 2026-11-08) gets no line. For a business pod the first line is its license (wallet spec 15): "Pay your business license" while the pod is not paid, and how many whole days are left once fewer than LICENSE_SOON_DAYS are; both lead to the License page. They are read from the status, which the shell reads every five seconds; no request is made for them. Until the Home screen's change (wallet spec 18.1) three more lines stood here, "3 unread chats", "3 new posts in your anoBox" and "4 unread notifications": the three lists under Things to do carry those numbers in their headings now. The line of the chat requests stays: a request waits for an answer. */
  protected readonly todo = computed((): TodoLine[] => {
    const home = this.t().home;
    const lines: TodoLine[] = [];
    // An event that this pod made or is coming to and that is about to begin or is running: its line comes first, and leads to the event room.
    for (const near of this.events.near()) {
      const name = near.room.event?.name ?? '';
      const words = near.minutes === null ? home.eventNow(name) : near.minutes === 0 ? home.eventDue(name) : home.eventSoon(name, near.minutes);
      lines.push({ path: `/chat/${near.room.chatRoomId}`, icon: 'event', words });
    }
    const status = this.session.status();
    const business = this.session.business();
    if (business?.active === false) {
      lines.push({ path: '/license', icon: 'card_membership', words: home.payLicense });
    } else if (business?.active && business.paidUntil) {
      const left = Date.parse(business.paidUntil) - Date.now();
      if (left < LICENSE_SOON_DAYS * DAY_MS) lines.push({ path: '/license', icon: 'card_membership', words: home.licenseEnds(Math.max(Math.floor(left / DAY_MS), 0)) });
    }
    if (status?.bucketOneImages === 0) lines.push({ path: '/account/recovery/selfie', icon: 'photo_camera', words: home.addSelfie });
    if (status && (status.bucketTwoImages === 0 || status.bucketTwoInfos < 3)) {
      lines.push({ path: '/account/recovery/details', icon: 'badge', words: home.addDetails });
    }
    if (this.android && this.settings.settings()?.protect === 'skipped') lines.push({ path: '/account/protect', icon: 'security', words: home.protectPasskey });
    const accounts = this.session.accounts();
    if (this.accountsLoaded() && accounts.length === 0) lines.push({ path: '/wallet', icon: 'account_balance_wallet', words: home.openFirst });
    const names = accountNames(accounts, this.t().accountKinds);
    for (const account of accounts) {
      if (!account.submittedAt && !this.balances.isLost(account.accountId)) lines.push({ path: '/wallet', icon: 'error', words: home.finishCreating(names.get(account.accountId) ?? '') });
    }
    const rooms = this.session.chatRooms();
    const requests = rooms ? rooms.invites.length + rooms.joinRequests.length : 0;
    if (requests > 0) lines.push({ path: '/chat/requests', icon: 'mail', words: home.chatRequests(requests) });
    const openVotes = this.openVotes();
    if (openVotes > 0) lines.push({ path: '/dao', icon: 'how_to_vote', words: home.openVotes(openVotes) });
    if (this.openFundVote()) lines.push({ path: '/dao/guardians', icon: 'shield', words: home.openFundVote });
    return lines;
  });

  constructor() {
    this.siteKeys.whenDropped(dropKept);
    const anopodId = this.session.anopodId();
    if (kept !== null && kept.anopodId === anopodId) {
      this.posts.set(kept.posts);
      this.freshAtRead.set(kept.marks === this.session.anoBoxMarks ? kept.fresh : 0);
      this.postsRead.set(true);
    }
    // The lists and the tiles are drawn together (the class comment says why). At an opening after the first one of a login the wallet holds its two lists, so with the lines of the last time the lists have what they first draw at once.
    if (this.listsKnown()) this.shown.set(true);
    effect(() => {
      if (this.listsKnown()) untracked(() => this.shown.set(true));
    });
    const wait = setTimeout(() => this.shown.set(true), HOME_LISTS_WAIT_MS);
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
      clearTimeout(wait);
    });
    void this.load();
    // The chats and the notifications are drawn from the lists in memory, which the shell's read of every 5 seconds keeps. In the first seconds after a login the wallet has neither yet. For each of the two that it does not have, Home makes that list's first read itself, as the Chat page and the Notifications page do, so that its lists do not wait for the shell.
    if (this.session.setupComplete()) {
      if (this.session.chatRooms() === null) void this.chat.readFirstRooms();
      if (this.session.notifications() === null) void this.readFirstNotifications();
    }
    // The anoBox's lines (wallet spec 18.2): read when Home opens, and again each time the status's number of new posts has changed. A number that fell also lowers at once how many lines are bold: no more of them are new than the number says. The effect runs at every status that the shell puts into the session, which it does only when the masterpod answered: a read of the lines that is owed is made again then.
    effect(() => {
      const ready = this.session.setupComplete();
      const now = this.session.anoBoxNew();
      this.session.status();
      untracked(() => {
        if (!ready) return;
        if (now < this.freshAtRead()) {
          this.freshAtRead.set(now);
          if (kept !== null && kept.anopodId === this.session.anopodId()) kept.fresh = now;
        }
        if (now !== this.newSeen) {
          this.newSeen = now;
          void this.readPosts();
        } else if (this.owed && this.resends < HOME_LIST_RETRIES) {
          this.resends += 1;
          void this.readPosts();
        }
      });
    });
    // The one-line preview of each chat on the list: the newest message of each room whose preview Home does not hold yet is opened, as the Chat page does it for its rows.
    effect(() => {
      const rooms = this.unreadChats();
      untracked(() => void this.openPreviews(rooms));
    });
  }

  /** Opens the newest message of each of `rooms` whose preview Home does not hold yet (chat.service's openPreviews), and adds what was opened to what Home holds. */
  private async openPreviews(rooms: RoomItem[]): Promise<void> {
    const more = await this.chat.openPreviews(rooms, this.opened());
    if (more && !this.left) this.opened.update((held) => withPreviews(held, more));
  }

  /** A post as one line: the start of its text, POST_LINE_CHARS characters at the most, with every run of blanks and line ends as one blank; or, for a post of pictures alone, how many pictures it has, and for a post of a video alone the one word for a video. A post of a personal site that this wallet could not open (wallet spec 19) reads as a chat's message that cannot be read does. The post of a live stream that runs reads "Live now", and one that has ended and has no words reads for how long it was live (the plan is forclaude/live-streams-plan-1.md). */
  protected postLine(post: AnoBoxPostItem): string {
    if (post.liveStream && post.liveStream.endedAt === null && this.stillLive(post.liveStream.liveStreamId)) return this.t().live.liveNow;
    if (post.unreadable) return this.t().chat.cannotRead;
    const text = post.body.replace(/\s+/g, ' ').trim();
    if (text) return startOf(text, POST_LINE_CHARS);
    // The post of a live stream that has no words: for how long it was live, or that it has ended when the list does not know its end yet.
    if (post.liveStream) return post.liveStream.endedAt === null ? this.t().live.thisEnded : this.t().live.wasLive(liveMinutes(post.liveStream.startedAt, post.liveStream.endedAt));
    if (post.video) return this.t().home.postVideo;
    return post.pictures.length > 0 ? this.t().home.postPictures(post.pictures.length) : '';
  }

  /** True while the status request that the shell sends every five seconds names the live stream among the running ones of this pod's anoBox, and until the first such answer of the session has come: the list of this page is read when the page opens, and a live stream can end afterwards. */
  private stillLive(liveStreamId: string): boolean {
    return !this.liveStatus.answered() || this.liveStatus.live().some((one) => one.liveStreamId === liveStreamId);
  }

  /** A post's time, as the chat list words a time (chat.service's shortWhen): today the time, then "Yesterday", the weekday, the date. It reads the day (chat.today), so the words are drawn again when the day changes. */
  protected postWhen(iso: string): string {
    this.chat.today();
    return this.chat.shortWhen(iso);
  }

  /** Whether a row of the Notifications list is bold with a dot: the row is unread as the wallet holds it, and it is one of the list's first `session.unread()` rows. The unread notifications are the newest ones, since a mark takes everything up to a number. A row that was marked read on another device is not sent again, and stays unread in the wallet's memory until nothing is unread; the masterpod's count says how many rows are unread in truth. */
  protected unreadRow(n: NotificationItem, index: number): boolean {
    return !n.read && index < this.session.unread();
  }

  /** A notification's sentence, from the dictionary (notificationLabel in ../notifications). A row about an event names the event, from the event room in the chat list. */
  protected label(row: NotificationItem): string {
    return notificationLabel(row, this.t().notifications, (eventId) => this.events.nameOf(eventId));
  }

  /** The time under a notification's sentence, as the Notifications page words it (notificationWhen in ../notifications). It reads the clock's minute (session.minute), so the words are drawn again each minute and at midnight. */
  protected when(iso: string): string {
    this.session.minute();
    return notificationWhen(iso, this.t().notifications, (day) => this.chat.shortWhen(day));
  }

  /**
   * The lines of the anoBox list (wallet spec 18.2): /list-anobox with
   * `limit` HOME_LIST_LINES, quietly. The answer's `seenSeq` says which of
   * the posts are new: the ones with a higher number. Nothing is marked
   * by it. An answer is dropped after Home was left, for another pod than
   * the one that asked, and when a newer read's lines stand already. It
   * is also dropped, and the lines are read again, when the answer of a
   * mark of the anoBox came while the read was on its way: the masterpod
   * may have worked this answer out before the mark, with `seenSeq` as it
   * was. For the same reason the shell keeps the wallet's own number in
   * a status that a mark of the anoBox overtook (app.ts). The
   * reason of a read that failed shows in the list, in red, while that
   * read is the newest one; the lines stay as they were. When it got no
   * answer at all, or an error of a server, it is owed: the effect above
   * makes it again when the shell has next read the status,
   * HOME_LIST_RETRIES times in a row at the most. A read that the
   * masterpod refused is not made again by itself. After that the next
   * change of the number or the next opening of Home reads anew.
   */
  private async readPosts(): Promise<void> {
    const read = ++this.reads;
    const me = this.session.anopodId();
    const marks = this.session.anoBoxMarks;
    this.owed = false;
    const res = await this.masterpod.listAnoBox({ limit: HOME_LIST_LINES }, true);
    // The texts of the personal sites' posts are opened here, as a part of the answer's coming (wallet spec 19): every check of the answer below holds for the opened posts too. They are opened into copies, and the answer itself stays as it came (site-keys.service says why).
    const opened = res.ok ? await this.siteKeys.openPosts(res.body.posts, (post) => post.site.anopodId, res.body.siteKeys) : [];
    if (this.left || me === null || this.session.anopodId() !== me || read < this.taken) return;
    if (!res.ok) {
      if (read === this.reads) {
        this.postsError.set(reasonOf(res));
        this.owed = !(res.status >= 400 && res.status < 500);
      }
      return;
    }
    if (this.session.anoBoxMarks !== marks) {
      if (read === this.reads) void this.readPosts();
      return;
    }
    this.taken = read;
    if (read === this.reads) {
      this.postsError.set(null);
      this.resends = 0;
    }
    const { seenSeq } = res.body;
    const posts = opened;
    const fresh = posts.filter((post) => post.seq > seenSeq).length;
    this.posts.set(posts);
    this.freshAtRead.set(fresh);
    this.postsRead.set(true);
    kept = { anopodId: me, posts, fresh, marks };
  }

  /** The first read of the notifications, by Home itself: only while the wallet has no list yet, in the first seconds after a login, before the shell's read of every 5 seconds has made it. It is the Notifications page's own first read (its readFirst). An answer that comes after the shell's is dropped, and so is one for another pod; a refusal shows nothing, and the shell's next read brings the list. */
  private async readFirstNotifications(): Promise<void> {
    const me = this.session.anopodId();
    const res = await this.masterpod.listNotifications({ limit: NOTIFICATIONS_PAGE }, true);
    if (res.ok && this.session.notifications() === null && this.session.anopodId() === me) this.session.putNotifications(res.body);
  }

  /** The accounts from the masterpod into the session (a refusal shown in red); beside them the open DAO proposals for the open-votes line and the open fund proposal for the fund line (both quiet, a refusal shows nothing). After the accounts the wallet settings are read and the spending account reminder gets its look (readSettings). For the fund line the balances are read only while a fund proposal is open: once, quietly, after the accounts are there. */
  private async load(): Promise<void> {
    this.listError.set(null);
    void this.masterpod.listDaoProposals({ status: 'open', limit: 100 }, true).then((open) => {
      if (open.ok) this.openVotes.set(open.body.proposals.filter((p) => p.yourWeight >= 1 && p.yourVote === null).length);
    });
    const fund = this.anos.listFundProposals({ status: 'open' }, true);
    const res = await this.masterpod.listAnosAccounts(true);
    if (res.ok) {
      this.session.accounts.set(res.body.accounts);
      this.accountsLoaded.set(true);
    } else {
      this.listError.set(`/list-anos-accounts: ${reasonOf(res)}`);
    }
    void this.readSettings(res.ok);
    const open = await fund;
    if (!open.ok) return;
    const proposal = open.body.proposals[0] ?? null;
    this.openFund.set(proposal);
    if (proposal?.status === 'open' && this.session.accounts().length > 0 && !this.left) await this.balances.refresh(true);
  }

  /**
   * The wallet settings, read each time Home opens (/get-wallet-settings,
   * quiet): the line "Protect your passkey" goes by them, and so does the
   * spending account reminder, whose look follows the read when the
   * accounts were listed (spending-reminder.service says when a look is
   * made and how it ends). When the look found more than the limit and
   * Home is still the page on the screen, the reminder's box comes up
   * (spending-reminder.component), and the service is told so in the
   * same moment, which starts the day until the next box. No box is
   * opened over another box. Three of the box's four ways out lead
   * somewhere. "To the Wallet page" opens the Wallet page and nothing
   * more. "Ask Joy" opens the chat with Joy (/joy/chat) with the box's
   * question in her message box, in front of what the box holds, not
   * sent; the question
   * is put in after the page has opened, because Joy's page empties the
   * message box the first time it opens in a login (joy.service, open).
   * "Don't remind me again" opens the Reminders page, where the person
   * unticks the reminder. "Not now" and a step back in the browser close
   * the box and do nothing more.
   */
  private async readSettings(listed: boolean): Promise<void> {
    await this.settings.load();
    if (!listed || this.left) return;
    const found = await this.reminder.look();
    if (found === null || this.left || this.dialog.openDialogs.length > 0) return;
    this.reminder.shown();
    const choice = await askSpendingReminder(this.dialog, found);
    if (choice === 'wallet') {
      this.reminder.toWallet();
      await this.router.navigateByUrl('/wallet');
    } else if (choice === 'joy') {
      await this.router.navigateByUrl('/joy/chat');
      const question = this.t().spendingReminder.joyQuestion;
      this.joy.draft.update((draft) => (draft.trim() === '' ? question : `${question}\n${draft}`));
    } else if (choice === 'reminders') {
      await this.router.navigateByUrl('/account/reminders');
    }
  }
}

/** The first `most` characters of a text; one fewer when that would cut a character that takes two places in a string, as an emoji does. */
function startOf(text: string, most: number): string {
  if (text.length <= most) return text;
  const last = text.charCodeAt(most - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? most - 1 : most);
}
