import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { AvatarComponent } from '../components/avatar.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { LevelComponent } from '../components/level.component';
import { SITE_FOLLOWERS_PAGE } from '../constants';
import { LanguageService } from '../services/language.service';
import { ApiResponse, reasonOf } from '../services/log.service';
import { MasterpodApiService, PersonalSiteItem, SiteFollowRequestItem, SiteFollowerItem, SiteItem } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { SiteKeysService } from '../services/site-keys.service';

/**
 * The followers of a person's own site, at
 * /sites/personal/<the personal anoPod's id>/followers, in every edition:
 * a page for the site's owner alone. It is reached from the button with
 * the number of followers on the owner's own site page
 * (personal-site.page), from the line there that says how many people ask
 * to follow, and from the notification of a request to follow. An address
 * that names another pod's site leads on to that site's page, and so does
 * a business pod's own id: a business is handed the number of its
 * followers and never who they are.
 *
 * Under the link back to the site stand the number of followers, as the
 * page's title; one sentence on what following a personal site is; while
 * somebody asks to follow, who asks, the oldest first, each with Approve
 * and Decline; and the followers, the one approved last first, each with
 * Remove, which asks once. Beside the username of each person, of those
 * who ask and of those who follow, stands the level that the person's
 * anoScore gives them (level.component.ts). Approve wraps the site's secret to the asker's
 * chat key and sends it with /approve-site-follow; Decline is
 * /reject-site-follow; Remove is /remove-site-follower.
 *
 * The page reads three things side by side, when it opens and at Refresh:
 * /get-site, for the number of followers and for this pod's wrapped copy
 * of the site's secret, which site-keys.service opens once and then holds
 * and which Approve needs (a person who comes here straight from the
 * notification has not opened the site's own page in this tab);
 * /list-site-follow-requests, which hands out a hundred requests at the
 * most and how many there are in all; and the first SITE_FOLLOWERS_PAGE
 * followers of /list-site-followers. Show more reads the next
 * SITE_FOLLOWERS_PAGE. Nothing is read on a timer.
 *
 * A refusal is drawn where its button stands: of Approve and Decline
 * above the people who ask, of Remove and of Show more under the
 * followers. A read that was on its way while a button's answer came is
 * made again, so it cannot put back what the button changed.
 */
@Component({
  selector: 'app-site-followers-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, AvatarComponent, LevelComponent],
  template: `
    @if (site(); as s) {
      <section class="page">
        <a class="back" [routerLink]="['/sites', 'personal', s.anopodId]"><mat-icon>arrow_back</mat-icon> {{ t().site.backToYourSite }}</a>
        <h1>{{ t().sites.followers(s.followers) }}</h1>
        <p class="what">{{ t().sites.yourPersonalSiteWhat }}</p>
        @if (error(); as text) {
          <p class="error">{{ text }}</p>
        }
        @if (!keysHeld()) {
          <p class="error">{{ !session.hasChatKeys() ? t().common.noChatKeysUnlock : t().site.noSiteKeyOwn }}</p>
        }

        @if (requests().length > 0 || openRequests() > 0) {
          <h2>{{ t().site.requestsTitle }}</h2>
          <p class="muted hint">{{ t().site.requestsWhat }}</p>
          @for (request of requests(); track request.requestId) {
            <div class="person">
              <app-avatar [anopodId]="request.from.anopodId" [username]="request.from.username" [size]="40" />
              <span class="texts">
                <span class="name">{{ nameOf(request.from) }}</span>
                <span class="username"><code>{{ request.from.username }}</code> <app-level [anopodId]="request.from.anopodId" /></span>
                @if (request.from.business) {
                  <span class="line">{{ t().site.business }}</span>
                }
              </span>
              <span class="buttons">
                <button mat-flat-button type="button" (click)="approve(request)" [disabled]="busy() || !keysHeld()">{{ t().common.approve }}</button>
                <button mat-button type="button" (click)="reject(request)" [disabled]="busy()">{{ t().common.decline }}</button>
              </span>
            </div>
          }
          @if (openRequests() > requests().length) {
            <p class="muted hint">{{ t().site.requestsMore(openRequests() - requests().length) }}</p>
          }
        }

        <h2>{{ t().site.followersTitle }}</h2>
        @for (follower of followers(); track follower.anopodId) {
          <div class="person">
            <app-avatar [anopodId]="follower.anopodId" [username]="follower.username" [size]="40" />
            <span class="texts">
              <span class="name">{{ nameOf(follower) }}</span>
              <span class="username"><code>{{ follower.username }}</code> <app-level [anopodId]="follower.anopodId" /></span>
              @if (follower.business) {
                <span class="line">{{ t().site.business }}</span>
              }
            </span>
            <span class="buttons">
              <button mat-button type="button" (click)="remove(follower)" [disabled]="busy()">{{ t().site.removeFollower }}</button>
            </span>
          </div>
        } @empty {
          @if (peopleLoaded() && !moreFollowers()) {
            <p class="muted">{{ t().site.noFollowers }}</p>
          }
        }
        @if (peopleError(); as text) {
          <p class="error">{{ text }}</p>
        }
        <div class="buttons">
          @if (moreFollowers()) {
            <button mat-button type="button" (click)="loadMoreFollowers()" [disabled]="busy() || loading()">{{ t().sites.showMore }}</button>
          }
          <button mat-button type="button" (click)="load()" [disabled]="busy() || loading()">{{ t().common.refresh }}</button>
        </div>
      </section>
    } @else if (notFound()) {
      <p class="muted">{{ t().site.notFound }}</p>
      <a mat-stroked-button routerLink="/sites">{{ t().site.backToSites }}</a>
    } @else if (error(); as text) {
      <p class="error">{{ text }}</p>
      <button mat-button type="button" (click)="load()">{{ t().common.retry }}</button>
    } @else {
      <p class="muted">{{ t().site.loading }}</p>
    }
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .page { border: 1px solid var(--mat-sys-outline-variant); border-radius: 12px; padding: 12px 16px 16px; background: var(--mat-sys-surface); }
    .back { display: inline-flex; align-items: center; gap: 4px; color: var(--mat-sys-on-surface-variant); text-decoration: none; font-size: 14px; margin-bottom: 8px; }
    h1 { font-size: 1.4rem; font-weight: 500; margin: 0; overflow-wrap: anywhere; }
    h2 { font-size: 1rem; font-weight: 500; margin: 20px 0 4px; }
    .what { margin: 12px 0 4px; }
    .person { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 6px 0; }
    .texts { min-width: 0; display: flex; flex-direction: column; }
    .person .texts { flex: 1; min-width: 120px; }
    .name { font-weight: 500; overflow-wrap: anywhere; }
    .username { overflow-wrap: anywhere; }
    .line { color: var(--mat-sys-on-surface-variant); }
    .hint { margin: 0 0 8px; font-size: 13px; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
    .person .buttons { margin: 0; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class SiteFollowersPage {
  /** The personal anoPod whose site this is, from the address: the page stands only for the pod of the session. */
  readonly anopodId = input.required<string>();

  protected readonly session = inject(SessionService);
  private readonly api = inject(MasterpodApiService);
  private readonly siteKeys = inject(SiteKeysService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  /** The site as the masterpod last answered it; null until the first answer. Its `followers` is the page's title. */
  protected readonly site = signal<PersonalSiteItem | null>(null);
  /** The masterpod has no site for this pod: a person who has made none. */
  protected readonly notFound = signal(false);
  /** The reason of a read of the site that failed, or of Approve and Decline. */
  protected readonly error = signal<string | null>(null);
  /** This wallet holds the site's keys: it opened its wrapped copy of the site's secret. Without them the owner can approve nobody. */
  protected readonly keysHeld = signal(false);
  /** Who asks to follow, the oldest first, with how many ask in all, and the followers, the one approved last first. */
  protected readonly requests = signal<SiteFollowRequestItem[]>([]);
  protected readonly openRequests = signal(0);
  protected readonly followers = signal<SiteFollowerItem[]>([]);
  /** The last read of followers came back full, so more may be there. */
  protected readonly moreFollowers = signal(false);
  /** A read of the two lists has come back, so the line for a site that nobody follows may show; it shows only while no more followers may be there. */
  protected readonly peopleLoaded = signal(false);
  /** The reason of a read of the two lists that failed, of Show more and of Remove, drawn under the followers. */
  protected readonly peopleError = signal<string | null>(null);
  /** A read of the page is on its way: Refresh and Show more wait. */
  protected readonly loading = signal(false);
  /** A button's call is on its way: the page's other buttons wait. */
  protected readonly busy = signal(false);
  /** The reads counted, so an answer that a later read overtook, or that comes after the address has moved on, is dropped. */
  private reads = 0;
  /** How many answers of the page's buttons have come. A read that began before the latest of them holds the lists of before it, and is made again. */
  private answers = 0;
  /** A button's own body asks for the page to be read again. act starts that read once the button's answer is counted, so the read is made once. */
  private readAgain = false;
  /** The page was left: no read is started any more. */
  private gone = false;

  constructor() {
    // The page is read when it opens. When the address names another pod than the session's, nothing is read, and the address moves on to that pod's site.
    effect(() => {
      const anopodId = this.anopodId();
      untracked(() => {
        this.reads += 1;
        this.site.set(null);
        this.notFound.set(false);
        this.error.set(null);
        this.keysHeld.set(false);
        this.requests.set([]);
        this.openRequests.set(0);
        this.followers.set([]);
        this.moreFollowers.set(false);
        this.peopleLoaded.set(false);
        this.peopleError.set(null);
        this.loading.set(false);
        if (anopodId !== this.session.anopodId()) {
          void this.router.navigate(['/sites', 'personal', anopodId], { replaceUrl: true });
          return;
        }
        void this.load();
      });
    });
    // An answer that comes after the page was left is dropped, as one that a later read overtook is.
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      this.reads += 1;
    });
  }

  /** A person's name as a row draws it: first and last; a business pod that follows has its name in the first of the two. */
  protected nameOf(person: { firstName: string; lastName: string }): string {
    return `${person.firstName} ${person.lastName}`.trim();
  }

  /**
   * The site, who asks to follow and the first SITE_FOLLOWERS_PAGE
   * followers, read side by side: when the page opens, by Refresh, and
   * when the last request on the screen was answered while more wait. A
   * 404 for the site means that this pod has made none, and so does a
   * 400. A business pod's own site has no such page, and the address
   * moves on to the site. The site's answer carries this pod's wrapped
   * copy of the site's secret, which is opened here unless the keys are
   * held already. When a button's answer came while the read was on its
   * way, the read is made again: it may hold the lists of before that
   * answer. A read of the lists that fails leaves the lists on the screen
   * as they stand, with its reason under the followers.
   */
  protected async load(): Promise<void> {
    const read = ++this.reads;
    const mine = this.anopodId();
    this.error.set(null);
    this.notFound.set(false);
    this.peopleError.set(null);
    this.loading.set(true);
    try {
      let before: number;
      let site: ApiResponse<{ site: SiteItem | PersonalSiteItem }>;
      let asking: ApiResponse<{ open: number; requests: SiteFollowRequestItem[] }>;
      let following: ApiResponse<{ followers: SiteFollowerItem[] }>;
      do {
        before = this.answers;
        [site, asking, following] = await Promise.all([this.api.getSite(mine), this.api.listSiteFollowRequests(), this.api.listSiteFollowers({ limit: SITE_FOLLOWERS_PAGE })]);
        if (read !== this.reads) return;
      } while (before !== this.answers);
      if (!site.ok) {
        if (site.status === 404 || site.status === 400) {
          this.site.set(null);
          this.notFound.set(true);
        } else {
          this.error.set(reasonOf(site));
        }
        return;
      }
      const found = site.body.site;
      if (found.kind !== 'personal') {
        void this.router.navigate(['/sites', mine], { replaceUrl: true });
        return;
      }
      const held = await this.siteKeys.take(mine, found.siteKey);
      if (read !== this.reads) return;
      this.site.set(found);
      this.keysHeld.set(held);
      if (asking.ok) {
        this.requests.set(asking.body.requests);
        this.openRequests.set(asking.body.open);
      }
      if (following.ok) {
        this.followers.set(following.body.followers);
        this.moreFollowers.set(following.body.followers.length >= SITE_FOLLOWERS_PAGE);
      }
      if (asking.ok && following.ok) this.peopleLoaded.set(true);
      else this.peopleError.set(reasonOf(asking.ok ? following : asking));
    } catch (err) {
      if (read === this.reads) this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      if (read === this.reads) this.loading.set(false);
    }
  }

  /** Show more under the followers: the next SITE_FOLLOWERS_PAGE, from where the list on the screen ends. A follower already shown is left out: the list can move between two reads. It is a read and no button's answer, so it is not counted as one; its refusal is drawn under the list. An answer that comes after a later read of the page began is dropped. */
  protected async loadMoreFollowers(): Promise<void> {
    if (this.busy() || this.loading()) return;
    const read = this.reads;
    this.busy.set(true);
    this.peopleError.set(null);
    try {
      const res = await this.api.listSiteFollowers({ limit: SITE_FOLLOWERS_PAGE, offset: this.followers().length });
      if (read !== this.reads) return;
      if (res.ok) {
        const shown = new Set(this.followers().map((one) => one.anopodId));
        this.followers.update((list) => [...list, ...res.body.followers.filter((one) => !shown.has(one.anopodId))]);
        this.moreFollowers.set(res.body.followers.length >= SITE_FOLLOWERS_PAGE);
      } else {
        this.peopleError.set(reasonOf(res));
      }
    } catch (err) {
      if (read === this.reads) this.peopleError.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** Approve on a request: the site's secret is wrapped to the asker's chat key by this wallet and goes with /approve-site-follow. The request leaves the list, the person stands first among the followers, and the title counts one more. A request that is gone already (404: answered in another window) leaves the list too. */
  protected approve(request: SiteFollowRequestItem): Promise<void> {
    return this.act(async () => {
      const mine = this.anopodId();
      const siteKey = await this.siteKeys.wrapFor(mine, request.from.anopodId);
      const res = await this.api.approveSiteFollow(request.requestId, siteKey);
      if (this.anopodId() !== mine) return null;
      if (res.ok) {
        this.answered(request);
        this.site.update((site) => (site ? { ...site, followers: res.body.followers } : site));
        this.followers.update((list) => [{ ...request.from, since: new Date().toISOString() }, ...list.filter((one) => one.anopodId !== request.from.anopodId)]);
        return res;
      }
      return this.gone404(request, res);
    });
  }

  /** Decline on a request: /reject-site-follow. The request leaves the list; the person is notified and can ask again. The button says Decline, the wallet's word for a no to a request; the route keeps its name. */
  protected reject(request: SiteFollowRequestItem): Promise<void> {
    return this.act(async () => {
      const mine = this.anopodId();
      const res = await this.api.rejectSiteFollow(request.requestId);
      if (this.anopodId() !== mine) return null;
      if (res.ok) {
        this.answered(request);
        return res;
      }
      return this.gone404(request, res);
    });
  }

  /** A request that was answered leaves the list, and the number of open ones goes down by one. The masterpod hands out a hundred requests at a time: when the ones on the screen are all answered and more wait, the page is read again (readAgain), which brings the next ones. */
  private answered(request: SiteFollowRequestItem): void {
    this.requests.update((list) => list.filter((one) => one.requestId !== request.requestId));
    this.openRequests.update((n) => Math.max(n - 1, 0));
    if (this.requests().length === 0 && this.openRequests() > 0) this.readAgain = true;
  }

  /** A request that the masterpod no longer has was answered elsewhere: it leaves the list with no word, and the page is read again (readAgain). Any other refusal is handed back to be shown. */
  private gone404(request: SiteFollowRequestItem, res: ApiResponse<unknown>): ApiResponse<unknown> | null {
    if (res.status !== 404) return res;
    this.answered(request);
    this.readAgain = true;
    return null;
  }

  /** Remove on a follower: the confirmation box first, then /remove-site-follower. The person leaves the list and the title counts one fewer; nobody is told. A person who no longer follows (404) leaves the list too. */
  protected async remove(follower: SiteFollowerItem): Promise<void> {
    const words = this.t().site;
    const yes = await askConfirm(this.dialog, { title: words.removeTitle, lines: [], notes: [words.removeText(this.nameOf(follower))], confirmLabel: words.removeFollower, danger: true });
    if (!yes) return;
    await this.act(async () => {
      const mine = this.anopodId();
      const res = await this.api.removeSiteFollower(follower.anopodId);
      if (this.anopodId() !== mine) return null;
      if (res.ok || res.status === 404) {
        this.followers.update((list) => list.filter((one) => one.anopodId !== follower.anopodId));
        if (res.ok) this.site.update((site) => (site ? { ...site, followers: res.body.followers } : site));
        return null;
      }
      return res;
    }, 'people');
  }

  /**
   * One button's call: the page's buttons wait while it runs. A refusal
   * shows as its reason, a thrown error as its message, where the button
   * stands (`where`): under the followers for Remove, and above the
   * people who ask otherwise, which is where Approve and Decline stand.
   * Every answer is counted, so that a read which began before it is
   * made again (load). When the button's own body asked for a read of
   * the page (readAgain), that read starts here, after the answer is
   * counted. When the address has moved on meanwhile, nothing is drawn.
   */
  private async act(call: () => Promise<ApiResponse<unknown> | null>, where: 'top' | 'people' = 'top'): Promise<void> {
    if (this.busy()) return;
    const mine = this.anopodId();
    this.busy.set(true);
    this.error.set(null);
    this.peopleError.set(null);
    const fail = (text: string): void => {
      if (this.anopodId() !== mine) return;
      if (where === 'top') this.error.set(text);
      else this.peopleError.set(text);
    };
    try {
      const res = await call();
      this.answers += 1;
      if (res && !res.ok) fail(reasonOf(res));
    } catch (err) {
      this.answers += 1;
      fail(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
      if (this.readAgain) {
        this.readAgain = false;
        if (!this.gone && this.anopodId() === mine) void this.load();
      }
    }
  }
}
