import { Component, DestroyRef, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { AvatarComponent } from '../components/avatar.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { CASES_POLL_MS } from '../constants';
import { countryName } from '../countries';
import { ChatService } from '../services/chat.service';
import { LanguageService } from '../services/language.service';
import { ApiResponse, reasonOf } from '../services/log.service';
import { BusinessReportItem, BusinessVouchRequestItem, MasterpodApiService } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { WorkBadgeService, businessRequestId } from '../services/work-badge.service';
import { moderationError } from './moderation.page';

/**
 * Business pods (wallet spec 14.3; masterpod spec 39.5), at /business-pods
 * in the moderator edition: the business pods that ask to be approved, from
 * /list-business-vouch-requests, the oldest first, one card each. A card
 * shows the business (its picture, its name, its username, what kind it
 * is, its country, when it asked) and the person behind it, the personal
 * anoPod that the request names (their picture, name and username). The
 * moderator sees no paper here: a paper is shown on a video call, or not
 * at all.
 *
 * Three buttons. Chat with this person opens the wallet's ordinary private
 * chat with that anoPod, the one the two already have or a new one
 * (ChatService.openPrivateChat). Approve is one tap, as a seed's approval
 * is: /approve-business-pod. The first approval stays on the card with the
 * moderator's username; the second, by another moderator, vouches the pod
 * and the card goes. Decline asks once in the confirmation box and then
 * sends /decline-business-pod: the card goes, and the pod can ask again.
 * Approve is off on a request that names the moderator's own anoPod and on
 * one the moderator has approved already, each with its line; on the
 * first of the two, Chat with this person is off as well.
 *
 * Approve and Decline name the request as the card shows it: the pod, and
 * the moment of its request. A pod that was declined can ask again and
 * name another anoPod, so a tap on a card of the request before is
 * refused (409 request changed): the list is read again, and the card
 * says that the request is a new one.
 *
 * The list is read when the page opens, by Refresh, and quietly every 15
 * seconds while the page is open, so another moderator's approval shows.
 * A good answer of Approve or Decline changes the card at once, and a
 * list read that began before that answer is dropped and made again. A
 * good read hands the requests' ids, and how many reports are open, to
 * the work badge service: the number on the menu's entry is how many
 * requests and reports wait.
 *
 * Under the requests stand the reports (wallet spec 16.5; masterpod spec
 * 41.7): what people sent about a business from its site with Report
 * business, from /list-business-reports, the oldest first, read with the
 * requests and as often. A card shows the business with a link to its
 * site, the person behind it, the person who sent the report, the
 * report's words, and how many reports about the business were closed
 * before. A chat button stands beside each of the two people, the same
 * ordinary private chat as above. Uphold and Dismiss each ask once in the
 * confirmation box and then send /close-business-report: the card goes.
 * An upheld report starts the business's three months as pending anoCheck
 * again. Both are off, with a line, on a report that the masterpod marks
 * as this moderator's own: one that this moderator sent, or that a
 * business pod of this moderator's sent. A report about a business that
 * this moderator is the person behind never comes here: the masterpod
 * does not hand it out, so that no business learns who reported it. The
 * list holds the oldest 50, and a line says so when more are open. A
 * report that another moderator closed meanwhile (404) goes from the page
 * too. A single post is taken down on the site's own page, not here.
 */
@Component({
  selector: 'app-business-pods-page',
  imports: [RouterLink, MatCardModule, MatButtonModule, MatProgressSpinnerModule, AvatarComponent],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().businessPods.title }}</mat-card-title>
        <mat-card-subtitle>{{ t().businessPods.subtitle }}</mat-card-subtitle>
      </mat-card-header>
      <mat-card-content>
        @if (error(); as text) {
          <p class="error">{{ text }}</p>
        }
        @if (fetching()) {
          <p class="muted fetching"><mat-spinner [diameter]="24" /> {{ t().businessPods.fetching }}</p>
        } @else {
          <div class="requests">
            @for (r of requests(); track r.anopodId) {
              <mat-card appearance="outlined" class="request">
                <mat-card-content>
                  <div class="who">
                    <app-avatar [anopodId]="r.anopodId" [username]="r.username" [size]="72" />
                    <div>
                      <div class="name">{{ r.name }} <code>{{ r.username }}</code></div>
                      <div>{{ r.kind === 'registered' ? t().businessPods.registered(r.registrationNumber ?? '') : t().businessPods.solo }} · {{ country(r.country) }}</div>
                      <div class="muted">{{ t().businessPods.asked(lang.dateTime(r.requestedAt)) }}</div>
                    </div>
                  </div>
                  <h4>{{ t().businessPods.person }}</h4>
                  <div class="who">
                    <app-avatar [anopodId]="r.person.anopodId" [username]="r.person.username" [size]="72" />
                    <div>
                      <div class="name">{{ r.person.firstName }} {{ r.person.lastName }} <code>{{ r.person.username }}</code></div>
                      <button mat-stroked-button type="button" (click)="chatWith(r)" [disabled]="acting().has(r.anopodId) || r.person.anopodId === session.anopodId()">{{ t().businessPods.chat }}</button>
                    </div>
                  </div>
                  @if (r.approvedBy; as first) {
                    <p>{{ first.anopodId === session.anopodId() ? t().businessPods.approvedByYou : t().businessPods.approvedBy(first.username, lang.dateTime(first.at)) }}</p>
                  } @else {
                    <p>{{ t().businessPods.noApproval }}</p>
                  }
                  @if (r.person.anopodId === session.anopodId()) {
                    <p>{{ t().businessPods.yourOwn }}</p>
                  }
                  @if (r.declinedBefore; as before) {
                    <p class="muted">{{ t().businessPods.declinedBefore(before.username, lang.dateTime(before.at)) }}</p>
                  }
                </mat-card-content>
                <mat-card-actions>
                  <button mat-flat-button type="button" (click)="approve(r)" [disabled]="acting().has(r.anopodId) || !canApprove(r)">{{ t().common.approve }}</button>
                  <button mat-button type="button" (click)="decline(r)" [disabled]="acting().has(r.anopodId)">{{ t().common.decline }}</button>
                </mat-card-actions>
                @if (cardErrors().get(r.anopodId); as text) {
                  <p class="error card-error">{{ text }}</p>
                }
              </mat-card>
            } @empty {
              @if (!error()) {
                <p class="muted">{{ t().businessPods.none }}</p>
              }
            }
          </div>
          <h3>{{ t().businessPods.reportsTitle }}</h3>
          <p class="muted">{{ t().businessPods.reportsWhat }}</p>
          @if (reportsError(); as text) {
            @if (text !== error()) {
              <p class="error">{{ text }}</p>
            }
          }
          @if (reportsOpen() > reports().length) {
            <p class="muted">{{ t().businessPods.reportsMore(reports().length, reportsOpen()) }}</p>
          }
          <div class="requests">
            @for (r of reports(); track r.reportId) {
              <mat-card appearance="outlined" class="request">
                <mat-card-content>
                  <div class="who">
                    <app-avatar [anopodId]="r.business.anopodId" [username]="r.business.username" [size]="72" />
                    <div>
                      <div class="name">{{ r.business.name }} <code>{{ r.business.username }}</code></div>
                      <div>{{ r.business.kind === 'registered' ? t().businessPods.registered(r.business.registrationNumber ?? '') : t().businessPods.solo }} · {{ country(r.business.country) }}</div>
                      <div class="muted">@if (r.business.anoCheck) { {{ r.business.anoCheck === 'checked' ? t().sites.checked : t().sites.pending }} }@if (!r.business.active) { · {{ t().businessPods.notActive }} }</div>
                      <a mat-stroked-button [routerLink]="['/sites', r.business.anopodId]">{{ t().businessPods.openSite }}</a>
                    </div>
                  </div>
                  @if (r.business.person; as person) {
                    <h4>{{ t().businessPods.person }}</h4>
                    <div class="who">
                      <app-avatar [anopodId]="person.anopodId" [username]="person.username" [size]="48" />
                      <div>
                        <div class="name">{{ person.firstName }} {{ person.lastName }} <code>{{ person.username }}</code></div>
                        <button mat-stroked-button type="button" (click)="chatTo(r.reportId, person.anopodId)" [disabled]="acting().has(r.reportId) || person.anopodId === session.anopodId()">{{ t().businessPods.chatPerson }}</button>
                      </div>
                    </div>
                  }
                  <h4>{{ t().businessPods.reportedBy }}</h4>
                  <div class="who">
                    <app-avatar [anopodId]="r.reporter.anopodId" [username]="r.reporter.username" [size]="48" />
                    <div>
                      <div class="name">{{ r.reporter.firstName }} {{ r.reporter.lastName }} <code>{{ r.reporter.username }}</code></div>
                      <div class="muted">{{ t().businessPods.reportSent(lang.dateTime(r.createdAt)) }}</div>
                      <button mat-stroked-button type="button" (click)="chatTo(r.reportId, r.reporter.anopodId)" [disabled]="acting().has(r.reportId) || r.reporter.anopodId === session.anopodId()">{{ t().businessPods.chatReporter }}</button>
                    </div>
                  </div>
                  <p class="words">{{ r.words }}</p>
                  @if (r.business.earlier.upheld + r.business.earlier.dismissed > 0) {
                    <p class="muted">{{ t().businessPods.earlier(r.business.earlier.upheld, r.business.earlier.dismissed) }}</p>
                  }
                  @if (r.own) {
                    <p>{{ t().businessPods.ownReport }}</p>
                  }
                </mat-card-content>
                <mat-card-actions>
                  <button mat-flat-button type="button" (click)="closeReport(r, 'upheld')" [disabled]="acting().has(r.reportId) || !canClose(r)">{{ t().businessPods.uphold }}</button>
                  <button mat-button type="button" (click)="closeReport(r, 'dismissed')" [disabled]="acting().has(r.reportId) || !canClose(r)">{{ t().businessPods.dismiss }}</button>
                </mat-card-actions>
                @if (cardErrors().get(r.reportId); as text) {
                  <p class="error card-error">{{ text }}</p>
                }
              </mat-card>
            } @empty {
              @if (!reportsError()) {
                <p class="muted">{{ t().businessPods.noReports }}</p>
              }
            }
          </div>
        }
      </mat-card-content>
      <mat-card-actions>
        <button mat-button type="button" (click)="load()" [disabled]="listing()">{{ t().common.refresh }}</button>
      </mat-card-actions>
    </mat-card>
  `,
  styles: `
    .requests { display: flex; flex-wrap: wrap; gap: 12px; }
    .request { width: 420px; max-width: 100%; }
    .who { display: flex; gap: 12px; align-items: center; }
    .who button { margin-top: 8px; }
    h3 { margin: 24px 0 4px; font-weight: 500; }
    h4 { margin: 16px 0 8px; font-weight: 500; }
    .words { white-space: pre-wrap; overflow-wrap: anywhere; margin: 12px 0; padding: 8px 12px; border-radius: 8px; background: var(--mat-sys-surface-container); }
    .fetching { display: flex; align-items: center; gap: 12px; }
    .card-error { margin: 0 16px 12px; }
    .name { font-weight: 500; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class BusinessPodsPage {
  protected readonly session = inject(SessionService);
  private readonly api = inject(MasterpodApiService);
  private readonly chat = inject(ChatService);
  private readonly workBadge = inject(WorkBadgeService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  /** The open requests as the masterpod orders them, the oldest first. */
  protected readonly requests = signal<BusinessVouchRequestItem[]>([]);
  /** True until the first list answer, then false for good: the timer's reads are silent. */
  protected readonly fetching = signal(true);
  /** The cards with a button's call in flight, each by its id (a business pod's for a request, a report's for a report); only their own card's buttons are off. */
  protected readonly acting = signal<ReadonlySet<string>>(new Set());
  /** A card's id (a business pod's for a request, a report's for a report) to the reason of its last refusal, printed on its card. */
  protected readonly cardErrors = signal<ReadonlyMap<string, string>>(new Map());
  /** The page's own reason when a read that is not quiet fails. */
  protected readonly error = signal<string | null>(null);
  /** A list read is in flight: the timer skips its tick and Refresh is off. */
  protected readonly listing = signal(false);
  /** The open reports as the masterpod orders them, the oldest first, at most 50. */
  protected readonly reports = signal<BusinessReportItem[]>([]);
  /** How many reports are open in all, by the masterpod's last answer. */
  protected readonly reportsOpen = signal(0);
  /** The reason when a read of the reports that is not quiet fails. */
  protected readonly reportsError = signal<string | null>(null);
  /** How many answers of Approve, Decline, Uphold and Dismiss have come. A list read that began before the latest of them holds the lists of before it. */
  private answers = 0;

  constructor() {
    void this.load();
    const timer = setInterval(() => {
      if (!this.listing()) void this.load(true);
    }, CASES_POLL_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /** The two lists, from /list-business-vouch-requests and /list-business-reports. Quiet for the timer, which changes nothing on the screen when a read fails. A read during which an answer of one of the four buttons came is made again: it may hold the lists of before that answer. */
  protected async load(quiet = false): Promise<void> {
    this.listing.set(true);
    try {
      let before = this.answers;
      let res = await this.api.listBusinessVouchRequests(quiet);
      let reports = await this.api.listBusinessReports(quiet);
      while (before !== this.answers) {
        before = this.answers;
        res = await this.api.listBusinessVouchRequests(quiet);
        reports = await this.api.listBusinessReports(quiet);
      }
      if (res.ok) {
        this.requests.set(res.body.requests);
        this.error.set(null);
        // A good read: these requests are what the menu's number counts, with the open reports.
        this.workBadge.seeBusiness(res.body.requests.map(businessRequestId));
      } else if (!quiet) {
        this.error.set(moderationError(res, '/list-business-vouch-requests', this.t()));
      }
      if (reports.ok) {
        this.reports.set(reports.body.reports);
        this.reportsOpen.set(reports.body.open);
        this.reportsError.set(null);
        // The menu's number counts the open reports too: all of them, by the masterpod's own count, and not only the 50 at the most that this list holds.
        this.workBadge.seeReports(reports.body.open);
      } else if (!quiet) {
        this.reportsError.set(moderationError(reports, '/list-business-reports', this.t()));
      }
    } finally {
      this.fetching.set(false);
      this.listing.set(false);
    }
  }

  /** The country's name in the app's language, with its two letters. */
  protected country(code: string): string {
    return `${countryName(code, this.lang.tag())} (${code})`;
  }

  /** Approve is on unless the request names this moderator's own anoPod or this moderator gave its first approval: the masterpod refuses both. */
  protected canApprove(r: BusinessVouchRequestItem): boolean {
    const me = this.session.anopodId();
    return r.person.anopodId !== me && r.approvedBy?.anopodId !== me;
  }

  /** The ordinary private chat with the person behind the business: the room opens. */
  protected async chatWith(r: BusinessVouchRequestItem): Promise<void> {
    await this.act(r.anopodId, async () => {
      const opened = await this.chat.openPrivateChat(r.person.anopodId);
      if (typeof opened !== 'string') return opened;
      await this.router.navigate(['/chat', opened]);
      return null;
    });
  }

  /** The ordinary private chat with one of the two people on a report's card, the person who sent it or the person behind the business: the room opens. `cardId` is the report's id, whose card the buttons and a refusal belong to. */
  protected async chatTo(cardId: string, anopodId: string): Promise<void> {
    await this.act(cardId, async () => {
      const opened = await this.chat.openPrivateChat(anopodId);
      if (typeof opened !== 'string') return opened;
      await this.router.navigate(['/chat', opened]);
      return null;
    });
  }

  /** Uphold and Dismiss are on unless the masterpod marks the report as this moderator's own, which it would refuse to close. */
  protected canClose(r: BusinessReportItem): boolean {
    return !r.own;
  }

  /** Uphold or Dismiss: the confirmation box first, which says what follows, then /close-business-report. The card goes after a good answer, and after a 404, which says that another moderator closed the report; the lists are read again after both. Any other refusal stays on the card as it came. */
  protected async closeReport(r: BusinessReportItem, outcome: 'upheld' | 'dismissed'): Promise<void> {
    const words = this.t().businessPods;
    const upheld = outcome === 'upheld';
    const yes = await askConfirm(this.dialog, {
      title: upheld ? words.upholdTitle : words.dismissTitle,
      lines: [],
      notes: [upheld ? words.upholdText(r.business.name) : words.dismissText],
      confirmLabel: upheld ? words.uphold : words.dismiss,
      danger: upheld,
    });
    if (!yes) return;
    await this.act(r.reportId, async () => {
      const res = await this.api.closeBusinessReport(r.reportId, outcome);
      this.answers += 1;
      if (!res.ok && res.status !== 404) return res;
      this.reports.update((list) => list.filter((item) => item.reportId !== r.reportId));
      await this.load(true);
      return null;
    });
  }

  /** One tap, for the request as the card shows it. The card then shows this moderator's approval, or is gone with the second. */
  protected async approve(r: BusinessVouchRequestItem): Promise<void> {
    await this.act(r.anopodId, async () => {
      const res = await this.api.approveBusinessPod(r.anopodId, r.requestedAt);
      const vouched = res.ok && res.body.vouched;
      const mine = { anopodId: this.session.anopodId() ?? '', username: this.session.username(), at: new Date().toISOString() };
      return this.settle(r, res, (list) => (vouched ? without(list, r) : list.map((item) => (item.anopodId === r.anopodId ? { ...item, approvedBy: mine } : item))));
    });
  }

  /** The confirmation box first, then the decline of the request as the card shows it; the card is gone. */
  protected async decline(r: BusinessVouchRequestItem): Promise<void> {
    const words = this.t().businessPods;
    const yes = await askConfirm(this.dialog, { title: words.declineTitle, lines: [], notes: [words.declineText(r.name)], confirmLabel: this.t().common.decline, danger: true });
    if (!yes) return;
    await this.act(r.anopodId, async () => this.settle(r, await this.api.declineBusinessPod(r.anopodId, r.requestedAt), (list) => without(list, r)));
  }

  /**
   * What follows an answer of Approve or Decline. A good answer changes the
   * card at once, by `change`. 404: the request is no longer open (another
   * moderator gave the second approval, or declined), so the card goes.
   * 409 request changed: the pod was declined and has asked again since
   * this page read the list, so the card gets that sentence. After each of
   * the three the list is read again. Any other refusal stays on the card
   * as it came.
   */
  private async settle(r: BusinessVouchRequestItem, res: ApiResponse<unknown>, change: (list: BusinessVouchRequestItem[]) => BusinessVouchRequestItem[]): Promise<ApiResponse<unknown> | null> {
    this.answers += 1;
    const changed = res.status === 409 && /request changed/.test(reasonOf(res));
    if (res.ok) this.requests.update(change);
    else if (res.status === 404) this.requests.update((list) => without(list, r));
    if (res.ok || res.status === 404 || changed) await this.load(true);
    if (changed) throw new Error(this.t().businessPods.changed);
    return res.ok || res.status === 404 ? null : res;
  }

  /** One card's button: the card's buttons are off while the call runs; a refusal stays on the card as its reason, a thrown error too. */
  private async act(anopodId: string, call: () => Promise<ApiResponse<unknown> | null>): Promise<void> {
    this.acting.update((set) => new Set(set).add(anopodId));
    this.cardErrors.update((map) => {
      const next = new Map(map);
      next.delete(anopodId);
      return next;
    });
    try {
      const res = await call();
      if (res && !res.ok) this.cardErrors.update((map) => new Map(map).set(anopodId, reasonOf(res)));
    } catch (err) {
      this.cardErrors.update((map) => new Map(map).set(anopodId, err instanceof Error ? err.message : String(err)));
    } finally {
      this.acting.update((set) => {
        const next = new Set(set);
        next.delete(anopodId);
        return next;
      });
    }
  }
}

/** The list without the card of that request's pod. */
function without(list: BusinessVouchRequestItem[], r: BusinessVouchRequestItem): BusinessVouchRequestItem[] {
  return list.filter((item) => item.anopodId !== r.anopodId);
}
