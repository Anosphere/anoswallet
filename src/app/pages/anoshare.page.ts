import { Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { AvatarComponent } from '../components/avatar.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { AnoShareNow, AnoShareService, shareErrorOf } from '../services/anoshare.service';
import { LanguageService } from '../services/language.service';
import { Profile } from '../services/masterpod-api.service';

/** A circle's name has at most this many characters: the masterpod takes the bytes of that many. The box takes no more. */
export const CIRCLE_NAME_MAX_CHARS = 40;

/**
 * The anoShare page, at /anopod/share: the keepers that other members
 * share with this person, and this person's own anoCircles. It is
 * reached by the icon anoShare of the anoPod page, and by a tap on the
 * notification of an invitation or of its answer. A business pod has no
 * such page.
 *
 * An anoCircle, a circle for short, is a list of people that belongs to
 * one member. A member shares a keeper with one or more of their
 * circles, on the page of that keeper (keeper.page), and the people in
 * those circles see it here.
 *
 * The first part, "Shared with you", lists the invitations that are not
 * answered yet, each with Accept and Decline, and under them the members
 * who share keepers with this person, each with their picture, their
 * name and how many keepers they share. Accept asks once in the
 * confirmation box. It is one answer to that member: whatever they share
 * later, this person is not asked again. A tap on a member's line leads
 * to the page of what that member shares (shared-keepers.page), and the
 * menu of the line has "Stop seeing <name>'s keepers", which asks in the
 * confirmation box. Nothing here names a circle of another member's.
 *
 * The second part, "Your anoCircles", lists this person's own circles,
 * each with the number of its people, and the button "New anoCircle",
 * which opens a box for the new circle's name. A tap on a circle leads
 * to its page (anocircle.page). Every member has four circles from the
 * start, which this wallet makes at the first read (anoshare.service).
 *
 * The page reads what it shows when it opens (/list-anoshare) and after
 * each of its taps. It also reads again by itself when the pod's number
 * of anoShare is another one, which is the case when somebody invited
 * this person, answered an invitation or shared a keeper
 * (anoshare.service). It is read again at every opening.
 */
@Component({
  selector: 'app-anoshare-page',
  imports: [RouterLink, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatMenuModule, MatProgressBarModule, AvatarComponent],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().anoshare.title }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        @if (found(); as now) {
          <h2>{{ t().anoshare.sharedWithYou }}</h2>
          @for (one of now.invites; track one.owner.anopodId) {
            <div class="person invite">
              <app-avatar [anopodId]="one.owner.anopodId" [username]="one.owner.username" [size]="40" />
              <span class="texts">
                <span class="name">{{ one.owner.firstName }} {{ one.owner.lastName }}</span>
                <span class="muted">{{ t().anoshare.wantsToShare(one.owner.username) }}</span>
              </span>
              <span class="answers">
                <button mat-flat-button type="button" (click)="accept(one.owner)" [disabled]="busy()">{{ t().anoshare.accept }}</button>
                <button mat-button type="button" (click)="decline(one.owner)" [disabled]="busy()">{{ t().anoshare.decline }}</button>
              </span>
            </div>
          }
          @for (one of now.sharing; track one.owner.anopodId) {
            <div class="person">
              <a class="line" [routerLink]="['/anopod/share/people', one.owner.anopodId]">
                <app-avatar [anopodId]="one.owner.anopodId" [username]="one.owner.username" [size]="40" />
                <span class="texts">
                  <span class="name">{{ one.owner.firstName }} {{ one.owner.lastName }}</span>
                  <span class="muted">{{ t().anoshare.keepersShared(one.keepers) }}</span>
                </span>
              </a>
              <button mat-icon-button type="button" [matMenuTriggerFor]="menu" [attr.aria-label]="t().anoshare.menuOf(one.owner.username)"><mat-icon>more_vert</mat-icon></button>
              <mat-menu #menu="matMenu">
                <button mat-menu-item type="button" (click)="stopSeeing(one.owner)" [disabled]="busy()">{{ t().anoshare.stopSeeing(one.owner.username) }}</button>
              </mat-menu>
            </div>
          }
          @if (now.invites.length === 0 && now.sharing.length === 0) {
            <p class="muted">{{ t().anoshare.nobodyShares }}</p>
          }

          <h2>{{ t().anoshare.yourCircles }}</h2>
          <p>{{ t().anoshare.circlesWhat }}</p>
          @for (circle of now.circles; track circle.circleId) {
            <a class="person line" [routerLink]="['/anopod/share/circles', circle.circleId]">
              <span class="round"><mat-icon>group</mat-icon></span>
              <span class="texts">
                <span class="name">{{ circle.name ?? t().anoshare.circleNoName }}</span>
                <span class="muted">{{ t().anoshare.peopleIn(circle.people) }}</span>
              </span>
              <mat-icon class="muted">chevron_right</mat-icon>
            </a>
          }
          @if (naming()) {
            <form class="new" (ngSubmit)="create()">
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>{{ t().anoshare.circleName }}</mat-label>
                <input matInput name="name" [maxlength]="nameMaxChars" [ngModel]="name()" (ngModelChange)="name.set($event)" autocomplete="off" />
              </mat-form-field>
              <button mat-flat-button type="submit" [disabled]="busy() || !name().trim()">{{ t().common.save }}</button>
              <button mat-button type="button" (click)="naming.set(false)" [disabled]="busy()">{{ t().common.cancel }}</button>
            </form>
          } @else if (now.circles.length < now.circlesMax) {
            <button mat-stroked-button type="button" class="add" (click)="startNew()" [disabled]="busy()"><mat-icon>add</mat-icon>{{ t().anoshare.newCircle }}</button>
          } @else {
            <p class="muted">{{ t().anoshare.circlesFull(now.circlesMax) }}</p>
          }
          @if (said(); as text) {
            <p role="status" [class.error]="text.failed">{{ text.text }}</p>
          }
        } @else if (failed()) {
          <p class="error">{{ t().anoshare.notLoaded }}</p>
          <button mat-button type="button" (click)="load()">{{ t().common.retry }}</button>
        } @else {
          <mat-progress-bar mode="indeterminate" />
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    h2 { margin: 20px 0 4px; font-size: 1rem; font-weight: 500; }
    h2:first-child { margin-top: 8px; }
    p { line-height: 1.4; overflow-wrap: anywhere; }
    .person { display: flex; align-items: center; gap: 12px; padding: 8px 0; }
    .invite { flex-wrap: wrap; }
    .line { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; color: var(--mat-sys-on-surface); text-decoration: none; }
    .texts { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow-wrap: anywhere; }
    .name { font-weight: 500; }
    .answers { display: flex; align-items: center; gap: 4px; flex: none; }
    .invite .answers { flex-basis: 100%; justify-content: flex-end; }
    .round { flex: none; width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--mat-sys-primary-container); color: var(--mat-sys-on-primary-container); }
    .new { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 12px 0 4px; }
    .new mat-form-field { flex: 1; min-width: 200px; }
    .add { margin: 12px 0 4px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class AnoSharePage {
  private readonly share = inject(AnoShareService);
  private readonly dialog = inject(MatDialog);
  protected readonly t = inject(LanguageService).words;

  protected readonly nameMaxChars = CIRCLE_NAME_MAX_CHARS;

  /** What the page shows, as the last read brought it; null until one did. */
  protected readonly found = signal<AnoShareNow | null>(null);
  /** The first read failed: one sentence with Retry. */
  protected readonly failed = signal(false);
  /** The box for a new circle's name is open. */
  protected readonly naming = signal(false);
  /** What stands in that box. */
  protected readonly name = signal('');
  /** What became of the last tap; null while there is nothing to say. */
  protected readonly said = signal<{ text: string; failed: boolean } | null>(null);
  /** A request of a tap is on its way: every button is off. */
  protected readonly busy = signal(false);
  /** The reads counted, so that an answer that comes after a newer read began is dropped. */
  private reads = 0;
  /** The page was left: an answer that comes now changes nothing. */
  private left = false;

  constructor() {
    void this.load();
    // Somebody invited this person, answered an invitation, or shared a keeper: the pod's number of anoShare is another one, and the page reads again.
    let number = this.share.number();
    effect(() => {
      const now = this.share.number();
      if (now !== number) untracked(() => void this.load(true));
      number = now;
    });
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
    });
  }

  /** Reads what the page shows. What stands on the screen stays until the answer is there, and after a read that the page made by itself (`quiet`) also when none came. */
  protected async load(quiet = false): Promise<void> {
    const read = ++this.reads;
    if (!quiet) this.failed.set(false);
    const now = await this.share.read(quiet);
    if (read !== this.reads || this.left) return;
    if (now !== null) this.found.set(now);
    else if (!quiet) {
      this.found.set(null);
      this.failed.set(true);
    }
  }

  /** "Accept": the confirmation box says first what a yes means, and then the yes is sent. It is one yes to that member. */
  protected async accept(owner: Profile): Promise<void> {
    const words = this.t().anoshare;
    if (!(await askConfirm(this.dialog, { title: words.acceptTitle(owner.username), lines: [], notes: [words.acceptText(owner.username)], confirmLabel: words.accept }))) return;
    await this.act(async () => {
      const res = await this.share.answer(owner.anopodId, true);
      await this.load();
      if (res.ok) return null;
      return { text: res.status === 404 ? words.invitationGone : words.failed, failed: true };
    });
  }

  /** "Decline": the invitation is answered with no. */
  protected decline(owner: Profile): Promise<void> {
    return this.act(async () => {
      const res = await this.share.answer(owner.anopodId, false);
      await this.load();
      return res.ok ? null : { text: this.t().anoshare.failed, failed: true };
    });
  }

  /** "Stop seeing <name>'s keepers": the confirmation box asks first, with the red second button. */
  protected async stopSeeing(owner: Profile): Promise<void> {
    const words = this.t().anoshare;
    if (!(await askConfirm(this.dialog, { title: words.stopSeeing(owner.username), lines: [], notes: [words.stopSeeingText(owner.username)], confirmLabel: words.stopSeeingConfirm, danger: true }))) return;
    await this.act(async () => {
      const res = await this.share.leave(owner.anopodId);
      await this.load();
      return res.ok ? null : { text: words.failed, failed: true };
    });
  }

  /** "New anoCircle": the box for the name opens, empty. */
  protected startNew(): void {
    this.name.set('');
    this.said.set(null);
    this.naming.set(true);
  }

  /** Save in that box: the circle is made with the name as it was typed, without the spaces around it. */
  protected create(): Promise<void> {
    const name = this.name().trim();
    if (!name) return Promise.resolve();
    return this.act(async () => {
      const words = this.t().anoshare;
      const res = await this.share.create(name);
      if (res !== null && res.ok) {
        this.naming.set(false);
        await this.load();
        return null;
      }
      const full = res !== null && shareErrorOf(res) === 'no circle left';
      if (full) await this.load();
      return { text: full ? words.circlesFull(this.found()?.circlesMax ?? 0) : words.failed, failed: true };
    });
  }

  /** One request of a tap: the buttons are off until it has ended, and the page says what became of it. */
  private async act(run: () => Promise<{ text: string; failed: boolean } | null>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.said.set(null);
    try {
      const said = await run();
      if (!this.left) this.said.set(said);
    } catch {
      if (!this.left) this.said.set({ text: this.t().anoshare.failed, failed: true });
    } finally {
      this.busy.set(false);
    }
  }
}
