import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Router } from '@angular/router';
import { LanguageService } from '../services/language.service';
import { reasonOf } from '../services/log.service';
import { MasterpodApiService, Profile } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';

/**
 * The vouching page of a business pod (wallet spec 14.3; masterpod spec
 * 39.4), at /vouching when the anoPod of the session is a business pod, in
 * the personal Vouching page's place. No seed vouches for a business pod:
 * it asks the moderators, and the request names the personal anoPod of the
 * person behind the business.
 *
 * What the page shows follows the pod's status, which the shell reads
 * every five seconds, so the page changes by itself:
 *
 * - No request open: how it works, a search by the exact username
 *   (/search-usernames, which no other page sends any more: here a
 *   person names their own anoPod, and the request names it for
 *   good), the person found with their picture, and the button that
 *   sends /request-business-vouch. After a decline, a line in front
 *   says so and that the pod can ask again.
 * - A request open: since when, which anoPod it names, how many of the two
 *   moderators have approved, and three things to expect: a moderator
 *   sends the personal anoPod a chat request, a moderator's username
 *   starts with the word moderator, and a moderator never asks for anos.
 *   A last line says what happens when the wrong anoPod was named: an
 *   open request cannot be changed or taken back, only declined.
 * - Vouched: the headline, what "pending anoCheck" means with the day it
 *   ends, and Continue. Three rows of the Notifications page lead here for
 *   good, also when the pod has long finished its setup. So Continue goes
 *   where the wallet's next-step rule says (SessionService.nextStep): to
 *   the birth record until the setup is done, then to a recovery step
 *   that is still open, and to the wallet after those; and the line under
 *   the headline says "You can continue to the next step." only until the
 *   setup is done.
 */
@Component({
  selector: 'app-business-vouching-page',
  imports: [FormsModule, MatCardModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().businessVouching.title }}</mat-card-title>
        @if (!session.vouched()) {
          <mat-card-subtitle>{{ t().businessVouching.subtitle }}</mat-card-subtitle>
        }
      </mat-card-header>
      <mat-card-content>
        @if (session.vouched()) {
          <div class="vouched">
            <h2 class="headline">{{ t().businessVouching.approvedHeadline }}</h2>
            <p class="lead">{{ session.setupComplete() ? t().businessVouching.approvedDone : t().businessVouching.approvedLead }}</p>
            @if (business()?.anoCheck === 'checked') {
              <p>{{ t().businessVouching.checked }}</p>
            } @else if (business()?.anoCheckedAt; as day) {
              <p>{{ t().businessVouching.pending(dayOf(day)) }}</p>
            }
            <button mat-flat-button type="button" class="big" (click)="continue()">{{ t().common.continue }}</button>
          </div>
        } @else if (business()?.requestedAt; as asked) {
          <h3>{{ t().businessVouching.waitingTitle }}</h3>
          <p class="status">{{ t().businessVouching.waiting(lang.dateTime(asked), business()?.person?.username ?? '') }}</p>
          <p class="status">{{ t().businessVouching.approvals(business()?.approvals ?? 0) }}</p>
          <h3>{{ t().businessVouching.expectTitle }}</h3>
          <ul class="expect">
            <li>{{ t().businessVouching.expect1(business()?.person?.username ?? '') }}</li>
            <li>{{ t().businessVouching.expect2 }}</li>
            <li>{{ t().businessVouching.expect3 }}</li>
          </ul>
          <p class="muted">{{ t().businessVouching.waitNote }}</p>
          <p class="muted">{{ t().businessVouching.wrongPerson }}</p>
        } @else {
          @if (business()?.declinedAt; as declined) {
            <p class="status declined">{{ t().businessVouching.declined(dayOf(declined)) }}</p>
          }
          <section class="how">
            <h3>{{ t().businessVouching.howTitle }}</h3>
            <p>{{ t().businessVouching.how1 }}</p>
            <p>{{ t().businessVouching.how2 }}</p>
            <p>{{ t().businessVouching.how3 }}</p>
          </section>

          <h3>{{ t().businessVouching.findTitle }}</h3>
          <p>{{ t().businessVouching.findText }}</p>
          <div class="row">
            <mat-form-field appearance="outline">
              <mat-label>{{ t().common.username }}</mat-label>
              <input matInput [ngModel]="searchName()" (ngModelChange)="searchName.set($event)" (keyup.enter)="search()" autocapitalize="none" autocorrect="off" spellcheck="false" />
            </mat-form-field>
            <button mat-stroked-button type="button" (click)="search()" [disabled]="busy() || !searchName().trim()">{{ t().common.search }}</button>
          </div>
          @if (error(); as text) {
            <p class="error">{{ text }}</p>
          }
          @if (found(); as profile) {
            <mat-card appearance="outlined" class="profile">
              <mat-card-content class="profile-body">
                @if (profile.selfie; as selfie) {
                  <img class="selfie" [src]="'data:' + selfie.contentType + ';base64,' + selfie.image" [alt]="t().common.selfie" />
                }
                <div class="name">{{ profile.firstName }} {{ profile.lastName }} <code>{{ profile.username }}</code></div>
              </mat-card-content>
              <mat-card-actions>
                <button mat-flat-button type="button" (click)="sendRequest()" [disabled]="busy()">{{ t().businessVouching.thisIsMe }}</button>
              </mat-card-actions>
            </mat-card>
          }
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    p, .expect { max-width: 640px; }
    .vouched { text-align: center; padding: 24px 0; }
    .vouched p { margin-left: auto; margin-right: auto; }
    .headline { font-size: 2rem; font-weight: 500; line-height: 1.3; margin: 0 0 8px; }
    .lead { font-size: 1.125rem; margin: 0 0 16px; }
    .big { height: 52px; font-size: 1.125rem; padding: 0 40px; margin-top: 8px; }
    .expect { padding-left: 20px; }
    .expect li { margin-bottom: 4px; }
    .declined { font-weight: 500; }
    .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .profile { max-width: 520px; margin-top: 8px; }
    .profile-body { display: flex; gap: 16px; align-items: center; }
    .selfie { width: 96px; height: 96px; object-fit: cover; border-radius: 8px; }
    .name { font-weight: 500; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class BusinessVouchingPage {
  protected readonly session = inject(SessionService);
  private readonly api = inject(MasterpodApiService);
  private readonly router = inject(Router);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  /** The business pod's part of the status: its facts and where its vouching stands. */
  protected readonly business = this.session.business;
  protected readonly searchName = signal('');
  protected readonly found = signal<Profile | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected async search(): Promise<void> {
    const username = this.searchName().trim().toLowerCase();
    if (!username) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await this.api.searchUsernames(username);
      this.found.set(res.ok ? res.body : null);
      if (!res.ok) this.error.set(reasonOf(res));
    } finally {
      this.busy.set(false);
    }
  }

  /** /request-business-vouch with the anoPod that was found, then the status read again, which turns the page to its waiting view; should that read fail, the waiting view is drawn from the request's own answer. The refusal for an anoPod that cannot be named is told in a sentence; any other shows as it came. */
  protected async sendRequest(): Promise<void> {
    const person = this.found();
    if (!person) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await this.api.requestBusinessVouch(person.anopodId);
      if (!res.ok) {
        this.error.set(res.status === 409 && /not a personal anopod/.test(reasonOf(res)) ? this.t().businessVouching.notPersonal : reasonOf(res));
        return;
      }
      this.found.set(null);
      this.searchName.set('');
      const status = await this.api.checkAnopodStatus();
      const now = this.session.status();
      if (status.ok) {
        this.session.status.set(status.body);
      } else if (now?.business) {
        // The request is written. The shell's next read, five seconds later, brings the masterpod's own status.
        this.session.status.set({ ...now, business: { ...now.business, person: { anopodId: person.anopodId, username: person.username }, requestedAt: res.body.requestedAt, approvals: 0 } });
      }
    } finally {
      this.busy.set(false);
    }
  }

  /** A moment as its day, in the app's language: "Feb 28, 2027". */
  protected dayOf(moment: string): string {
    return new Date(moment).toLocaleDateString(this.lang.tag(), { dateStyle: 'medium' });
  }

  /** On to where the next-step rule says: /identity until the setup is done, the recovery steps or the wallet after it. */
  protected continue(): void {
    void this.router.navigateByUrl(this.session.nextStep());
  }
}
