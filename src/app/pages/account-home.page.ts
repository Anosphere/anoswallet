import { Component, computed, inject } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../services/language.service';
import { ProfileCacheService } from '../services/profile-cache.service';
import { SessionService } from '../services/session.service';
import { SoundService } from '../services/sound.service';
import { SpendingReminderService } from '../services/spending-reminder.service';

/**
 * The Account page, at /account: a plain list under its title, one row
 * per thing, each with an icon, a title and one line. Seven rows: Account
 * recovery, which opens the Account recovery page (/account/recovery);
 * Passkeys, which opens the Passkeys page (/account/passkeys); Public
 * ledger id, which opens the Public ledger id page (/account/ledger-id);
 * Sound, the switch of the wallet's one sound (sound.service.ts);
 * Security alerts, which opens the Security alerts page
 * (/account/alerts); Reminders, which opens the Reminders page
 * (/account/reminders), where the spending account reminder is turned
 * off; and anoScore, the level that this pod's anoScore gives it. The
 * fourth row is a button where the others are links, and it
 * opens no page: its title reads "Sound: on" or "Sound: off", and a tap
 * turns the sound off or on, on this phone or computer. Turning it on
 * plays the sound once. The sixth row is there only when the spending
 * account reminder has a limit (spending-reminder.service, limit): a
 * proxy whose /api/config names none has no reminder to list. The
 * seventh row opens no page and takes no tap: its title reads "anoScore:
 * Level 3", with the level of this pod's own profile, or "anoScore"
 * alone while the profile is on its way, and its line says in two
 * sentences what a level is. The wallet tells nothing more about how a
 * level is reached, and no page shows the points behind it. A new row
 * goes under the last one. The page reads nothing but this pod's own
 * profile, which comes from the profile cache, where the faces come
 * from: one read for the tab's life, so a level that changes shows
 * after the wallet is loaded anew.
 */
@Component({
  selector: 'app-account-home-page',
  imports: [RouterLink, MatCardModule, MatListModule, MatIconModule],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().common.yourAccount }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        <mat-nav-list>
          <a mat-list-item routerLink="/account/recovery">
            <mat-icon matListItemIcon>lock_reset</mat-icon>
            <span matListItemTitle>{{ t().common.accountRecovery }}</span>
            <span matListItemLine>{{ t().accountHome.recoveryLine }}</span>
          </a>
          <a mat-list-item routerLink="/account/passkeys">
            <mat-icon matListItemIcon>key</mat-icon>
            <span matListItemTitle>{{ t().accountHome.passkeysTitle }}</span>
            <span matListItemLine>{{ t().accountHome.passkeysLine }}</span>
          </a>
          <a mat-list-item routerLink="/account/ledger-id">
            <mat-icon matListItemIcon>fingerprint</mat-icon>
            <span matListItemTitle>{{ t().accountHome.ledgerIdTitle }}</span>
            <span matListItemLine>{{ t().accountHome.ledgerIdLine }}</span>
          </a>
          <button mat-list-item type="button" (click)="sound.setOn(!sound.on())">
            <mat-icon matListItemIcon>{{ sound.on() ? 'volume_up' : 'volume_off' }}</mat-icon>
            <span matListItemTitle>{{ sound.on() ? t().accountHome.soundOn : t().accountHome.soundOff }}</span>
            <span matListItemLine>{{ t().accountHome.soundLine }}</span>
          </button>
          <a mat-list-item routerLink="/account/alerts">
            <mat-icon matListItemIcon>notifications_active</mat-icon>
            <span matListItemTitle>{{ t().accountHome.alertsTitle }}</span>
            <span matListItemLine>{{ t().accountHome.alertsLine }}</span>
          </a>
          @if (reminders()) {
            <a mat-list-item routerLink="/account/reminders">
              <mat-icon matListItemIcon>alarm</mat-icon>
              <span matListItemTitle>{{ t().accountHome.remindersTitle }}</span>
              <span matListItemLine>{{ t().accountHome.remindersLine }}</span>
            </a>
          }
        </mat-nav-list>
        <mat-list class="plain">
          <mat-list-item>
            <mat-icon matListItemIcon>stars</mat-icon>
            <span matListItemTitle>{{ scoreTitle() }}</span>
            <span matListItemLine>{{ t().accountHome.scoreLine }}</span>
          </mat-list-item>
        </mat-list>
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    /* A Material list row has a fixed height and cuts its line at the row's width; here a row grows with its line and the line wraps onto a second one, so nothing is cut on a phone, and a row whose line fits keeps its 64px. */
    a[mat-list-item], button[mat-list-item], mat-list.plain mat-list-item { height: auto; min-height: 64px; padding-bottom: 6px; }
    a[mat-list-item] [matListItemLine], button[mat-list-item] [matListItemLine], mat-list.plain mat-list-item [matListItemLine] { white-space: normal; }
    /* The row that takes no tap stands in a list of its own, right under the rows that do: the two lists' own space between them is taken away, so the rows are one row apart like all the others. */
    mat-nav-list { padding-bottom: 0; }
    mat-list.plain { padding-top: 0; }
    /* Material takes the browser's own button look off a button row only inside an action list; this row stands in a nav list, so the page does it, with Material's own reset for a button row, word for word. Without it a browser draws an outline around the row and puts its words in the middle. */
    button[mat-list-item] { background: none; color: inherit; border: none; font: inherit; outline: inherit; -webkit-tap-highlight-color: transparent; text-align: start; }
  `,
})
export class AccountHomePage {
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;
  protected readonly sound = inject(SoundService);
  private readonly reminder = inject(SpendingReminderService);
  /** True when the spending account reminder has a limit: the row Reminders is drawn. */
  protected readonly reminders = computed(() => this.reminder.limit() !== null);
  private readonly session = inject(SessionService);
  private readonly profiles = inject(ProfileCacheService);
  /** The title of the row anoScore: "anoScore: Level 3" with the level of this pod's own profile, "anoScore" alone while the profile is on its way or names no level. */
  protected readonly scoreTitle = computed(() => {
    const anopodId = this.session.anopodId();
    const level = anopodId === null ? undefined : this.profiles.profile(anopodId)()?.level;
    return typeof level === 'number' && Number.isInteger(level) && level >= 1 ? this.t().accountHome.scoreLevel(level) : this.t().accountHome.scoreTitle;
  });
}
