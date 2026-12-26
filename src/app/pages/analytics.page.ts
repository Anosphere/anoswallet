import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { loginEnded } from '../app';
import { askConfirm } from '../components/confirm-dialog.component';
import { ANALYTICS_POLL_MS } from '../constants';
import { CryptoService } from '../services/crypto.service';
import { LanguageService } from '../services/language.service';
import { ApiError, ApiResponse, reasonOf } from '../services/log.service';
import { ActiveDailyUsersAnswer, MasterpodApiService } from '../services/masterpod-api.service';
import { PasskeyService } from '../services/passkey.service';
import { SessionService } from '../services/session.service';
import { UpdateService } from '../services/update.service';

/** The masterpod's refusal of an anoPod that the analytics page is not for: of its login at this page, and of the request for the numbers. */
const NOT_FOR_THIS_ANOPOD = 'not for this anopod';

/** The page's own sentences. They are English alone, so they stand here and not in the dictionaries, where every entry has a Thai form. */
const WORDS = {
  title: 'Analytics',
  subtitle: 'Numbers about the use of the anoPod wallet, for the people who run it.',
  logIn: 'Log in',
  notForThisAnopod: 'This page is not for this anoPod.',
  heading: 'Active daily users',
  /** The three lines, the newest day first, as the masterpod answers them. */
  lines: ['Today so far', 'Yesterday', 'The day before'],
  utcDay: 'The UTC day',
  yourTime: 'In your time',
  count: 'Active daily users',
  countedAt: (time: string) => `Counted at ${time} UTC.`,
  notRead: (reason: string) => `The numbers could not be read: ${reason}. The page asks again by itself.`,
};

/** One line of the page: a UTC day and its number. */
interface DayLine {
  day: string;
  label: string;
  utc: string;
  /** The day in the browser's own time: its first moment, and the first moment of the next UTC day. */
  from: string;
  to: string;
  count: string;
}

/** The parts of a moment as the browser names them in English, in `timeZone`, or in the browser's own time zone when none is given. */
function partsOf(moment: Date, options: Intl.DateTimeFormatOptions): (type: Intl.DateTimeFormatPartTypes) => string {
  const parts = new Intl.DateTimeFormat('en-US', options).formatToParts(moment);
  return (type) => parts.find((part) => part.type === type)?.value ?? '';
}

/** A UTC day as the masterpod names it, YYYY-MM-DD, written "Fri 25 Dec 2026". */
function utcDayText(day: string): string {
  const of = partsOf(new Date(`${day}T00:00:00.000Z`), { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return `${of('weekday')} ${of('day')} ${of('month')} ${of('year')}`;
}

/** A moment in the browser's own time zone, written "Thu 24 Dec 16:00". */
function localMoment(moment: Date): string {
  const of = partsOf(moment, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${of('weekday')} ${of('day')} ${of('month')} ${of('hour')}:${of('minute')}`;
}

/** A UTC day in the browser's own time: its first moment and the first moment of the next UTC day, which the page writes "Thu 24 Dec 16:00 to Fri 25 Dec 16:00". */
function localSpan(day: string): { from: string; to: string } {
  const start = Date.parse(`${day}T00:00:00.000Z`);
  return { from: localMoment(new Date(start)), to: localMoment(new Date(start + 86_400_000)) };
}

/** A moment's time of day in UTC, written "20:41". */
function utcTime(moment: string): string {
  const of = partsOf(new Date(moment), { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${of('hour')}:${of('minute')}`;
}

/**
 * The analytics page: the one page of the analytics edition, at
 * /analytics (analytics.match.ts). It is for the anoPods that the
 * masterpod's setting ANALYTICS_ANOPODS names; the page's code names
 * nobody. For now it shows one thing, the active daily users: how many
 * anoPods had their wallet open on the current UTC day and on each of
 * the two days before it. An anoPod is an active daily user of a UTC day
 * when its wallet sent the masterpod at least one signed request on that
 * day; the masterpod does the counting.
 *
 * Before a login: the title, one sentence that says what the page is,
 * and Log in. The login is the three steps of every login (/challenge,
 * the passkey, /unlock) with the wallet's own services, and nothing
 * after them: no profile, no status and no account is read, and the key
 * that the passkey gives is not kept, because this page opens no blob.
 * The masterpod takes a login from this page only for the anoPods of
 * its setting. Any other anoPod is refused at /unlock, and the page
 * writes one red line; that anoPod's wallet stays logged in where it is
 * open. For the two, the login here is the anoPod's one live login: it
 * ends the login of the same anoPod's wallet elsewhere, and a later
 * login of that wallet ends this one.
 *
 * After a login: the heading and three lines, one for each UTC day, the
 * newest first, each with its day, the same day in the browser's own
 * time, and its number, and under them the moment of the counting. The
 * page asks for the numbers once after the login, then every
 * ANALYTICS_POLL_MS from the login on, and at once when its tab comes
 * back to the front.
 * It is the page's one signed request, /get-active-daily-users, and it
 * makes nobody an active daily user. The shell's own poll is off in
 * this edition (app.ts).
 *
 * When the login has ended (the masterpod's three answers of app.ts's
 * loginEnded), the page shows the wallet's box "You are logged out" and
 * loads itself again, which brings Log in back. When the request fails
 * for another reason, the numbers that the page has stay, one red line
 * says so, and the page asks again at its next turn.
 *
 * The page and everything else that this edition shows is English,
 * whatever language the browser is set to: the page sets the language
 * when it is made, so the top bar and the box "You are logged out" are
 * English here too.
 */
@Component({
  selector: 'app-analytics-page',
  imports: [MatCardModule, MatButtonModule, MatIconModule, MatProgressBarModule],
  template: `
    @if (!session.hasSession()) {
      <mat-card appearance="outlined" class="door">
        <mat-card-content class="body">
          <h1 class="title">{{ words.title }}</h1>
          <p class="subtitle">{{ words.subtitle }}</p>
          @if (busy()) {
            <mat-progress-bar mode="indeterminate"></mat-progress-bar>
          } @else if (error(); as text) {
            <p class="error">{{ text }}</p>
          }
          <div class="actions">
            <button mat-flat-button type="button" (click)="logIn()" [disabled]="busy()"><mat-icon>fingerprint</mat-icon>{{ words.logIn }}</button>
          </div>
        </mat-card-content>
      </mat-card>
    } @else {
      <section class="numbers">
        <h1 class="heading">{{ words.heading }}</h1>
        @if (problem(); as text) {
          <p class="error">{{ text }}</p>
        }
        @if (lines(); as rows) {
          <table>
            <thead>
              <tr>
                <td></td>
                <th scope="col">{{ words.utcDay }}</th>
                <th scope="col">{{ words.yourTime }}</th>
                <th scope="col" class="count">{{ words.count }}</th>
              </tr>
            </thead>
            <tbody>
              @for (row of rows; track row.day) {
                <tr>
                  <th scope="row" class="label">{{ row.label }}</th>
                  <td class="utc"><span class="caption">{{ words.utcDay }}: </span>{{ row.utc }}</td>
                  <td class="local"><span class="caption">{{ words.yourTime }}: </span><span class="moment">{{ row.from }}</span>&ngsp;<span class="moment">to {{ row.to }}</span></td>
                  <td class="count">{{ row.count }}</td>
                </tr>
              }
            </tbody>
          </table>
          <p class="counted">{{ counted() }}</p>
        } @else if (!problem()) {
          <mat-progress-bar mode="indeterminate"></mat-progress-bar>
        }
      </section>
    }
  `,
  styles: `
    .door { max-width: 560px; margin: 24px auto; }
    .door .body { padding: 40px 24px 24px; text-align: center; }
    .title { margin: 0 0 8px; font-size: 1.75rem; font-weight: 500; line-height: 1.3; }
    .subtitle { margin: 0; font-size: 1rem; line-height: 1.5; color: var(--mat-sys-on-surface-variant); text-wrap: balance; }
    .door mat-progress-bar, .door .error { margin-top: 24px; }
    .actions { display: flex; flex-direction: column; gap: 12px; margin-top: 28px; }
    .actions button { height: 48px; font-size: 1rem; }
    .actions mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .error { color: var(--mat-sys-error); }
    .numbers { max-width: 880px; margin: 24px auto; padding: 0 16px; }
    .heading { margin: 0 0 16px; font-size: 1.5rem; font-weight: 500; line-height: 1.3; }
    .numbers .error { margin: 0 0 16px; }
    table { width: 100%; border-collapse: collapse; }
    thead th { padding: 8px 12px 8px 0; text-align: left; font-size: 0.875rem; font-weight: 500; color: var(--mat-sys-on-surface-variant); }
    tbody tr { border-top: 1px solid var(--mat-sys-outline-variant); }
    tbody th, tbody td { padding: 14px 12px 14px 0; text-align: left; vertical-align: baseline; font-weight: 400; }
    tbody th.label { font-weight: 500; white-space: nowrap; }
    thead th.count, tbody td.count { padding-right: 0; text-align: right; }
    tbody td.count { font-size: 1.5rem; font-weight: 500; font-variant-numeric: tabular-nums; }
    .caption { display: none; color: var(--mat-sys-on-surface-variant); }
    /* A day's two moments each stay whole: on a narrow screen the line breaks between them, never inside one. */
    .moment { white-space: nowrap; }
    .counted { margin: 16px 0 0; font-size: 0.875rem; color: var(--mat-sys-on-surface-variant); }
    @media (max-width: 720px) {
      thead { display: none; }
      tbody tr { display: grid; grid-template-columns: 1fr auto; column-gap: 12px; padding: 12px 0; }
      tbody th, tbody td { display: block; padding: 2px 0; }
      tbody th.label { grid-column: 1; grid-row: 1; white-space: normal; }
      tbody td.utc { grid-column: 1; grid-row: 2; font-size: 0.875rem; }
      tbody td.local { grid-column: 1; grid-row: 3; font-size: 0.875rem; }
      tbody td.count { grid-column: 2; grid-row: 1 / span 3; align-self: center; }
      .caption { display: inline; }
    }
  `,
})
export class AnalyticsPage {
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly passkey = inject(PasskeyService);
  private readonly dialog = inject(MatDialog);
  private readonly lang = inject(LanguageService);
  private readonly update = inject(UpdateService);
  protected readonly session = inject(SessionService);
  protected readonly words = WORDS;

  /** True while a login is under way: the passkey sheet, and /unlock. */
  protected readonly busy = signal(false);
  /** The red line of the card with Log in: why the last login did not go through. */
  protected readonly error = signal<string | null>(null);
  /** The masterpod's newest answer; null until the first one of a login. */
  private readonly answer = signal<ActiveDailyUsersAnswer | null>(null);
  /** The red line above the numbers: why the newest request for them failed. Null after a good answer. */
  protected readonly problem = signal<string | null>(null);

  /** The three lines, from the newest answer. */
  protected readonly lines = computed<DayLine[] | null>(() => {
    const answer = this.answer();
    if (answer === null) return null;
    return answer.days.map((one, index) => ({
      day: one.day,
      label: WORDS.lines[index] ?? utcDayText(one.day),
      utc: utcDayText(one.day),
      ...localSpan(one.day),
      count: one.activeDailyUsers.toLocaleString('en-US'),
    }));
  });

  /** "Counted at 20:41 UTC.", from the newest answer. */
  protected readonly counted = computed(() => {
    const answer = this.answer();
    return answer === null ? '' : WORDS.countedAt(utcTime(answer.countedAt));
  });

  /** True while a request for the numbers is under way, so that the timer starts no second one beside it. */
  private reading = false;
  /** True from the moment the masterpod said that the login has ended until the page is loaded again: nothing more is asked meanwhile. */
  private ended = false;
  /** The timer of the requests for the numbers: it runs from a login until that login is gone from the page. */
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    // This edition is English.
    this.lang.useEnglish();
    // The numbers of a login go with it, and so does the timer: after Lock, and after the box "You are logged out", nothing of them stays on the page.
    effect(() => {
      if (!this.session.hasSession()) untracked(() => {
        clearInterval(this.timer);
        this.answer.set(null);
        this.problem.set(null);
      });
    });
    // Back at the front, the page asks at once: a browser slows the timer of a tab that is not in front.
    const front = () => {
      if (document.visibilityState === 'visible') void this.read();
    };
    document.addEventListener('visibilitychange', front);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(this.timer);
      document.removeEventListener('visibilitychange', front);
    });
  }

  /** Log in: /challenge, the passkey, /unlock, and the session is open. Nothing else is asked of the masterpod, and the key that the passkey gives is dropped here. */
  protected async logIn(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const challenge = await this.api.challenge('unlock');
      if (!challenge.ok) throw new Error(`/challenge: ${reasonOf(challenge)}`);
      const { assertion } = await this.passkey.assert(challenge.body.challenge);
      const keys = this.crypto.generateSessionKeys();
      const payload = {
        challenge: challenge.body.challenge,
        assertion,
        ephemeralAuthKey: this.crypto.toHex(keys.ecdsa.publicKey),
        ephemeralAuthKeyPq: this.crypto.toHex(keys.mldsa.publicKey),
        addedPasskeys: true,
      };
      const res = await this.api.unlock({ payload, signatures: this.crypto.signPayload(keys, payload) });
      if (!res.ok) throw new Error(notForThisAnopod(res) ? WORDS.notForThisAnopod : `/unlock: ${reasonOf(res)}`);
      this.ended = false;
      this.session.open(res.body.anopodId, keys, res.body.username);
      // The first request now, and one every ANALYTICS_POLL_MS from now on.
      clearInterval(this.timer);
      this.timer = setInterval(() => void this.read(), ANALYTICS_POLL_MS);
      void this.read();
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** One request for the numbers. */
  private async read(): Promise<void> {
    if (!this.session.hasSession() || this.reading || this.ended) return;
    this.reading = true;
    try {
      const res = await this.api.getActiveDailyUsers(true);
      if (!this.session.hasSession()) return;
      if (res.ok) {
        this.answer.set(res.body);
        this.problem.set(null);
      } else if (loginEnded(res)) {
        await this.loggedOut();
      } else if (notForThisAnopod(res)) {
        // The masterpod's setting no longer names this anoPod: the page is not for it any more.
        this.session.close();
        this.error.set(WORDS.notForThisAnopod);
      } else {
        this.problem.set(WORDS.notRead(reasonOf(res)));
      }
    } finally {
      this.reading = false;
    }
  }

  /** The login has ended: the wallet's box "You are logged out", then the page is loaded again, which brings Log in back. Without a connection the page stays, with Log in. */
  private async loggedOut(): Promise<void> {
    this.ended = true;
    const words = this.lang.words().shell;
    await askConfirm(this.dialog, { title: words.loggedOutTitle, lines: [], notes: [words.loggedOutText], confirmLabel: words.ok, single: true });
    this.session.close();
    await this.update.refresh();
    this.ended = false;
  }
}

/** True when the masterpod refused with 403 not for this anopod. */
function notForThisAnopod(res: ApiResponse<unknown>): boolean {
  return !res.ok && res.status === 403 && (res.body as Partial<ApiError> | null)?.error === NOT_FOR_THIS_ANOPOD;
}
