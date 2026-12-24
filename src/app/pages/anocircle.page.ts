import { Component, DestroyRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';
import { AvatarComponent } from '../components/avatar.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { PersonSearchComponent } from '../components/person-search.component';
import { AnoShareService, shareErrorOf } from '../services/anoshare.service';
import { LanguageService } from '../services/language.service';
import { AnoCirclePeople, AnoCirclePerson, Profile } from '../services/masterpod-api.service';
import { CIRCLE_NAME_MAX_CHARS } from './anoshare.page';

/**
 * The page of one anoCircle of this person's own, at
 * /anopod/share/circles/<the circle's id>: the circle's name, the people
 * in it, and the invitations to it that are not answered yet. It is
 * reached by a tap on the circle on the anoShare page (anoshare.page),
 * and its arrow leads back there. Only the circle's owner has this page:
 * the people in a circle are not shown its name or who else is in it.
 *
 * "Add someone" opens the search for a person: the owner types a part of
 * a name or of a username and taps the person in the list
 * (person-search.component), which holds the personal anoPods that have
 * finished their setup, and "Invite" encrypts the circle's secret for
 * that person's anoPod in this wallet and sends it (anoshare.service). A
 * person who is in none of the owner's circles is asked once, and stands
 * under "Invited, not answered yet" with "Withdraw" until they answer. A
 * person who is in another circle of the owner's has said yes already
 * and is in this one at once, with no question and no message.
 *
 * "Remove" takes somebody out, after the wallet's confirmation box: from
 * that moment the masterpod hands that person nothing of what is shared
 * with this circle. They are told nothing. A circle has a number of
 * places, and an invitation that is not answered yet takes one.
 *
 * The menu at the top has "Rename", which opens a box with the circle's
 * name, and "Delete this anoCircle", which asks in the confirmation box:
 * the people in the circle and the likes and comments on what was shared
 * with it are deleted, and the keepers stay.
 *
 * The page reads the people when it opens and after each of its taps
 * (/list-anocircle-people), and by itself when the pod's number of
 * anoShare is another one, which is the case when somebody has answered
 * an invitation or has stopped seeing this person's keepers.
 *
 * A circle can have thousands of people. The masterpod hands out its
 * people and its open invitations 30 at a time, in the order of the
 * usernames, and "Show more" under each of the two reads the next 30.
 * A read of the first ones takes the ones that "Show more" added off
 * the page again, unless the page made that read by itself and it
 * brought what the read before it brought.
 */
@Component({
  selector: 'app-anocircle-page',
  imports: [RouterLink, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatMenuModule, MatProgressBarModule, AvatarComponent, PersonSearchComponent],
  template: `
    <mat-card appearance="outlined">
      <div class="top">
        <a mat-icon-button routerLink="/anopod/share" [attr.aria-label]="t().anoshare.backToShare"><mat-icon>arrow_back</mat-icon></a>
        <h1>{{ name() ?? t().anoshare.circleNoName }}</h1>
        @if (found()) {
          <button mat-icon-button type="button" [matMenuTriggerFor]="menu" [attr.aria-label]="t().anoshare.circleMenu"><mat-icon>more_vert</mat-icon></button>
          <mat-menu #menu="matMenu">
            <button mat-menu-item type="button" (click)="startRename()" [disabled]="busy()">{{ t().anoshare.rename }}</button>
            <button mat-menu-item type="button" (click)="deleteCircle()" [disabled]="busy()">{{ t().anoshare.deleteCircle }}</button>
          </mat-menu>
        }
      </div>
      <mat-card-content>
        @if (found(); as now) {
          @if (renaming()) {
            <form class="rename" (ngSubmit)="rename()">
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>{{ t().anoshare.circleName }}</mat-label>
                <input matInput name="name" [maxlength]="nameMaxChars" [ngModel]="newName()" (ngModelChange)="newName.set($event)" autocomplete="off" />
              </mat-form-field>
              <button mat-flat-button type="submit" [disabled]="busy() || !newName().trim()">{{ t().common.save }}</button>
              <button mat-button type="button" (click)="renaming.set(false)" [disabled]="busy()">{{ t().common.cancel }}</button>
            </form>
          }
          <p>{{ t().anoshare.circleWhat }}</p>
          @if (full()) {
            <p class="muted">{{ t().anoshare.placesTaken(now.places) }}</p>
          } @else if (adding()) {
            <app-person-search class="search" list="personal" (picked)="pick($event)" />
            @if (person(); as one) {
              <div class="person picked">
                <app-avatar [anopodId]="one.anopodId" [username]="one.username" [size]="48" />
                <span class="texts">
                  <span class="name">{{ one.firstName }} {{ one.lastName }}</span>
                  <span class="muted">{{ one.username }}</span>
                </span>
                <button mat-flat-button type="button" (click)="invite(one)" [disabled]="busy()">{{ t().anoshare.invite }}</button>
              </div>
            }
          } @else {
            <button mat-stroked-button type="button" class="add" (click)="adding.set(true)" [disabled]="busy()"><mat-icon>person_add</mat-icon>{{ t().anoshare.addSomeone }}</button>
          }
          @if (said(); as text) {
            <p role="status" [class.error]="text.failed">{{ text.text }}</p>
          }
          @if (now.peopleTotal === 0 && now.invitesTotal === 0) {
            <p class="muted">{{ t().anoshare.nobodyIn }}</p>
          }
          @for (one of now.people; track one.anopodId) {
            <div class="person">
              <app-avatar [anopodId]="one.anopodId" [username]="one.username" [size]="40" />
              <span class="texts">
                <span class="name">{{ one.firstName }} {{ one.lastName }}</span>
                <span class="muted">{{ one.username }}</span>
              </span>
              <button mat-button type="button" (click)="remove(one)" [disabled]="busy()">{{ t().anoshare.remove }}</button>
            </div>
          }
          @if (now.peopleNext !== null) {
            <button mat-button type="button" class="more" (click)="more(false)" [disabled]="busy() || reading()">{{ t().anoshare.showMore }}</button>
          }
          @if (now.invites.length > 0) {
            <h2>{{ t().anoshare.waitingTitle }}</h2>
            @for (one of now.invites; track one.anopodId) {
              <div class="person">
                <app-avatar [anopodId]="one.anopodId" [username]="one.username" [size]="40" />
                <span class="texts">
                  <span class="name">{{ one.firstName }} {{ one.lastName }}</span>
                  <span class="muted">{{ one.username }}</span>
                </span>
                <button mat-button type="button" (click)="withdraw(one)" [disabled]="busy()">{{ t().anoshare.withdraw }}</button>
              </div>
            }
            @if (now.invitesNext !== null) {
              <button mat-button type="button" class="more" (click)="more(true)" [disabled]="busy() || reading()">{{ t().anoshare.showMore }}</button>
            }
          }
        } @else if (trouble(); as text) {
          <p class="error">{{ text }}</p>
          @if (!gone()) {
            <button mat-button type="button" (click)="load()">{{ t().common.retry }}</button>
          }
        } @else {
          <mat-progress-bar mode="indeterminate" />
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .top { display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 4px 4px 4px 4px; }
    h1 { flex: 1; min-width: 0; margin: 0; font-size: 1.125rem; font-weight: 500; line-height: 1.3; overflow-wrap: anywhere; }
    h2 { margin: 20px 0 4px; font-size: 1rem; font-weight: 500; }
    p { line-height: 1.4; overflow-wrap: anywhere; }
    .rename { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 4px 0 12px; }
    .rename mat-form-field { flex: 1; min-width: 200px; }
    .search { margin-bottom: 12px; }
    .add { margin: 4px 0 8px; }
    .person { display: flex; align-items: center; gap: 12px; padding: 8px 0; }
    .picked { margin-bottom: 12px; padding: 12px; border-radius: 12px; background: var(--mat-sys-surface-container); }
    .texts { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow-wrap: anywhere; }
    .name { font-weight: 500; }
    .person button { flex: none; }
    .more { display: block; margin: 4px 0; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class AnoCirclePage {
  /** The circle, from the address: its id. */
  readonly circleId = input.required<string>();

  private readonly share = inject(AnoShareService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  protected readonly t = inject(LanguageService).words;

  protected readonly nameMaxChars = CIRCLE_NAME_MAX_CHARS;

  /** Who is in the circle: the first people and the first open invitations as the masterpod answered last, and behind them the ones that "Show more" has added since; null until the masterpod answered. */
  protected readonly found = signal<AnoCirclePeople | null>(null);
  /** The last answer with the first people, as text: a read that the page makes by itself is held against it. */
  private first: string | null = null;
  /** "Show more" was tapped and its answer is not there yet. */
  protected readonly reading = signal(false);
  /** The circle's name, as this wallet decrypted it at the last read of the pod's circles; null until then, and for a name that it could not decrypt. */
  protected readonly name = computed(() => this.share.now()?.circles.find((one) => one.circleId === this.circleId())?.name ?? null);
  /** Why nobody is shown: the sentence of a read that failed. */
  protected readonly trouble = signal<string | null>(null);
  /** The pod has no such circle: the sentence stands with no Retry. */
  protected readonly gone = signal(false);
  /** "Add someone" was tapped: the search for a person is on the page. */
  protected readonly adding = signal(false);
  /** The search for a person: emptied once somebody was invited. */
  private readonly search = viewChild(PersonSearchComponent);
  /** The person whose row of the search was tapped; null while there is none. */
  protected readonly person = signal<Profile | null>(null);
  /** The box for a new name is open, and what stands in it. */
  protected readonly renaming = signal(false);
  protected readonly newName = signal('');
  /** What became of the last tap; null while there is nothing to say. */
  protected readonly said = signal<{ text: string; failed: boolean } | null>(null);
  /** A request of a tap is on its way: every button is off. */
  protected readonly busy = signal(false);
  /** Every place of the circle is taken, an invitation that is not answered counted as one. */
  protected readonly full = computed(() => {
    const now = this.found();
    return now !== null && now.peopleTotal + now.invitesTotal >= now.places;
  });
  /** The reads counted, so that an answer that comes after a newer read began is dropped. */
  private reads = 0;
  /** The pod's number changed while a tap's request was under way: the page reads again when that request has ended. */
  private readLate = false;
  /** The page was left: an answer that comes now changes nothing. */
  private left = false;

  constructor() {
    effect(() => {
      this.circleId();
      untracked(() => {
        this.found.set(null);
        this.first = null;
        this.person.set(null);
        this.said.set(null);
        this.adding.set(false);
        this.renaming.set(false);
        void this.load();
      });
    });
    // Somebody answered an invitation, or stopped seeing this person's keepers: the pod's number of anoShare is another one, and the page reads again.
    let number = this.share.number();
    effect(() => {
      const now = this.share.number();
      if (now !== number) untracked(() => this.numberChanged());
      number = now;
    });
    // The search is taken off the page when every place of the circle is taken and while the people cannot be read. The person who was picked in it goes with it.
    effect(() => {
      if (this.search() === undefined) untracked(() => this.person.set(null));
    });
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
    });
  }

  /**
   * The pod's number of anoShare is another one: the page reads again. While a tap's own request is under way it waits
   * with that read until the request has ended. So the read that a tap makes itself is not overtaken, and what the
   * page says of the tap stands before the read that follows it.
   */
  private numberChanged(): void {
    if (this.busy()) this.readLate = true;
    else void this.load(true);
  }

  /** Reads the people, and the pod's circles for this one's name when the wallet has not read them yet. What stands on the screen stays until the answer is there, and after a read that the page made by itself (`quiet`) also when none came. */
  protected async load(quiet = false): Promise<void> {
    const read = ++this.reads;
    if (!quiet) this.trouble.set(null);
    const [res] = await Promise.all([this.share.people(this.circleId(), quiet), this.share.now() === null || quiet ? this.share.read(true) : Promise.resolve(null)]);
    if (read !== this.reads || this.left) return;
    const out = res.status === 404 && shareErrorOf(res) === 'circle not found';
    const ok = res.ok && Array.isArray(res.body?.people);
    if (ok) {
      // A read that the page made by itself and that brought what the read before it brought changes nothing on the
      // page: the people that "Show more" added stay, and so does what the page says of the owner's own tap, since the
      // read that follows that tap by itself, because the tap raised the pod's number, brings the same people. When
      // such a read brings other people, as after somebody's answer, the page shows them, and what it said goes:
      // it is then no longer how the circle is.
      const first = JSON.stringify(res.body);
      const same = quiet && this.found() !== null && first === this.first;
      this.first = first;
      if (!same) {
        this.found.set(res.body);
        if (quiet) this.said.update((one) => (one?.failed ? one : null));
      }
    } else if (out || !quiet) {
      this.found.set(null);
      this.first = null;
      this.gone.set(out);
      this.trouble.set(out ? this.t().anoshare.circleGone : this.t().anoshare.peopleFailed);
    }
  }

  /** "Show more" under the people, or with `invited` under the open invitations: the next 30 after the last username on the page are read and put behind it. An answer that comes after the page has read its first people again is dropped. */
  protected async more(invited: boolean): Promise<void> {
    const shown = this.found();
    const after = shown === null ? null : invited ? shown.invitesNext : shown.peopleNext;
    if (shown === null || after === null || this.reading()) return;
    this.reading.set(true);
    try {
      const res = await this.share.morePeople(this.circleId(), invited, after);
      if (this.left || this.found() !== shown) return;
      const rows = res.ok ? (invited ? res.body.invites : res.body.people) : undefined;
      if (!res.ok || !Array.isArray(rows)) {
        this.said.set({ text: this.t().anoshare.peopleFailed, failed: true });
        return;
      }
      this.found.set(
        invited
          ? { ...shown, invites: [...shown.invites, ...rows], invitesNext: res.body.invitesNext ?? null }
          : { ...shown, people: [...shown.people, ...rows], peopleNext: res.body.peopleNext ?? null },
      );
    } finally {
      this.reading.set(false);
    }
  }

  /** A row of the search was tapped, or the text in its box changed after a tap (null): the card follows. */
  protected pick(one: Profile | null): void {
    this.person.set(one);
    if (one !== null) this.said.set(null);
  }

  /** "Invite": the circle's secret is encrypted for this person, and the request sent. The masterpod answers whether the person is asked first, or is in the circle at once because they are in another circle of this pod's. */
  protected invite(one: Profile): Promise<void> {
    return this.act(async () => {
      const words = this.t().anoshare;
      const res = await this.share.invite(this.circleId(), one.anopodId);
      if (res !== null && res !== 'cannot' && res.ok) {
        if (this.person() === one) {
          this.person.set(null);
          this.search()?.clear();
        }
        await this.load();
        return { text: res.body.state === 'added' ? words.added(one.username) : words.inviteSent(one.username), failed: false };
      }
      const reason = res === null ? '' : res === 'cannot' ? 'invitee cannot be invited' : shareErrorOf(res);
      if (reason === 'no place left' || reason === 'circle not found') await this.load();
      return {
        text: reason === 'invitee cannot be invited' ? words.cannotInvite(one.username) : reason === 'no place left' ? words.placesTaken(this.found()?.places ?? 0) : words.failed,
        failed: true,
      };
    });
  }

  /** "Withdraw": takes an invitation back that has not been answered. */
  protected withdraw(one: AnoCirclePerson): Promise<void> {
    return this.act(async () => {
      const res = await this.share.withdraw(this.circleId(), one.anopodId);
      const joined = !res.ok && shareErrorOf(res) === 'already in the circle';
      if (res.ok || joined) await this.load();
      return res.ok ? null : { text: joined ? this.t().anoshare.alreadyIn(one.username) : this.t().anoshare.failed, failed: true };
    });
  }

  /** "Remove": the confirmation box asks first, with the red second button. */
  protected async remove(one: AnoCirclePerson): Promise<void> {
    const words = this.t().anoshare;
    const circle = this.name() ?? words.circleNoName;
    if (!(await askConfirm(this.dialog, { title: words.removeTitle(one.username, circle), lines: [], notes: [words.removeText(one.username, circle)], confirmLabel: words.remove, danger: true }))) return;
    await this.act(async () => {
      const res = await this.share.remove(this.circleId(), one.anopodId);
      if (res.ok) await this.load();
      return res.ok ? null : { text: words.failed, failed: true };
    });
  }

  /** "Rename" in the menu: the box opens with the circle's name in it. */
  protected startRename(): void {
    this.newName.set(this.name() ?? '');
    this.said.set(null);
    this.renaming.set(true);
  }

  /** Save in that box: the new name is encrypted and sent, and the pod's circles are read again for it. */
  protected rename(): Promise<void> {
    const name = this.newName().trim();
    if (!name) return Promise.resolve();
    return this.act(async () => {
      const res = await this.share.rename(this.circleId(), name);
      if (res === null || !res.ok) return { text: this.t().anoshare.failed, failed: true };
      await this.share.read(true);
      this.renaming.set(false);
      return null;
    });
  }

  /** "Delete this anoCircle" in the menu: the confirmation box asks first, with the red second button, and after the masterpod's yes the anoShare page stands there. */
  protected async deleteCircle(): Promise<void> {
    const words = this.t().anoshare;
    const circle = this.name() ?? words.circleNoName;
    if (!(await askConfirm(this.dialog, { title: words.deleteCircleTitle(circle), lines: [], notes: [words.deleteCircleText], confirmLabel: words.deleteConfirm, danger: true }))) return;
    await this.act(async () => {
      const res = await this.share.deleteCircle(this.circleId());
      if (!res.ok) return { text: words.failed, failed: true };
      if (!this.left) await this.router.navigate(['/anopod/share']);
      return null;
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
      if (this.readLate) {
        this.readLate = false;
        if (!this.left) void this.load(true);
      }
    }
  }
}
