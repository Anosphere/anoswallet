import { Component, DestroyRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { AvatarComponent } from '../components/avatar.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { PersonSearchComponent } from '../components/person-search.component';
import { AnoCloudToolsService } from '../services/anocloudtools.service';
import { LanguageService } from '../services/language.service';
import { ApiResponse } from '../services/log.service';
import { AnoCloudToolPeople, AnoCloudToolPerson, Profile } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';

/**
 * The people in an anoCloudTool, at /anopod/tools/<the tool's id>/people:
 * a tool that its owner uses together with the members whom they invite.
 * It is reached by "People" in the menu of the tool's own page
 * (anotool.page) and by a tap on the notification of an answer to an
 * invitation.
 *
 * Everybody in the tool sees everybody in it, the owner first, then in the
 * order in which they joined, each with their picture, name and username.
 *
 * The owner can do three things here. They invite somebody, one at a
 * time: they type a part of the person's name or of their username and
 * tap the person in the list (person-search.component), which holds the
 * personal anoPods that have finished their setup, and "Invite" encrypts
 * the tool's secret for that person's anoPod in this wallet and sends it
 * with the invitation (anocloudtools.service). They take back an
 * invitation that
 * has not been answered, with "Withdraw". And they take somebody out with
 * "Remove", after the wallet's confirmation box: from that moment the
 * masterpod answers that person that there is no such tool, and what they
 * saved stays in it. An anoCloudTool has a number of places, and an
 * invitation that is not answered yet takes one.
 *
 * The page reads the people when it opens, at "Refresh", and after each of
 * the three. It also reads them by itself when somebody has answered an
 * invitation, has left or was taken out: it names the tool as the one on
 * the screen, so the wallet's request of every few seconds brings how many
 * people are in it, and whether this person still is
 * (anocloudtools.service). It is read again at every opening and holds
 * nothing.
 */
@Component({
  selector: 'app-anocloudtool-people-page',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule, AvatarComponent, PersonSearchComponent],
  template: `
    <mat-card appearance="outlined">
      <div class="top">
        <a mat-icon-button [routerLink]="['/anopod/tools', toolId()]" [attr.aria-label]="t().anocloudtools.backToTool"><mat-icon>arrow_back</mat-icon></a>
        <h1>{{ t().anocloudtools.people }}</h1>
      </div>
      <mat-card-content>
        @if (found(); as now) {
          <p class="title">{{ now.title }}</p>
          <p>{{ now.mine ? t().anocloudtools.peopleWhat : t().anocloudtools.peopleWhatOthers }}</p>
          @if (now.mine) {
            @if (full()) {
              <p class="muted">{{ t().anocloudtools.placesTaken(now.places) }}</p>
            } @else {
              <app-person-search class="search" list="personal" (picked)="pick($event)" />
              @if (person(); as one) {
                <div class="person found">
                  <app-avatar [anopodId]="one.anopodId" [username]="one.username" [size]="48" />
                  <span class="texts">
                    <span class="name">{{ one.firstName }} {{ one.lastName }}</span>
                    <span class="muted">{{ one.username }}</span>
                  </span>
                  <button mat-flat-button type="button" (click)="invite(one)" [disabled]="busy()">{{ t().anocloudtools.invite }}</button>
                </div>
              }
            }
          }
          @if (said(); as text) {
            <p role="status" [class.error]="text.failed">{{ text.text }}</p>
          }
          @for (one of now.people; track one.anopodId) {
            <div class="person">
              <app-avatar [anopodId]="one.anopodId" [username]="one.username" [size]="40" />
              <span class="texts">
                <span class="name">{{ one.firstName }} {{ one.lastName }}</span>
                <span class="muted">{{ one.username }}</span>
              </span>
              @if (one.owner) {
                <span class="muted">{{ t().anocloudtools.isOwner }}</span>
              } @else if (now.mine) {
                <button mat-button type="button" (click)="remove(one)" [disabled]="busy()">{{ t().anocloudtools.remove }}</button>
              } @else if (one.anopodId === me()) {
                <span class="muted">{{ t().anocloudtools.you }}</span>
              }
            </div>
          }
          @if (now.invites.length > 0) {
            <h2>{{ t().anocloudtools.waitingTitle }}</h2>
            @for (one of now.invites; track one.anopodId) {
              <div class="person">
                <app-avatar [anopodId]="one.anopodId" [username]="one.username" [size]="40" />
                <span class="texts">
                  <span class="name">{{ one.firstName }} {{ one.lastName }}</span>
                  <span class="muted">{{ one.username }}</span>
                </span>
                <button mat-button type="button" (click)="withdraw(one)" [disabled]="busy()">{{ t().anocloudtools.withdraw }}</button>
              </div>
            }
          }
          <button mat-button type="button" class="refresh" (click)="load()" [disabled]="busy()">{{ t().common.refresh }}</button>
        } @else if (trouble(); as text) {
          <p class="error">{{ text }}</p>
          <button mat-button type="button" (click)="load()">{{ t().common.retry }}</button>
        } @else {
          <mat-progress-bar mode="indeterminate" />
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .top { display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 4px 12px 4px 4px; }
    h1 { margin: 0; font-size: 1.125rem; font-weight: 500; line-height: 1.3; }
    h2 { margin: 20px 0 4px; font-size: 1rem; font-weight: 500; }
    p { line-height: 1.4; overflow-wrap: anywhere; }
    .title { margin: 0; font-weight: 500; }
    .search { margin-bottom: 12px; }
    .person { display: flex; align-items: center; gap: 12px; padding: 8px 0; }
    .found { margin-bottom: 12px; padding: 12px; border-radius: 12px; background: var(--mat-sys-surface-container); }
    .texts { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow-wrap: anywhere; }
    .name { font-weight: 500; }
    .person button { flex: none; }
    .refresh { margin: 8px 0 0 -12px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class AnoCloudToolPeoplePage {
  /** The tool, from the address: its id. */
  readonly toolId = input.required<string>();

  private readonly cloudTools = inject(AnoCloudToolsService);
  private readonly dialog = inject(MatDialog);
  protected readonly me = inject(SessionService).anopodId;
  protected readonly t = inject(LanguageService).words;

  /** Who is in the tool, as the masterpod answered last; null until it did. */
  protected readonly found = signal<AnoCloudToolPeople | null>(null);
  /** Why nobody is shown: the sentence of a read that failed. */
  protected readonly trouble = signal<string | null>(null);
  /** The search for a person: emptied once an invitation has gone out. */
  private readonly search = viewChild(PersonSearchComponent);
  /** The person whose row of the search was tapped; null while there is none. */
  protected readonly person = signal<Profile | null>(null);
  /** What became of the last tap; null while there is nothing to say. */
  protected readonly said = signal<{ text: string; failed: boolean } | null>(null);
  /** A request of a tap is on its way: every button is off. */
  protected readonly busy = signal(false);
  /** Every place of the tool is taken, an open invitation counted as one. */
  protected readonly full = computed(() => {
    const now = this.found();
    return now !== null && now.people.length + now.invites.length >= now.places;
  });
  /** The reads counted, so that an answer that comes after a newer read began is dropped. */
  private reads = 0;
  /** The page was left: an answer that comes now changes nothing. */
  private left = false;

  constructor() {
    effect(() => {
      this.toolId();
      untracked(() => {
        this.found.set(null);
        this.person.set(null);
        this.said.set(null);
        void this.load();
      });
    });
    // An answer to an invitation, and another number of people in the tool.
    let told = this.cloudTools.told();
    effect(() => {
      const [now, heard] = [this.cloudTools.told(), this.cloudTools.news()];
      const found = untracked(this.found);
      const other = heard !== null && heard.toolId === untracked(this.toolId) && found !== null && heard.news?.people !== found.people.length;
      if (now !== told || other) untracked(() => void this.load(true));
      told = now;
    });
    // The search is taken off the page when every place of the tool is taken and while the people cannot be read. The person who was picked in it goes with it, so that no card stands under an empty box when the search is back.
    effect(() => {
      if (this.search() === undefined) untracked(() => this.person.set(null));
    });
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
      this.cloudTools.onScreen.set(null);
    });
  }

  /** Reads the people. What stands on the screen stays until the answer is there, and after a read that the page made by itself (`quiet`) also when none came. After such a read the sentence that somebody is invited goes: they may have answered. */
  protected async load(quiet = false): Promise<void> {
    const read = ++this.reads;
    if (!quiet) this.trouble.set(null);
    const res = await this.cloudTools.people(this.toolId());
    if (read !== this.reads || this.left) return;
    const words = this.t();
    const out = res.status === 404 && errorOf(res) === 'tool not found';
    const ok = res.ok && Array.isArray(res.body?.people);
    if (ok) {
      this.found.set(res.body);
      if (quiet) this.said.update((one) => (one?.failed ? one : null));
    } else if (out || !quiet) {
      this.found.set(null);
      this.trouble.set(out ? words.anocloudtools.out : words.anocloudtools.peopleFailed);
    }
    if (ok || out) this.cloudTools.onScreen.set(ok ? this.toolId() : null);
  }

  /** A row of the search was tapped, or the text in its box changed after a tap (null): the card follows. A newly picked person takes the line of an earlier tap away, as "Find" did. */
  protected pick(one: Profile | null): void {
    this.person.set(one);
    if (one !== null) this.said.set(null);
  }

  /** "Invite": the tool's secret is encrypted for this person, and the invitation sent. The search is emptied only while the picked person is still this one: somebody else may have been picked meanwhile. */
  protected invite(one: Profile): Promise<void> {
    return this.act(async () => {
      const words = this.t().anocloudtools;
      const res = await this.cloudTools.invite(this.toolId(), one.anopodId);
      if (res !== 'cannot' && res.ok) {
        if (this.person() === one) {
          this.person.set(null);
          this.search()?.clear();
        }
        await this.load();
        return { text: words.inviteSent(one.username), failed: false };
      }
      const reason = res === 'cannot' ? 'invitee cannot be invited' : errorOf(res);
      if (reason === 'already in the tool') await this.load();
      if (reason === 'no place left') await this.load();
      const places = res === 'cannot' ? undefined : (res.body as { people?: unknown }).people;
      return {
        text:
          reason === 'invitee cannot be invited'
            ? words.cannotInvite(one.username)
            : reason === 'already in the tool'
              ? words.alreadyIn(one.username)
              : reason === 'no place left'
                ? words.placesTaken(typeof places === 'number' ? places : (this.found()?.places ?? 0))
                : this.t().anotools.failed,
        failed: true,
      };
    });
  }

  /** "Withdraw": takes an invitation back that has not been answered. */
  protected withdraw(one: Profile): Promise<void> {
    return this.act(async () => {
      const res = await this.cloudTools.withdraw(this.toolId(), one.anopodId);
      const joined = !res.ok && errorOf(res) === 'already in the tool';
      if (res.ok || joined) await this.load();
      return res.ok ? null : { text: joined ? this.t().anocloudtools.alreadyIn(one.username) : this.t().anotools.failed, failed: true };
    });
  }

  /** "Remove": the confirmation box asks first, with the red second button. */
  protected async remove(one: AnoCloudToolPerson): Promise<void> {
    const words = this.t().anocloudtools;
    const title = this.found()?.title ?? '';
    if (!(await askConfirm(this.dialog, { title: words.removeTitle(one.username, title), lines: [], notes: [words.removeText(one.username)], confirmLabel: words.remove, danger: true }))) return;
    await this.act(async () => {
      const res = await this.cloudTools.remove(this.toolId(), one.anopodId);
      if (res.ok) await this.load();
      return res.ok ? null : { text: this.t().anotools.failed, failed: true };
    });
  }

  /** One request of a tap: the buttons are off until it has ended, and the page says what became of it. */
  private async act(run: () => Promise<{ text: string; failed: boolean } | null>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.said.set(null);
    try {
      this.said.set(await run());
    } catch (err) {
      this.said.set({ text: err instanceof Error ? err.message : String(err), failed: true });
    } finally {
      this.busy.set(false);
    }
  }
}

/** The masterpod's word for why it refused, or an empty text. */
function errorOf(res: ApiResponse<unknown>): string {
  const reason = (res.body as { error?: unknown } | null)?.error;
  return typeof reason === 'string' ? reason : '';
}
