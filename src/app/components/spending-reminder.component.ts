import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { groupedAnos } from '../amounts';
import { CONFIRM_ARM_MS } from '../constants';
import { LanguageService } from '../services/language.service';
import { SessionService } from '../services/session.service';
import { SpendingReminderFound } from '../services/spending-reminder.service';

/** Where the box sends the person: to the Wallet page, to Joy, or to the Reminders page, where the reminder is turned off. "Not now" gives none of them. */
export type SpendingReminderChoice = 'wallet' | 'joy' | 'reminders';

/**
 * The box of the spending account reminder, which comes up over Home by
 * itself (spending-reminder.service says when). Its title is the person's
 * own number: the anos that are free to send in their spending accounts,
 * with a comma between the thousands. Under it two short paragraphs: what a
 * spending account is for and what can happen to anos in it, and where
 * anos that are kept are safer. Then three buttons, one under the other
 * and each as wide as the box, and one link: "To the Wallet page", the
 * filled one; "Ask Joy"; "Not now"; and "Don't remind me again". The box
 * does nothing itself: each of the four closes it, and Home goes where
 * the answer says. The link turns nothing off: it leads to the Reminders
 * page, where the person unticks the reminder.
 *
 * A click outside the box and the Escape key do nothing, and the focus
 * goes to the box itself, as in the confirmation box
 * (confirm-dialog.component). A step back in the browser closes it as
 * "Not now" does. All four are off for the first CONFIRM_ARM_MS: the box
 * comes unasked, and a tap that was meant for Home must not land on one
 * of them. The paragraphs and the buttons scroll together inside the box
 * when the screen is too low for them. When the session ends while the
 * box is open, the box closes by itself, with no answer: its number and
 * its ways out are a logged-in person's.
 */
@Component({
  selector: 'app-spending-reminder',
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title>{{ t().spendingReminder.title(anos, data.accounts) }}</h2>
    <mat-dialog-content>
      <p>{{ t().spendingReminder.risk }}</p>
      <p>{{ t().spendingReminder.advice }}</p>
      <div class="choices">
        <button mat-flat-button type="button" (click)="ref.close('wallet')" [disabled]="!armed()">{{ t().spendingReminder.toWallet }}</button>
        <button mat-stroked-button type="button" (click)="ref.close('joy')" [disabled]="!armed()">{{ t().spendingReminder.askJoy }}</button>
        <button mat-stroked-button type="button" (click)="ref.close()" [disabled]="!armed()">{{ t().spendingReminder.notNow }}</button>
        <button type="button" class="off" (click)="ref.close('reminders')" [disabled]="!armed()">{{ t().spendingReminder.turnOff }}</button>
      </div>
    </mat-dialog-content>
  `,
  styles: `
    mat-dialog-content { max-height: calc(100dvh - 132px); }
    p { margin: 0 0 12px; }
    .choices { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }
    .off { align-self: center; padding: 8px; background: none; border: none; font: inherit; font-size: 14px; color: var(--mat-sys-primary); cursor: pointer; -webkit-tap-highlight-color: transparent; }
    .off:hover, .off:focus-visible { text-decoration: underline; }
    .off:disabled { color: var(--mat-sys-on-surface-variant); cursor: default; text-decoration: none; }
  `,
})
export class SpendingReminderComponent {
  protected readonly data = inject<SpendingReminderFound>(MAT_DIALOG_DATA);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;
  protected readonly ref = inject<MatDialogRef<SpendingReminderComponent, SpendingReminderChoice>>(MatDialogRef);

  /** The title's number: the anos that are free to send, with a comma between the thousands. */
  protected readonly anos = groupedAnos(this.data.available);
  /** False for the first CONFIRM_ARM_MS after the box was made: the three buttons and the link are off until it turns true. */
  protected readonly armed = signal(false);

  constructor() {
    const timer = setTimeout(() => this.armed.set(true), CONFIRM_ARM_MS);
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
    const session = inject(SessionService);
    effect(() => {
      if (session.anopodId() === null) this.ref.close();
    });
  }
}

/** Opens the box of the spending account reminder and waits for its answer: where the person wants to go, or null for "Not now" and for a step back in the browser. It is opened as the confirmation box is (askConfirm in confirm-dialog.component): a click outside it and the Escape key do nothing, and the focus goes to the box itself. */
export function askSpendingReminder(dialog: MatDialog, found: SpendingReminderFound): Promise<SpendingReminderChoice | null> {
  const ref = dialog.open<SpendingReminderComponent, SpendingReminderFound, SpendingReminderChoice>(SpendingReminderComponent, {
    data: found,
    disableClose: true,
    autoFocus: 'dialog',
    width: '480px',
    maxWidth: 'calc(100vw - 32px)',
  });
  return firstValueFrom(ref.afterClosed()).then((answer) => answer ?? null);
}
