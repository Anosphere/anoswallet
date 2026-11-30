import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterLink } from '@angular/router';
import { AvatarComponent } from '../components/avatar.component';
import { ROOM_SEARCH_DEBOUNCE_MS, SITES_PAGE } from '../constants';
import { LanguageService } from '../services/language.service';
import { reasonOf } from '../services/log.service';
import { MasterpodApiService, SiteRow } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';

/**
 * Sites (wallet spec 16.1; masterpod spec 41.3), at /sites, in every
 * edition: the sites of the business pods. A site is the page of a
 * business that every anoPod can read and follow. The page says so first,
 * then has two tabs.
 *
 * Find sites: a search box, read a moment after the last key, and the
 * sites from /list-sites, the most followed first, SITES_PAGE at a time,
 * with Show more under them while the last read came back full, as the
 * chat's Find public rooms works. Following: the sites this anoPod
 * follows, the one followed last first, read when the tab opens.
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
 */
/**
 * What the Sites page had open when it was last left, and for which pod:
 * the tab (0 Find sites, 1 Following) and the search word. Kept in the
 * page's memory alone, so a new load of the wallet starts with Find sites
 * and an empty box; and taken up only by the pod that left it.
 */
let remembered: { anopodId: string; tab: number; search: string } | null = null;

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
      }
      <mat-tab-group [selectedIndex]="tab()" (selectedIndexChange)="tabChanged($event)">
        <mat-tab [label]="t().sites.tabFind">
          <div class="tab">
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
        <mat-tab [label]="t().sites.tabFollowing">
          <div class="tab">
            @if (followedError(); as text) {
              <p class="error">{{ text }}</p>
            }
            @for (site of followed(); track site.anopodId) {
              <ng-container [ngTemplateOutlet]="siteRow" [ngTemplateOutletContext]="{ $implicit: site }" />
            } @empty {
              @if (followedLoaded()) {
                <p class="muted">{{ t().sites.noneFollowed }}</p>
              }
            }
            <button mat-button type="button" (click)="loadFollowed()" [disabled]="loadingFollowed()">{{ t().common.refresh }}</button>
          </div>
        </mat-tab>
      </mat-tab-group>
    </section>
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
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class SitesPage {
  protected readonly session = inject(SessionService);
  private readonly api = inject(MasterpodApiService);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  /** The open tab: 0 Find sites, 1 Following. */
  protected readonly tab = signal(0);
  /** What the search box holds. */
  protected readonly search = signal('');
  /** The sites of Find sites, as the masterpod orders them. */
  protected readonly found = signal<SiteRow[]>([]);
  /** The search word the sites on the screen were read for; empty for no search. */
  protected readonly foundFor = signal('');
  /** A read of the sites has come back, with sites or with none, so the line for an empty list may show. A refused read does not count. */
  protected readonly foundLoaded = signal(false);
  /** A read of Find sites is running. */
  protected readonly loading = signal(false);
  /** The last read came back full, so more sites may be there: Show more stands under the list. */
  protected readonly more = signal(false);
  /** A refused read of Find sites, said in the tab. */
  protected readonly findError = signal<string | null>(null);
  /** The sites this pod follows, the same way. */
  protected readonly followed = signal<SiteRow[]>([]);
  protected readonly followedLoaded = signal(false);
  protected readonly loadingFollowed = signal(false);
  protected readonly followedError = signal<string | null>(null);
  /** The first reads counted, so an answer that a later read overtook is dropped. */
  private reads = 0;
  /** How many sites the masterpod has handed out for the search word on the screen: where Show more goes on. */
  private fetched = 0;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    // The tab and the search word of the last time, when the same pod left them (`remembered` above).
    const anopodId = this.session.anopodId();
    if (remembered !== null && remembered.anopodId === anopodId) {
      this.tab.set(remembered.tab);
      this.search.set(remembered.search);
    }
    void this.load();
    if (this.tab() === 1) void this.loadFollowed();
    inject(DestroyRef).onDestroy(() => {
      if (this.searchTimer !== null) clearTimeout(this.searchTimer);
      remembered = anopodId === null ? null : { anopodId, tab: this.tab(), search: this.search() };
    });
  }

  /** The sites this pod follows are read each time their tab opens, and when the page opens on that tab: so a follow or an unfollow on a site's page shows on the way back. */
  protected tabChanged(index: number): void {
    this.tab.set(index);
    if (index === 1) void this.loadFollowed();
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

  /** The sites this pod follows, the one followed last first: /list-sites with `followed`, up to the masterpod's most for one read. */
  protected async loadFollowed(): Promise<void> {
    if (this.loadingFollowed()) return;
    this.loadingFollowed.set(true);
    this.followedError.set(null);
    try {
      const res = await this.api.listSites({ followed: true, limit: 200 });
      if (res.ok) {
        this.followed.set(res.body.sites);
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
