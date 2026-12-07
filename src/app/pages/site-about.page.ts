import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { SITE_ABOUT_MAX_CHARS } from '../constants';
import { LanguageService } from '../services/language.service';
import { reasonOf } from '../services/log.service';
import { MasterpodApiService, PersonalSiteItem, SiteItem } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { refusalOf, siteLink } from '../sites';

/**
 * About, the page of a site's owner for the few lines about themselves
 * or about their business: at /sites/personal/<the personal anoPod's
 * id>/about for a person's own site and at /sites/<the business pod's
 * id>/about for a business's own site, in every edition. It is reached
 * from the button About on the owner's own site page (personal-site.page,
 * site.page). An address that names another pod's site leads on to that
 * site's page: everybody else reads a site's few lines on the site
 * itself.
 *
 * Under the link back to the site: the sentences on what the site is and
 * who can read what; then the owner's few lines as everybody reads them
 * on the site, or one sentence when there are none yet; then Edit. Edit
 * puts the lines into a text box of SITE_ABOUT_MAX_CHARS characters in
 * their place, with Save and Cancel, as Edit does on a post. Save sends
 * /set-site-about: the box closes, the lines stand as they were saved,
 * and "Saved." stands beside Edit. Cancel closes the box and keeps the
 * lines as they were. Lines that were typed and not saved are gone when
 * the page is left; nothing asks first, as with a post's Edit.
 *
 * A business whose license is not paid reads its lines here and has no
 * Edit: the masterpod takes no new lines from it. When the license ran
 * out while the box stood open, Save is refused with a sentence.
 *
 * The page reads /get-site when it opens and by Retry after a read that
 * failed, and nothing on a timer. A refusal of Save is drawn under its
 * button.
 */
@Component({
  selector: 'app-site-about-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule],
  template: `
    @if (site(); as s) {
      <section class="page">
        <a class="back" [routerLink]="link(s)"><mat-icon>arrow_back</mat-icon> {{ t().site.backToYourSite }}</a>
        <h1>{{ t().site.about }}</h1>
        <p class="what">{{ s.kind === 'personal' ? t().site.yoursPersonal : t().site.yours }}</p>
        <h2>{{ s.kind === 'personal' ? t().site.aboutLabelPersonal : t().site.aboutLabel }}</h2>
        @if (canEdit(s)) {
          <p class="muted hint">{{ s.kind === 'personal' ? t().site.aboutHintPersonal : t().site.aboutHint }}</p>
        }
        @if (editing()) {
          <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
            <textarea matInput rows="4" [maxlength]="aboutMax" [attr.aria-label]="s.kind === 'personal' ? t().site.aboutLabelPersonal : t().site.aboutLabel" [ngModel]="text()" (ngModelChange)="text.set($event)"></textarea>
          </mat-form-field>
          <div class="buttons">
            <button mat-flat-button type="button" (click)="save()" [disabled]="busy() || text() === s.about">{{ t().common.save }}</button>
            <button mat-button type="button" (click)="cancel()" [disabled]="busy()">{{ t().common.cancel }}</button>
          </div>
        } @else {
          @if (s.about) {
            <p class="text">{{ s.about }}</p>
          } @else {
            <p class="muted">{{ t().site.aboutEmpty }}</p>
          }
          @if (canEdit(s)) {
            <div class="buttons">
              <button mat-stroked-button type="button" (click)="edit(s)">{{ t().site.edit }}</button>
              @if (saved()) {
                <span class="muted">{{ t().site.saved }}</span>
              }
            </div>
          }
        }
        @if (error(); as text) {
          <p class="error">{{ text }}</p>
        }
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
    .wide { width: 100%; }
    .hint { margin: 0 0 8px; font-size: 13px; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
    .text { white-space: pre-wrap; overflow-wrap: anywhere; margin: 4px 0 8px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class SiteAboutPage {
  /** The pod whose site this is, from the address: the page stands only for the pod of the session. */
  readonly anopodId = input.required<string>();
  /** True at the address of a personal site's About page, from the route's own data; the address of a business's has none. It says which site page an address with another pod's id leads on to. */
  readonly personal = input<boolean>();

  private readonly session = inject(SessionService);
  private readonly api = inject(MasterpodApiService);
  private readonly router = inject(Router);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  protected readonly aboutMax = SITE_ABOUT_MAX_CHARS;

  /** The site as the masterpod last answered it, a person's or a business's; null until the first answer. */
  protected readonly site = signal<SiteItem | PersonalSiteItem | null>(null);
  /** The masterpod has no site for this pod. */
  protected readonly notFound = signal(false);
  /** The reason of a read of the site that failed, or of a Save that was refused. */
  protected readonly error = signal<string | null>(null);
  /** The text box stands in the lines' place, and what it holds. */
  protected readonly editing = signal(false);
  protected readonly text = signal('');
  /** The last Save went through, and nothing was changed since: "Saved." stands beside Edit. */
  protected readonly saved = signal(false);
  /** Save is on its way: the two buttons wait. */
  protected readonly busy = signal(false);
  /** The reads counted, so an answer that a later read overtook, or that comes after the address has moved on, is dropped. */
  private reads = 0;

  constructor() {
    // The site is read when the page opens. When the address names another pod than the session's, nothing is read, and the address moves on to that pod's site.
    effect(() => {
      const anopodId = this.anopodId();
      untracked(() => {
        this.reads += 1;
        this.site.set(null);
        this.notFound.set(false);
        this.error.set(null);
        this.editing.set(false);
        this.saved.set(false);
        if (anopodId !== this.session.anopodId()) {
          void this.router.navigate(siteLink({ anopodId, kind: this.personal() === true ? 'personal' : undefined }), { replaceUrl: true });
          return;
        }
        void this.load();
      });
    });
    // An answer that comes after the page was left is dropped, as one that a later read overtook is.
    inject(DestroyRef).onDestroy(() => {
      this.reads += 1;
    });
  }

  /** Where the site's own page is: the link back. */
  protected link(site: SiteItem | PersonalSiteItem): string[] {
    return siteLink(site);
  }

  /** Whether the owner can change the lines: a person always, a business while its license is paid. */
  protected canEdit(site: SiteItem | PersonalSiteItem): boolean {
    return site.kind === 'personal' || site.active;
  }

  /** The site, from the masterpod: when the page opens, and by Retry. A 404 means that this pod has no site, and so does a 400. */
  protected async load(): Promise<void> {
    const read = ++this.reads;
    this.error.set(null);
    this.notFound.set(false);
    try {
      const res = await this.api.getSite(this.anopodId());
      if (read !== this.reads) return;
      if (res.ok) {
        this.site.set(res.body.site);
      } else if (res.status === 404 || res.status === 400) {
        this.site.set(null);
        this.notFound.set(true);
      } else {
        this.error.set(reasonOf(res));
      }
    } catch (err) {
      if (read === this.reads) this.error.set(err instanceof Error ? err.message : String(err));
    }
  }

  /** Edit: the lines go into the text box, which takes their place. */
  protected edit(site: SiteItem | PersonalSiteItem): void {
    this.text.set(site.about);
    this.error.set(null);
    this.saved.set(false);
    this.editing.set(true);
  }

  /** Cancel: the box closes, and the lines stand as they were. */
  protected cancel(): void {
    this.error.set(null);
    this.editing.set(false);
  }

  /** Save: /set-site-about with what the box holds; an empty box takes the lines away. A good answer closes the box, and the lines stand as the masterpod stored them. A refusal leaves the box open with what was typed, and its reason under the buttons; the refusal for a license that is not paid is told in a sentence. An answer that comes after the address has moved on is dropped. */
  protected async save(): Promise<void> {
    if (this.busy()) return;
    const read = this.reads;
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await this.api.setSiteAbout(this.text());
      if (read !== this.reads) return;
      if (res.ok) {
        this.site.update((site) => (site && site.anopodId === res.body.anopodId ? { ...site, about: res.body.about } : site));
        this.editing.set(false);
        this.saved.set(true);
      } else {
        this.error.set(refusalOf(res) === 'license not paid' ? this.t().site.licenseNotPaid : reasonOf(res));
      }
    } catch (err) {
      if (read === this.reads) this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }
}
