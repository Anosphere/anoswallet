import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTabsModule } from '@angular/material/tabs';
import { Router, RouterLink } from '@angular/router';
import { AvatarComponent } from '../components/avatar.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { ROOM_SEARCH_DEBOUNCE_MS, SITES_PAGE } from '../constants';
import { LanguageService } from '../services/language.service';
import { reasonOf } from '../services/log.service';
import { MasterpodApiService, PersonalSiteRow, SiteRow } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { SiteKeysService } from '../services/site-keys.service';
import { refusalOf, siteLink } from '../sites';

/**
 * Sites (wallet spec 16.1 and, since the personal sites, section 19;
 * masterpod spec 41.3 and 43.3), at /sites, in every edition: the sites
 * of the business pods and the personal sites. A site is the page of a
 * business, which every anoPod can read and follow, or a person's own
 * page, whose posts only the followers that the person approved can
 * read. The page says so first, then has three tabs.
 *
 * Businesses: a search box, read a moment after the last key, and the
 * sites from /list-sites, the most followed first, SITES_PAGE at a time,
 * with Show more under them while the last read came back full, as the
 * chat's Find public rooms works. People: the personal sites, the same
 * way, with a search box of their own, read when the tab first opens.
 * Following: the sites this anoPod follows, the one followed last first,
 * read when the tab opens, in one read: the businesses, the people, and
 * the personal sites that this anoPod has asked to follow and that have
 * not answered yet.
 *
 * The page is made anew each time a person comes back from a site. It
 * remembers which tab was open and what the search box held (`remembered`
 * below), so a person who opens one result after the other does not have
 * to search again each time.
 *
 * A row is the business's picture, its name, "pending anoCheck" or
 * "anoChecked", how many follow it, and "not active" for a business whose
 * license is not paid; the whole row leads to the site. The picture is the
 * business pod's own, which two moderators looked at, read as every face
 * is (the avatar). The two words are drawn here from what the masterpod
 * says of the business, never from anything a site wrote.
 *
 * In a business pod's wallet a part stands in front of the tabs: "Your
 * site", with what a site is and a link to it, or, while the pod has never
 * paid a license, the line that it gets a site once it has, with a link
 * to the License page. Both come from the pod's status, which the shell
 * reads every five seconds; no request is made for them.
 *
 * In a personal anoPod's wallet the same part says what a personal site
 * is and has Create your site, or, once the pod has one, a link to it.
 * Whether it has one comes with each of the page's three lists: every
 * answer of /list-sites says it, so no request is made for it. Create
 * your site asks once, in the confirmation box, since a site cannot be
 * deleted; then it makes the site's keys in this wallet
 * (site-keys.service), sends /create-personal-site and opens the new
 * site.
 */
/**
 * What the Sites page had open when it was last left, and for which pod:
 * the tab (0 Businesses, 1 People, 2 Following) and the two search words.
 * Kept in the page's memory alone, so a new load of the wallet starts
 * with Businesses and empty boxes; and taken up only by the pod that left
 * it.
 */
let remembered: { anopodId: string; tab: number; search: string; peopleSearch: string } | null = null;

@Component({
  selector: 'app-sites-page',
  imports: [NgTemplateOutlet, FormsModule, RouterLink, MatButtonModule, MatFormFieldModule, MatInputModule, MatTabsModule, AvatarComponent],
  template: `
    <section class="page">
      <header class="head">
        <h1>{{ t().sites.title }}</h1>
        <p class="what">{{ t().sites.what }}</p>
      </header>
      @if (session.business(); as business) {
        <div class="own">
          <h2>{{ t().sites.yourSite }}</h2>
          @if (business.paidUntil) {
            <p>{{ t().sites.yourSiteWhat }}</p>
            <a mat-stroked-button [routerLink]="['/sites', session.anopodId()]">{{ t().sites.openYourSite }}</a>
          } @else {
            <p>{{ t().sites.noSiteYet }}</p>
            <a mat-stroked-button routerLink="/license">{{ t().sites.toLicense }}</a>
          }
        </div>
      } @else if (ownSite() !== null) {
        <div class="own">
          <h2>{{ t().sites.yourSite }}</h2>
          @if (ownSite() === 'made') {
            <p>{{ t().sites.yourPersonalSiteWhat }}</p>
            <a mat-stroked-button [routerLink]="['/sites', 'personal', session.anopodId()]">{{ t().sites.openYourSite }}</a>
          } @else {
            <p>{{ t().sites.createSiteWhat }}</p>
            <button mat-flat-button type="button" (click)="createSite()" [disabled]="creating() || !session.hasChatKeys()">{{ creating() ? t().sites.creatingSite : t().sites.createSite }}</button>
            @if (!session.hasChatKeys()) {
              <p class="error">{{ t().common.noChatKeysUnlock }}</p>
            }
          }
          @if (createError(); as text) {
            <p class="error">{{ text }}</p>
          }
        </div>
      }
      <mat-tab-group [selectedIndex]="tab()" (selectedIndexChange)="tabChanged($event)">
        <mat-tab [label]="t().sites.tabFind">
          <div class="tab">
            <p class="muted lead">{{ t().sites.businessesWhat }}</p>
            <mat-form-field class="search" appearance="outline" subscriptSizing="dynamic"><mat-label>{{ t().sites.search }}</mat-label><input matInput maxlength="100" [ngModel]="search()" (ngModelChange)="searchTyped($event)" autocomplete="off" autocapitalize="none" spellcheck="false" /></mat-form-field>
            @if (findError(); as text) {
              <p class="error">{{ text }}</p>
            }
            @for (site of found(); track site.anopodId) {
              <ng-container [ngTemplateOutlet]="siteRow" [ngTemplateOutletContext]="{ $implicit: site }" />
            } @empty {
              @if (foundLoaded()) {
                <p class="muted">{{ foundFor() ? t().sites.noneMatch : t().sites.none }}</p>
              }
            }
            @if (more()) {
              <button mat-button type="button" (click)="loadMore()" [disabled]="loading()">{{ t().sites.showMore }}</button>
            }
            <button mat-button type="button" (click)="load()" [disabled]="loading()">{{ t().common.refresh }}</button>
          </div>
        </mat-tab>
        <mat-tab [label]="t().sites.tabPeople">
          <div class="tab">
            <p class="muted lead">{{ t().sites.peopleWhat }}</p>
            <mat-form-field class="search" appearance="outline" subscriptSizing="dynamic"><mat-label>{{ t().sites.search }}</mat-label><input matInput maxlength="100" [ngModel]="peopleSearch()" (ngModelChange)="peopleSearchTyped($event)" autocomplete="off" autocapitalize="none" spellcheck="false" /></mat-form-field>
            @if (peopleError(); as text) {
              <p class="error">{{ text }}</p>
            }
            @for (site of people(); track site.anopodId) {
              <ng-container [ngTemplateOutlet]="personRow" [ngTemplateOutletContext]="{ $implicit: site }" />
            } @empty {
              @if (peopleLoaded()) {
                <p class="muted">{{ peopleFor() ? t().sites.noneMatch : t().sites.nonePersonal }}</p>
              }
            }
            @if (morePeople()) {
              <button mat-button type="button" (click)="loadMorePeople()" [disabled]="loadingPeople()">{{ t().sites.showMore }}</button>
            }
            <button mat-button type="button" (click)="loadPeople()" [disabled]="loadingPeople()">{{ t().common.refresh }}</button>
          </div>
        </mat-tab>
        <mat-tab [label]="t().sites.tabFollowing">
          <div class="tab">
            @if (followedError(); as text) {
              <p class="error">{{ text }}</p>
            }
            @if (followedLoaded() && followed().length === 0 && followedPeople().length === 0 && requested().length === 0) {
              <p class="muted">{{ t().sites.noneFollowed }}</p>
            }
            @if (followed().length > 0) {
              <h2 class="part">{{ t().sites.tabFind }}</h2>
            }
            @for (site of followed(); track site.anopodId) {
              <ng-container [ngTemplateOutlet]="siteRow" [ngTemplateOutletContext]="{ $implicit: site }" />
            }
            @if (followedPeople().length > 0) {
              <h2 class="part">{{ t().sites.tabPeople }}</h2>
            }
            @for (site of followedPeople(); track site.anopodId) {
              <ng-container [ngTemplateOutlet]="personRow" [ngTemplateOutletContext]="{ $implicit: site }" />
            }
            @if (requested().length > 0) {
              <h2 class="part">{{ t().sites.waiting }}</h2>
              <p class="muted lead">{{ t().sites.waitingWhat }}</p>
            }
            @for (site of requested(); track site.anopodId) {
              <ng-container [ngTemplateOutlet]="personRow" [ngTemplateOutletContext]="{ $implicit: site }" />
            }
            <button mat-button type="button" (click)="loadFollowed()" [disabled]="loadingFollowed()">{{ t().common.refresh }}</button>
          </div>
        </mat-tab>
      </mat-tab-group>
    </section>
    <ng-template #personRow let-site>
      <a class="row" [routerLink]="link(site)">
        <app-avatar [anopodId]="site.anopodId" [username]="site.username" [size]="48" />
        <span class="texts">
          <span class="title">{{ site.name }}</span>
          <span class="line"><code>{{ site.username }}</code> · {{ t().sites.followers(site.followers) }}</span>
        </span>
      </a>
    </ng-template>
    <ng-template #siteRow let-site>
      <a class="row" [routerLink]="['/sites', site.anopodId]">
        <app-avatar [anopodId]="site.anopodId" [username]="site.username" [size]="48" />
        <span class="texts">
          <span class="title">{{ site.name }}</span>
          <span class="line">
            @if (site.anoCheck) {
              <span class="check" [class.checked]="site.anoCheck === 'checked'">{{ site.anoCheck === 'checked' ? t().sites.checked : t().sites.pending }}</span>
              ·
            }
            {{ t().sites.followers(site.followers) }}
            @if (!site.active) {
              · {{ t().sites.notActive }}
            }
          </span>
        </span>
      </a>
    </ng-template>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .page { border: 1px solid var(--mat-sys-outline-variant); border-radius: 12px; overflow: hidden; background: var(--mat-sys-surface); }
    .head { padding: 12px 16px 4px; }
    h1 { font-size: 1.25rem; font-weight: 500; margin: 0; }
    h2 { font-size: 1rem; font-weight: 500; margin: 0 0 4px; }
    .what { margin: 4px 0 8px; color: var(--mat-sys-on-surface-variant); }
    .own { margin: 4px 16px 12px; padding: 12px; border-radius: 12px; background: var(--mat-sys-surface-container); }
    .own p { margin: 0 0 8px; }
    .tab { padding: 12px 16px; }
    .search { width: 100%; }
    .row { display: flex; align-items: center; gap: 12px; padding: 10px 0; color: inherit; text-decoration: none; }
    .row:hover { background: var(--mat-sys-surface-container); }
    .texts { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .title { font-weight: 500; overflow-wrap: anywhere; }
    .line { font-size: 13px; color: var(--mat-sys-on-surface-variant); }
    .check { font-weight: 500; }
    .check.checked { color: var(--mat-sys-primary); }
    .part { margin: 12px 0 0; font-size: 13px; color: var(--mat-sys-on-surface-variant); }
    .lead { margin: 0 0 12px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class SitesPage {
  protected readonly session = inject(SessionService);
  private readonly api = inject(MasterpodApiService);
  private readonly siteKeys = inject(SiteKeysService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  protected readonly link = siteLink;

  /** The open tab: 0 Businesses, 1 People, 2 Following. */
  protected readonly tab = signal(0);
  /** What the search box holds. */
  protected readonly search = signal('');
  /** The sites of the tab Businesses, which read "Find sites" until the personal sites (wallet spec 19), as the masterpod orders them. */
  protected readonly found = signal<SiteRow[]>([]);
  /** The search word the sites on the screen were read for; empty for no search. */
  protected readonly foundFor = signal('');
  /** A read of the sites has come back, with sites or with none, so the line for an empty list may show. A refused read does not count. */
  protected readonly foundLoaded = signal(false);
  /** A read of the tab Businesses is running. */
  protected readonly loading = signal(false);
  /** The last read came back full, so more sites may be there: Show more stands under the list. */
  protected readonly more = signal(false);
  /** A refused read of the tab Businesses, said in the tab. */
  protected readonly findError = signal<string | null>(null);
  /** The sites this pod follows, the same way: the business sites, the personal sites, and the personal sites it has asked to follow and that have not answered. */
  protected readonly followed = signal<SiteRow[]>([]);
  protected readonly followedPeople = signal<PersonalSiteRow[]>([]);
  protected readonly requested = signal<PersonalSiteRow[]>([]);
  protected readonly followedLoaded = signal(false);
  protected readonly loadingFollowed = signal(false);
  protected readonly followedError = signal<string | null>(null);
  /** The first reads counted, so an answer that a later read overtook is dropped. */
  private reads = 0;
  /** How many sites the masterpod has handed out for the search word on the screen: where Show more goes on. */
  private fetched = 0;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  /** The tab People (wallet spec 19): what its search box holds, the personal sites as the masterpod orders them, the search word they were read for, and the same marks as for the businesses' list. */
  protected readonly peopleSearch = signal('');
  protected readonly people = signal<PersonalSiteRow[]>([]);
  protected readonly peopleFor = signal('');
  protected readonly peopleLoaded = signal(false);
  protected readonly loadingPeople = signal(false);
  protected readonly morePeople = signal(false);
  protected readonly peopleError = signal<string | null>(null);
  private peopleReads = 0;
  private peopleFetched = 0;
  private peopleTimer: ReturnType<typeof setTimeout> | null = null;

  /** Whether this personal anoPod has made its site: 'made', 'none', or null while the page does not know (a business pod, and until one of the page's lists has come, whose answer says it). */
  protected readonly ownSite = signal<'made' | 'none' | null>(null);
  /** Create your site is on its way, and why it was refused. */
  protected readonly creating = signal(false);
  protected readonly createError = signal<string | null>(null);
  /** The page was left: an answer that comes afterwards changes nothing and leads nowhere. */
  private left = false;

  constructor() {
    // The tab and the search words of the last time, when the same pod left them (`remembered` above).
    const anopodId = this.session.anopodId();
    if (remembered !== null && remembered.anopodId === anopodId) {
      this.tab.set(remembered.tab);
      this.search.set(remembered.search);
      this.peopleSearch.set(remembered.peopleSearch);
    }
    void this.load();
    if (this.tab() === 1) void this.loadPeople();
    if (this.tab() === 2) void this.loadFollowed();
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
      if (this.searchTimer !== null) clearTimeout(this.searchTimer);
      if (this.peopleTimer !== null) clearTimeout(this.peopleTimer);
      remembered = anopodId === null ? null : { anopodId, tab: this.tab(), search: this.search(), peopleSearch: this.peopleSearch() };
    });
  }

  /** The personal sites are read when their tab first opens. The sites this pod follows are read each time their tab opens, and when the page opens on that tab: so a follow, a request or an unfollow on a site's page shows on the way back. */
  protected tabChanged(index: number): void {
    this.tab.set(index);
    if (index === 1 && !this.peopleLoaded() && !this.loadingPeople()) void this.loadPeople();
    if (index === 2) void this.loadFollowed();
  }

  /** Whether this personal anoPod has a site, as an answer of /list-sites says it (`ownPersonalSite`, masterpod spec 43.3): each of the page's three reads hands its answer's word here, and the page reads at least one list whenever it opens, so it sends no request for this. A business pod's part comes from its status. An answer with no such word, a masterpod of before, shows no part. */
  private ownSiteSaid(made: boolean | undefined): void {
    if (made === undefined || this.session.business() !== null) return;
    this.ownSite.set(made ? 'made' : 'none');
  }

  /**
   * Create your site (wallet spec 19). The confirmation box asks first: a
   * site cannot be deleted, and from then on the person's name and
   * picture stand under People. Then this wallet makes the site's keys, a
   * pair for the masterpod's lock of the pictures and the secret that
   * opens the posts, wraps the secret to this pod's own chat key, and
   * sends /create-personal-site. Then the keys are kept in this wallet's
   * memory and the new site opens. A site that is there already (409)
   * opens too.
   */
  protected async createSite(): Promise<void> {
    const me = this.session.anopodId();
    if (this.creating() || me === null) return;
    const words = this.t().sites;
    const yes = await askConfirm(this.dialog, { title: words.createSiteTitle, lines: [], notes: [words.createSiteText], confirmLabel: words.createSite });
    if (!yes || this.creating() || this.left || this.session.anopodId() !== me) return;
    this.creating.set(true);
    this.createError.set(null);
    try {
      const made = await this.siteKeys.newSite();
      const res = await this.api.createPersonalSite(made.publicKey, made.siteKey);
      if (this.left || this.session.anopodId() !== me) return;
      if (res.ok) await made.keep();
      if (res.ok || (res.status === 409 && refusalOf(res) === 'site already made')) {
        this.ownSite.set('made');
        await this.router.navigate(['/sites', 'personal', me]);
      } else {
        this.createError.set(reasonOf(res));
      }
    } catch (err) {
      this.createError.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.creating.set(false);
    }
  }

  /** The People tab's search box changed: the list is read again ROOM_SEARCH_DEBOUNCE_MS after the last key, quietly. */
  protected peopleSearchTyped(text: string): void {
    this.peopleSearch.set(text);
    if (this.peopleTimer !== null) clearTimeout(this.peopleTimer);
    this.peopleTimer = setTimeout(() => void this.loadPeople(true), ROOM_SEARCH_DEBOUNCE_MS);
  }

  /** The personal sites for what the People tab's search box holds: the first SITES_PAGE, the most followed first, in place of the ones shown; as load() does it for the businesses. */
  protected async loadPeople(quiet = false): Promise<void> {
    if (this.peopleTimer !== null) clearTimeout(this.peopleTimer);
    this.peopleTimer = null;
    const read = ++this.peopleReads;
    const search = this.peopleSearch().trim();
    this.loadingPeople.set(true);
    this.peopleError.set(null);
    try {
      const res = await this.api.listPersonalSites({ search, limit: SITES_PAGE }, quiet);
      if (read !== this.peopleReads) return;
      if (res.ok) {
        this.ownSiteSaid(res.body.ownPersonalSite);
        this.people.set(res.body.sites);
        this.peopleFor.set(search);
        this.peopleFetched = res.body.sites.length;
        this.morePeople.set(res.body.sites.length >= SITES_PAGE);
        this.peopleLoaded.set(true);
      } else {
        this.peopleError.set(reasonOf(res));
      }
    } catch (err) {
      if (read === this.peopleReads) this.peopleError.set(err instanceof Error ? err.message : String(err));
    } finally {
      if (read === this.peopleReads) this.loadingPeople.set(false);
    }
  }

  /** Show more under the personal sites: the next SITES_PAGE for the search word on the screen, as loadMore() does it for the businesses. */
  protected async loadMorePeople(): Promise<void> {
    if (this.loadingPeople()) return;
    const read = this.peopleReads;
    this.loadingPeople.set(true);
    this.peopleError.set(null);
    try {
      const res = await this.api.listPersonalSites({ search: this.peopleFor(), limit: SITES_PAGE, offset: this.peopleFetched });
      if (read !== this.peopleReads) return;
      if (res.ok) {
        const shown = new Set(this.people().map((site) => site.anopodId));
        this.people.update((list) => [...list, ...res.body.sites.filter((site) => !shown.has(site.anopodId))]);
        this.peopleFetched += res.body.sites.length;
        this.morePeople.set(res.body.sites.length >= SITES_PAGE);
      } else {
        this.peopleError.set(reasonOf(res));
      }
    } catch (err) {
      if (read === this.peopleReads) this.peopleError.set(err instanceof Error ? err.message : String(err));
    } finally {
      if (read === this.peopleReads) this.loadingPeople.set(false);
    }
  }

  /** The search box changed: the list is read again ROOM_SEARCH_DEBOUNCE_MS after the last key, quietly. */
  protected searchTyped(text: string): void {
    this.search.set(text);
    if (this.searchTimer !== null) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.load(true), ROOM_SEARCH_DEBOUNCE_MS);
  }

  /** /list-sites for what the search box holds: the first SITES_PAGE sites, the most followed first, in place of the sites shown. An answer that a later read overtook is dropped. Only a read that came back marks the list as read: a refused one brings no line for an empty list. */
  protected async load(quiet = false): Promise<void> {
    if (this.searchTimer !== null) clearTimeout(this.searchTimer);
    this.searchTimer = null;
    const read = ++this.reads;
    const search = this.search().trim();
    this.loading.set(true);
    this.findError.set(null);
    try {
      const res = await this.api.listSites({ search, limit: SITES_PAGE }, quiet);
      if (read !== this.reads) return;
      if (res.ok) {
        this.ownSiteSaid(res.body.ownPersonalSite);
        this.found.set(res.body.sites);
        this.foundFor.set(search);
        this.fetched = res.body.sites.length;
        this.more.set(res.body.sites.length >= SITES_PAGE);
        this.foundLoaded.set(true);
      } else {
        this.findError.set(reasonOf(res));
      }
    } catch (err) {
      if (read === this.reads) this.findError.set(err instanceof Error ? err.message : String(err));
    } finally {
      if (read === this.reads) this.loading.set(false);
    }
  }

  /** Show more: the next SITES_PAGE sites for the search word on the screen, added under the sites shown. A site already shown is left out: the order goes by the number of followers, which can move between two reads. The answer is dropped when a new first read was started meanwhile. */
  protected async loadMore(): Promise<void> {
    if (this.loading()) return;
    const read = this.reads;
    this.loading.set(true);
    this.findError.set(null);
    try {
      const res = await this.api.listSites({ search: this.foundFor(), limit: SITES_PAGE, offset: this.fetched });
      if (read !== this.reads) return;
      if (res.ok) {
        const shown = new Set(this.found().map((site) => site.anopodId));
        this.found.update((list) => [...list, ...res.body.sites.filter((site) => !shown.has(site.anopodId))]);
        this.fetched += res.body.sites.length;
        this.more.set(res.body.sites.length >= SITES_PAGE);
      } else {
        this.findError.set(reasonOf(res));
      }
    } catch (err) {
      if (read === this.reads) this.findError.set(err instanceof Error ? err.message : String(err));
    } finally {
      if (read === this.reads) this.loading.set(false);
    }
  }

  /** The sites this pod follows, the one followed last first: /list-sites with `followed`, up to the masterpod's most for one read. One read brings three lists: the businesses, the people, and the personal sites this pod has asked to follow and that have not answered. */
  protected async loadFollowed(): Promise<void> {
    if (this.loadingFollowed()) return;
    this.loadingFollowed.set(true);
    this.followedError.set(null);
    try {
      const res = await this.api.listFollowedSites(200);
      if (res.ok) {
        this.ownSiteSaid(res.body.ownPersonalSite);
        this.followed.set(res.body.sites);
        // A masterpod of before answers the business sites alone: the two other lists are then empty.
        this.followedPeople.set(res.body.personal ?? []);
        this.requested.set(res.body.requested ?? []);
        this.followedLoaded.set(true);
      } else {
        this.followedError.set(reasonOf(res));
      }
    } catch (err) {
      this.followedError.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.loadingFollowed.set(false);
    }
  }
}
