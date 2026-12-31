import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatChipListboxChange, MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { isBusinessSession } from '../business.match';
import { NOTIFICATIONS_PAGE } from '../constants';
import { NOTIFICATION_GROUPS, NotificationGroup, notificationGroupOf, notificationIconOf, notificationLabel, notificationWhen } from '../notifications';
import { ChatService } from '../services/chat.service';
import { ConfigService } from '../services/config.service';
import { EventsService } from '../services/events.service';
import { LanguageService } from '../services/language.service';
import { reasonOf } from '../services/log.service';
import { MasterpodApiService } from '../services/masterpod-api.service';
import { NotificationItem, SessionService } from '../services/session.service';

/** The six filters over the list: all the rows, or the rows of one group. */
type Group = 'all' | NotificationGroup;

/** The five groups with their kinds. Since the Home screen's change (wallet spec 18) the list itself, each group's icon and the words for a row's time are in ../notifications, which Home's list of the newest notifications shares. */
const GROUPS = NOTIFICATION_GROUPS;

/** The five case kinds of masterpod 13.7: their reference id is a case id, and the row leads to the person's case page (wallet spec 13.4). */
const CASE_KINDS = ['tradeCaseOpened', 'disputeCaseOpened', 'caseScheduled', 'caseDecided', 'caseDismissed'];

/**
 * The notifications page (wallet spec 8.2 and 4.22), with a new look since
 * 2026-11-25 (the plan is forclaude/notifications-page-plan-1.md). A frame
 * of at most 720 pixels: the title, a row of six filters (All, Security,
 * Chat, Cases, Vouching, which reads Approval in a business pod's
 * wallet, and Sites, wallet spec 16.6) that scrolls sideways on a phone,
 * and the rows. A
 * row is a round icon for its group, the kind's sentence whole on as many
 * lines as it needs, and under it the time ("Just now", "5 min ago", "3 h
 * ago", then as the chat list words a day). The whole row is the link for
 * every kind that leads to a page: linkOf, below, says where each leads,
 * the kinds of the sites, of the comments under a post and of a payment
 * on a business's site among them. Eight kinds lead nowhere and are no
 * link: vouchApproved, vouchDeclined, vouched, joinDeclined,
 * recoveryMoveWaiting, recoveryCaseOpened, anocloudtoolRemoved and
 * anocloudtoolDeleted.
 *
 * The page draws the list in memory (session.notifications), which the
 * shell's poll keeps: it asks the masterpod for no rows when it opens,
 * except in the first seconds after a login, while the wallet has no list
 * yet. Opening the page marks everything read: one request,
 * /mark-notifications-read with `upTo`, the list's `seq`, sent when the
 * page opens and when a row arrives while it is open, and never while the
 * unread number is 0. There is no button. The rows that were unread when
 * the page opened and the rows that arrived while it was open keep a dot
 * and a bold sentence for as long as the page is open (`fresh`); the ones
 * at the top stand under "New" and the rest under "Earlier", and with no
 * such row the page has neither heading.
 *
 * A tap on a filter shows the rows of that group that the list in memory
 * holds at once, and the page reads that filter's first page from the
 * masterpod ({ limit, kinds }), which takes their place. The filter's list
 * belongs to the page and is gone when another filter is picked. A row of
 * the group that the shell's poll brings later stands on top of it.
 * "Show older" stands under the list while older rows are left: under All
 * while the list in memory holds fewer rows than the pod has, under a
 * filter while that filter's last read came back full. A tap reads the
 * next 30 below the lowest `seq` the page shows; under All they go to the
 * end of the list in memory.
 */
@Component({
  selector: 'app-notifications-page',
  imports: [NgTemplateOutlet, RouterLink, MatButtonModule, MatChipsModule, MatIconModule],
  template: `
    <section class="page">
      <header class="head">
        <h1>{{ t().notifications.title }}</h1>
      </header>
      <div class="chips">
        <mat-chip-listbox [attr.aria-label]="t().common.filters" [value]="group()" (change)="groupChanged($event)">
          <mat-chip-option value="all">{{ t().common.all }}</mat-chip-option>
          <mat-chip-option value="security">{{ t().notifications.security }}</mat-chip-option>
          <mat-chip-option value="chat">{{ t().nav.chat }}</mat-chip-option>
          <mat-chip-option value="cases">{{ t().nav.cases }}</mat-chip-option>
          <mat-chip-option value="vouching">{{ businessPod() ? t().nav.approval : t().nav.vouching }}</mat-chip-option>
          <mat-chip-option value="sites">{{ t().nav.sites }}</mat-chip-option>
        </mat-chip-listbox>
      </div>
      @if (error(); as text) {
        <p class="error note">{{ text }}</p>
      }
      @if (freshRows().length > 0) {
        <h2 class="part">{{ t().notifications.fresh }}</h2>
      }
      @for (n of freshRows(); track n.notificationNumber) {
        <ng-container *ngTemplateOutlet="row; context: { $implicit: n, fresh: true }" />
      }
      @if (freshRows().length > 0 && earlierRows().length > 0) {
        <h2 class="part">{{ t().notifications.earlier }}</h2>
      }
      @for (n of earlierRows(); track n.notificationNumber) {
        <ng-container *ngTemplateOutlet="row; context: { $implicit: n, fresh: isFresh(n) }" />
      }
      @if (freshRows().length === 0 && earlierRows().length === 0) {
        @if (reading() > 0) {
          <p class="muted note">{{ t().common.loading }}</p>
        } @else if (known()) {
          <p class="muted note">{{ group() === 'all' ? t().notifications.none : t().notifications.noneInGroup }}</p>
        }
      }
      @if (more()) {
        <div class="foot">
          <button mat-button type="button" (click)="older()" [disabled]="olderBusy()">{{ t().notifications.showOlder }}</button>
        </div>
      }
    </section>

    <ng-template #row let-n let-fresh="fresh">
      @if (linkOf(n.kind, n.referenceId); as link) {
        <a class="row" [class.fresh]="fresh" [routerLink]="link">
          <span class="disc" [class.alarm]="groupOf(n.kind) === 'security'"><mat-icon>{{ iconOf(n.kind) }}</mat-icon></span>
          <span class="texts">
            <span class="title">{{ label(n) }}</span>
            <span class="when">{{ when(n.createdAt) }}</span>
          </span>
          @if (fresh) {
            <span class="dot"></span>
          }
        </a>
      } @else {
        <div class="row" [class.fresh]="fresh">
          <span class="disc" [class.alarm]="groupOf(n.kind) === 'security'"><mat-icon>{{ iconOf(n.kind) }}</mat-icon></span>
          <span class="texts">
            <span class="title">{{ label(n) }}</span>
            <span class="when">{{ when(n.createdAt) }}</span>
          </span>
          @if (fresh) {
            <span class="dot"></span>
          }
        </div>
      }
    </ng-template>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .page { border: 1px solid var(--mat-sys-outline-variant); border-radius: 12px; overflow: hidden; background: var(--mat-sys-surface); }
    .head { padding: 12px 16px 4px; }
    h1 { font-size: 1.25rem; font-weight: 500; margin: 0; }
    .chips { display: flex; align-items: center; overflow-x: auto; padding: 4px 16px 8px; scrollbar-width: none; }
    .chips > * { flex: none; }
    .part { font-size: 13px; font-weight: 500; color: var(--mat-sys-on-surface-variant); margin: 0; padding: 12px 16px 4px; }
    .row { display: flex; align-items: flex-start; gap: 12px; padding: 10px 16px; color: inherit; text-decoration: none; }
    a.row:hover { background: var(--mat-sys-surface-container); }
    .disc { width: 40px; height: 40px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: var(--mat-sys-surface-container-high); color: var(--mat-sys-on-surface-variant); flex: none; }
    .disc.alarm { background: var(--mat-sys-error-container); color: var(--mat-sys-on-error-container); }
    .texts { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .title { overflow-wrap: break-word; }
    .when { font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--mat-sys-primary); flex: none; margin-top: 6px; }
    .row.fresh .title { font-weight: 700; }
    .foot { display: flex; justify-content: center; padding: 4px 16px 8px; border-top: 1px solid var(--mat-sys-outline-variant); }
    .note { padding: 8px 16px 16px; margin: 0; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class NotificationsPage {
  protected readonly session = inject(SessionService);
  private readonly api = inject(MasterpodApiService);
  private readonly chat = inject(ChatService);
  private readonly config = inject(ConfigService);
  private readonly events = inject(EventsService);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;
  /** True in a business pod's wallet: its filter reads Approval where a person's reads Vouching, because the moderators approve a business pod and no seed vouches for it (wallet spec 14.4). */
  protected readonly businessPod = computed(() => isBusinessSession(this.session, this.config));

  /** The filter that is on. */
  protected readonly group = signal<Group>('all');
  /** The dots: the ids of the rows that were unread when the page opened and of the rows that arrived while it was open. They keep their dot for this visit and are gone with the page. */
  private readonly fresh = signal<ReadonlySet<string>>(new Set());
  /** The rows of this page's reads for the filter that is on, the highest `seq` first: its first page, with every older page after it. Null until the first answer for that filter has come. */
  private readonly filterRows = signal<NotificationItem[] | null>(null);
  /** The last read for the filter that is on came back full, so older rows of that group may be left. */
  private readonly filterFull = signal(false);
  /** How many of this page's reads of a first page are on their way: the wallet's first page, in the first seconds after a login, or a filter's. */
  protected readonly reading = signal(0);
  /** The read of "Show older" is on its way: the button is off. */
  protected readonly olderBusy = signal(false);
  /** A read of this page that failed, as the red line. */
  protected readonly error = signal<string | null>(null);
  /** The taps on a filter and the reads of a filter's first page, counted, so that an answer which a later one overtook is dropped. */
  private reads = 0;
  /** A mark is on its way. */
  private marking = false;

  /**
   * The rows the page shows, the newest first. Under All: the list in
   * memory. Under a filter: the rows of this page's reads for that filter,
   * and on top of them the rows of the group that the list in memory holds
   * with a `seq` above the highest `seq` of those reads. Those are the rows
   * that the shell's poll has brought since. A row of the list in memory
   * that is at or below that number is on the filter's own list already,
   * or belongs below its first page, so it is not put on top. Until the
   * first answer for the filter has come, and when that answer held no
   * row, every row of the group that the list in memory holds is shown.
   */
  private readonly shown = computed(() => {
    const group = this.group();
    const list = this.session.notifications() ?? [];
    if (group === 'all') return list;
    const ofGroup = list.filter((n) => GROUPS[group].includes(n.kind));
    const rows = this.filterRows();
    if (rows === null || rows.length === 0) return ofGroup;
    const top = rows[0].seq ?? 0;
    return [...ofGroup.filter((n) => (n.seq ?? 0) > top), ...rows];
  });
  /** How many rows at the top of what is shown have a dot: they stand under "New". */
  private readonly top = computed(() => {
    const rows = this.shown();
    const fresh = this.fresh();
    let count = 0;
    while (count < rows.length && fresh.has(rows[count].notificationNumber)) count += 1;
    return count;
  });
  protected readonly freshRows = computed(() => this.shown().slice(0, this.top()));
  /** The rest, under "Earlier". */
  protected readonly earlierRows = computed(() => this.shown().slice(this.top()));
  /** Whether the page knows what there is to show: under All once the wallet has its list, under a filter once the masterpod has answered for that filter. Only then does a page with no row say that there is none. */
  protected readonly known = computed(() => (this.group() === 'all' ? this.session.notifications() !== null : this.filterRows() !== null));
  /** "Show older" stands while older rows are left: under All while the list in memory holds fewer rows than the pod has, under a filter while the last read for it came back full. */
  protected readonly more = computed(() => {
    if (this.group() !== 'all') return this.filterFull();
    const list = this.session.notifications();
    return list !== null && list.length < this.session.notificationsCount();
  });

  constructor() {
    if (this.session.notifications() === null) void this.readFirst();
    // The dots and the marking. Each time the list in memory or the unread
    // number changes while something is unread: the unread rows of the list
    // get their dot, and everything is marked read. That is the page's
    // opening, and a row that arrives while the page is open.
    effect(() => {
      const rows = this.session.notifications();
      if (rows === null || this.session.unread() === 0) return;
      untracked(() => {
        const unread = rows.filter((n) => !n.read).map((n) => n.notificationNumber);
        if (unread.some((id) => !this.fresh().has(id))) this.fresh.update((ids) => new Set([...ids, ...unread]));
        void this.mark();
      });
    });
    // When the wallet reads its first page again because it missed a row,
    // the page with a filter on reads that filter's first page again too.
    // A red line of a read that failed before goes with it: the list is
    // fresh.
    effect(() => {
      this.session.notificationPages();
      untracked(() => {
        this.error.set(null);
        void this.readFilter();
      });
    });
  }

  protected isFresh(n: NotificationItem): boolean {
    return this.fresh().has(n.notificationNumber);
  }

  /** A tap on a filter: the rows of this page's reads for the filter of before are gone, and the new filter's first page is read. A tap on the filter that is on takes it off in Material's list, which then names no filter: that is All, and All is set on in the list again, so a tap on All while it is on leaves it on. */
  protected groupChanged(event: MatChipListboxChange): void {
    const value = event.value as Group | undefined;
    this.group.set(value ?? 'all');
    if (value === undefined) event.source.value = 'all';
    this.filterRows.set(null);
    this.filterFull.set(false);
    this.error.set(null);
    void this.readFilter();
  }

  /** The first read of the notifications, by the page itself: only while the wallet has no list yet, in the first seconds after a login or a page load, before the shell's poll has made it; since the Home screen's change (wallet spec 18.3) Home's own first read can have made it too. An answer that comes after the shell's or after Home's is dropped, a refusal too: nobody waits for it then. */
  private async readFirst(): Promise<void> {
    this.reading.update((n) => n + 1);
    try {
      const res = await this.api.listNotifications({ limit: NOTIFICATIONS_PAGE }, true);
      if (this.session.notifications() !== null) return;
      if (!res.ok) this.error.set(`/list-notifications: ${reasonOf(res)}`);
      else if (this.session.hasSession()) this.session.putNotifications(res.body);
    } finally {
      this.reading.update((n) => n - 1);
    }
  }

  /** The first page of the filter that is on, from the masterpod: its newest 30 rows of the group's kinds. Nothing under All. It changes neither the list in memory nor its numbers. An answer that a later tap or a later read overtook is dropped. */
  private async readFilter(): Promise<void> {
    const read = ++this.reads;
    const group = this.group();
    if (group === 'all') return;
    this.reading.update((n) => n + 1);
    try {
      const res = await this.api.listNotifications({ limit: NOTIFICATIONS_PAGE, kinds: GROUPS[group] }, true);
      if (read !== this.reads) return;
      if (res.ok) {
        // A row above the list's `seq` was written after the shell's last read: it arrived while the page is open, and the shell's next read brings it. It has its dot at once.
        const seq = this.session.notificationsSeq;
        const arrived = seq === null ? [] : res.body.notifications.filter((n) => !n.read && (n.seq ?? 0) > seq).map((n) => n.notificationNumber);
        if (arrived.length > 0) this.fresh.update((ids) => new Set([...ids, ...arrived]));
        this.filterRows.set(res.body.notifications);
        this.filterFull.set(res.body.notifications.length >= NOTIFICATIONS_PAGE);
        this.error.set(null);
      } else {
        this.error.set(`/list-notifications: ${reasonOf(res)}`);
      }
    } finally {
      this.reading.update((n) => n - 1);
    }
  }

  /**
   * "Show older": the next 30 rows below the lowest `seq` the page shows,
   * of the group's kinds under a filter. Under All they go to the end of
   * the list in memory, under a filter to the end of that filter's rows.
   * The answer is put in only while the row it was asked below is still
   * the lowest one, so an answer for a list that was read anew meanwhile,
   * or for another filter, is dropped. Under All its rows are put in as
   * read: an older row that was still unread was marked with the rest when
   * the page opened, or is marked now, so it has no dot. It changes neither
   * the list's `seq` nor its count.
   */
  protected async older(): Promise<void> {
    const group = this.group();
    const before = this.shown().at(-1)?.seq;
    if (this.olderBusy() || before === undefined) return;
    this.olderBusy.set(true);
    this.error.set(null);
    try {
      const res = await this.api.listNotifications(group === 'all' ? { limit: NOTIFICATIONS_PAGE, before } : { limit: NOTIFICATIONS_PAGE, before, kinds: GROUPS[group] }, true);
      if (!res.ok) {
        if (this.group() === group) this.error.set(`/list-notifications: ${reasonOf(res)}`);
        return;
      }
      const rows = res.body.notifications;
      if (group === 'all') {
        const list = this.session.notifications();
        if (list !== null && list.at(-1)?.seq === before) this.session.notifications.set([...list, ...rows.map((n) => (n.read ? n : { ...n, read: true }))]);
      } else if (this.group() === group && this.filterRows()?.at(-1)?.seq === before) {
        this.filterRows.update((held) => [...(held ?? []), ...rows]);
        this.filterFull.set(rows.length >= NOTIFICATIONS_PAGE);
      }
    } finally {
      this.olderBusy.set(false);
    }
  }

  /** Marks everything read: /mark-notifications-read with `upTo`, the list's `seq`. Nothing is sent while the unread number is 0, while the list has no `seq` (a masterpod of before) or while a mark is on its way. After the answer every row of the list up to that number is read. A mark that fails changes nothing: the number stays, and the next change of the list sends it again. */
  private async mark(): Promise<void> {
    const upTo = this.session.notificationsSeq;
    if (this.marking || upTo === null || this.session.unread() === 0) return;
    const me = this.session.anopodId();
    this.marking = true;
    try {
      const res = await this.api.markNotificationsRead(upTo);
      if (res.ok && this.session.anopodId() === me) this.session.putNotificationsRead(upTo);
    } finally {
      this.marking = false;
    }
  }

  /** The group of a kind, null for a kind the wallet does not know (../notifications). */
  protected groupOf(kind: string): NotificationGroup | null {
    return notificationGroupOf(kind);
  }

  /** The icon of a row: its group's, and a bell for a kind the wallet does not know (../notifications). */
  protected iconOf(kind: string): string {
    return notificationIconOf(kind);
  }

  /** A row's sentence, from the dictionary (notificationLabel in ../notifications). A row about an event names the event, from the event room in the chat list. */
  protected label(row: NotificationItem): string {
    return notificationLabel(row, this.t().notifications, (eventId) => this.events.nameOf(eventId));
  }

  /** The time under a sentence (2026-11-25): "Just now" in the first minute, then "5 min ago", then "3 h ago" up to 24 hours, and after that as the chat list words a day: "Yesterday", the weekday within six days, else the date (notificationWhen in ../notifications, which Home's list shares). It reads the clock's minute (session.minute), so the words are drawn again each minute and at midnight. */
  protected when(iso: string): string {
    this.session.minute();
    return notificationWhen(iso, this.t().notifications, (day) => this.chat.shortWhen(day));
  }

  /** Where a row leads: a case kind to the case; recoveryCaseScheduled to the person's recovery case, the reference being the case's id (2026-11-12); passkeyAdded to the Passkeys page (2026-11-18; the reference is the new passkey's id, which the link does not use); transferWaiting to the page of the account the transfer waits in, the reference being that account's id, and alertSettingsChanged to the Security alerts page, whose reference, the anoPod's own id, the link does not use (2026-11-21); chatInvite and joinRequest to the chat requests; inviteAccepted, inviteDeclined and joinApproved to the room, the reference being its id; vouchRequest to the Vouch requests page (2026-11-25); a business pod's three kinds, businessVouchApproved, businessVouchDeclined and businessPodApproved, to its own page of the approval (wallet spec 14.4); the business sites' four kinds, the personal sites' three, the two of the comments under a post, the one of a payment on a business's site, the one of an anoTool's entries that will be deleted, three of the five of the anoCloudTools, the one of a help chat that a moderator has started, the one of an answer of Joy's in the tool maker, the two of a video keeper, the two of a post's video, the eight of anoShare, the three of the events and the two of anoCut to the pages that the lines inside the function name; null for the other eight of the fifty-nine kinds: vouchApproved, vouchDeclined, vouched, joinDeclined, recoveryMoveWaiting, recoveryCaseOpened, anocloudtoolRemoved and anocloudtoolDeleted. Since 2026-11-25 the whole row is the link, where it was the sentence alone. */
  protected linkOf(kind: string, referenceId: string): (string | { video: string })[] | null {
    if (CASE_KINDS.includes(kind)) return ['/cases', referenceId];
    if (kind === 'recoveryCaseScheduled') return ['/cases/recovery', referenceId];
    if (kind === 'passkeyAdded') return ['/account/passkeys'];
    if (kind === 'transferWaiting') return ['/wallet', referenceId];
    if (kind === 'alertSettingsChanged') return ['/account/alerts'];
    if (kind === 'chatInvite' || kind === 'joinRequest') return ['/chat/requests'];
    if (kind === 'inviteAccepted' || kind === 'inviteDeclined' || kind === 'joinApproved') return ['/chat', referenceId];
    if (kind === 'vouchRequest') return ['/seed'];
    // A business pod's three kinds (wallet spec 14.4) lead to its own page of the approval, which says where its request stands.
    if (kind === 'businessVouchApproved' || kind === 'businessVouchDeclined' || kind === 'businessPodApproved') return ['/vouching'];
    // The business sites' four kinds (wallet spec 16.6). A report that a moderator closed leads to the site of the business it was about, the reference being that business pod's id. The two that go to a business lead to its own site: there its owner still sees a post that was taken down, marked, and the top of the site gives the new day on which the business is anoChecked.
    if (kind === 'businessReportUpheld' || kind === 'businessReportDismissed') return ['/sites', referenceId];
    if (kind === 'sitePostTakenDown' || kind === 'anoCheckRestarted') return ['/sites', this.session.anopodId() ?? referenceId];
    // The personal sites' three kinds (wallet spec 19), the reference being the id of the personal anoPod whose site it is. A request to follow leads to the followers page of the owner's own site, where the people who ask stand with Approve and Decline (the masterpod's route, /reject-site-follow, and the kind, siteFollowRejected, keep the word reject). An answer leads to the site that was asked.
    if (kind === 'siteFollowRequest') return ['/sites', 'personal', referenceId, 'followers'];
    if (kind === 'siteFollowApproved' || kind === 'siteFollowRejected') return ['/sites', 'personal', referenceId];
    // The two kinds of the comments under a post (wallet spec 20). New comments lead to this pod's own site, a business's page or a person's, where the post has its comments under it; the reference is the post's id, which the link does not use. An answer leads to the site that answered, the reference being its pod's id: a business's page, which leads on to a personal site's own page when the id names one.
    if (kind === 'sitePostCommented') {
      const own = this.session.anopodId();
      return own === null ? null : this.session.business() ? ['/sites', own] : ['/sites', 'personal', own];
    }
    if (kind === 'siteCommentAnswered') return ['/sites', referenceId];
    // A payment on this business's site is complete (wallet spec 21): the business's Payments page, where the payment stands with who paid, what for and how much. The reference is the business pod's own id, which the link does not use.
    if (kind === 'sitePaymentReceived') return ['/payments'];
    // The oldest entries of one of this pod's anoTools will be deleted in 30 days: the page of that tool, the reference being the tool's id.
    if (kind === 'anotoolEntriesEnding') return ['/anopod/tools', referenceId];
    // The anoCloudTools, the reference being the tool's id. An invitation waits on the anoTools screen. The answer to one of this pod's own leads to the people in that tool. Whoever was taken out of a tool, or whose tool was deleted, has nothing left to see of it: those two lead nowhere.
    if (kind === 'anocloudtoolInvite') return ['/anopod/tools'];
    if (kind === 'anocloudtoolAccepted' || kind === 'anocloudtoolDeclined') return ['/anopod/tools', referenceId, 'people'];
    // A moderator has started the chat of this pod's help request: the Help page, which says who started it and has the button that opens the chat. The reference is the help request's id, which the link does not use.
    if (kind === 'helpChatStarted') return ['/help'];
    // Joy has answered a message in the tool maker while the wallet was not connected: an address that leads on to the tool maker for the thing that the message was about (toToolMaker in tool-maker.service). The reference is the anoPod's own id, which the link does not use.
    if (kind === 'toolMakerAnswered') return ['/anopod/tools/maker'];
    // A video keeper, the reference being the video's id, which is the keeper's id too. A saved one leads to the keeper's own page. One that was not saved leads to the Upload keepers page, which asks where that video stands and says why it was not saved.
    if (kind === 'videoKeeperSaved') return ['/anopod/keepers', referenceId];
    if (kind === 'videoKeeperRefused') return ['/anopod/upload', { video: referenceId }];
    // A post's video, the reference being the video's id. Both lead to this pod's own site, a business's page or a person's: there the post stands once its video is posted, and for a video that was not posted the page asks where that video stands and says why.
    if (kind === 'videoPostSaved' || kind === 'videoPostRefused') {
      const own = this.session.anopodId();
      if (own === null) return null;
      const site = this.session.business() ? ['/sites', own] : ['/sites', 'personal', own];
      return kind === 'videoPostSaved' ? site : [...site, { video: referenceId }];
    }
    // anoShare. An invitation to see what a member shares waits on the anoShare page, and the answer to one of this pod's own leads there too; the reference is the other member's id, which the link does not use. Newly shared keepers lead to the page of what that member shares, the reference being that member's id. New comments lead to the page of the keeper in the circle that they were written in, the reference being the id under which the keeper is shared there. The three about a video that this pod shared lead to the page of that keeper, the reference being the keeper's id.
    if (kind === 'anoshareInvite' || kind === 'anoshareAccepted' || kind === 'anoshareDeclined') return ['/anopod/share'];
    if (kind === 'anoshareShared') return ['/anopod/share/people', referenceId];
    if (kind === 'anoshareCommented') return ['/anopod/share/keepers', referenceId];
    if (kind === 'anoshareVideoShared' || kind === 'anoshareVideoStopped' || kind === 'anoshareVideoFailed') return ['/anopod/keepers', referenceId];
    // The events. Each of the three leads to the page of the event, which has "Join" while the event runs and "Open the event room"; the reference is the event's id.
    if (kind === 'eventBegun' || kind === 'eventMoved' || kind === 'eventCancelled') return ['/events', referenceId];
    // anoCut, the wallet's video editor: that the edited video is ready, and that it could not be made. Both lead to the editor's page, which shows where the pod's edit stands; the reference is the edit's id, which the link does not use.
    if (kind === 'anocutReady' || kind === 'anocutFailed') return ['/joy/anocut'];
    return null;
  }
}
