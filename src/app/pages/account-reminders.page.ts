import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxChange, MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { groupedAnos } from '../amounts';
import { MILLIONTHS_PER_ANOS } from '../constants';
import { LanguageService } from '../services/language.service';
import { SettingsService } from '../services/settings.service';
import { SpendingReminderService } from '../services/spending-reminder.service';

/**
 * The Reminders page, at /account/reminders: what the wallet reminds a
 * person of, one tick box for each reminder, with a title and one line.
 * It is reached from the last row of the Account page and from the link
 * "Don't remind me again" of the spending account reminder's box
 * (spending-reminder.component). Under its title: the link back to
 * Account, one sentence on what the page is for, and the tick boxes. For
 * now there is one, "Spending account reminder", whose line names the
 * limit of /api/config with a comma between the thousands; with no limit there
 * is no such reminder (spending-reminder.service, limit), and the page
 * then shows no tick box.
 *
 * The tick is the field spendingReminder of the wallet settings
 * (settings.service): 'off' when unticked, no field when ticked, so it
 * holds on every phone and computer of the pod. The page shows the copy
 * of the settings that the wallet's memory holds: Home read it in this
 * login, and nothing else can have written since (settings.service says
 * why). Only when that copy is not known, because Home's read was not
 * answered, does the page read the settings itself; while it is not
 * known the box is off, with the reason in red under it, since a tick
 * shown by guess could be wrong. A tap saves at once and the box is off
 * while the save runs. A save that fails shows its reason in red, and
 * the tick goes back to what is stored.
 */
@Component({
  selector: 'app-account-reminders-page',
  imports: [RouterLink, MatCardModule, MatButtonModule, MatIconModule, MatCheckboxModule],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().accountReminders.title }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        <p><a mat-button routerLink="/account"><mat-icon>arrow_back</mat-icon> {{ t().nav.account }}</a></p>
        <p>{{ t().accountReminders.intro }}</p>
        @if (limit(); as anos) {
          <mat-checkbox [checked]="on()" (change)="set($event)" [disabled]="busy() || !settings.known()">{{ t().accountReminders.spendingTitle }}</mat-checkbox>
          <p class="line">{{ t().accountReminders.spendingLine(anos) }}</p>
        }
        @if (error() ?? settings.readError(); as text) {
          <p class="error">{{ text }}</p>
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    mat-checkbox { display: block; margin-left: -11px; }
    .line { margin: -6px 0 16px 33px; font-size: 13px; color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class AccountRemindersPage {
  protected readonly settings = inject(SettingsService);
  private readonly reminder = inject(SpendingReminderService);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  /** The limit of the spending account reminder in words, "5,000"; null when the reminder has none, and the page then has no tick box for it. */
  protected readonly limit = computed(() => {
    const anos = this.reminder.limit();
    return anos === null ? null : groupedAnos(BigInt(anos) * MILLIONTHS_PER_ANOS);
  });
  /** Whether the spending account reminder is ticked: on unless the stored settings say 'off'. */
  protected readonly on = computed(() => this.settings.settings()?.spendingReminder !== 'off');
  /** True while a save runs: the tick box is off. */
  protected readonly busy = signal(false);
  /** Why the last save failed, in red under the tick box; null before a save and after one that went through. */
  protected readonly error = signal<string | null>(null);

  constructor() {
    if (!this.settings.known()) void this.settings.load();
  }

  /** A tap on the tick box: the new state goes into the wallet settings at once, 'off' for unticked and no field for ticked. When the save fails, its reason shows in red and the box is set back to what is stored. */
  protected async set(change: MatCheckboxChange): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.settings.save({ spendingReminder: change.checked ? undefined : 'off' });
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      change.source.checked = this.on();
      this.busy.set(false);
    }
  }
}
