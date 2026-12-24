import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../services/language.service';

/** Who a new tool is for: the member alone, or the member and the people whom they invite. */
export type WhoFor = 'me' | 'others';

/**
 * The question before a new tool is made, opened with MatDialog by askWhoFor
 * below from the round "+" of the anoTools screen (anotools.page): who the
 * tool is for. "Only me" makes an ordinary anoTool, and "Me and people I
 * invite" an anoCloudTool. Under the second answer stands that the type of
 * a tool is chosen here and for good: Joy makes the tool for one type or
 * for the other, and the two have different keys. "Add" on the page of a
 * cloud-enabled tool of the anoStore (anostore-tool.page) asks the same
 * question with the same box, before the tool is added.
 *
 * As with the confirmation box (confirm-dialog.component), a step back in
 * the browser's history closes the box with no answer. A tap outside it
 * does so too: nothing has been made yet.
 */
@Component({
  selector: 'app-who-for-dialog',
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title>{{ t().anocloudtools.whoTitle }}</h2>
    <mat-dialog-content>
      <div class="answers">
        <button mat-stroked-button type="button" mat-dialog-close="me">{{ t().anocloudtools.whoMe }}</button>
        <button mat-stroked-button type="button" mat-dialog-close="others">{{ t().anocloudtools.whoOthers }}</button>
        <p>{{ t().anocloudtools.whoOthersWhat }}</p>
      </div>
    </mat-dialog-content>
  `,
  styles: `
    .answers { display: flex; flex-direction: column; gap: 12px; padding: 4px 0 8px; }
    p { margin: -4px 4px 0; font-size: 13px; line-height: 1.4; color: var(--mat-sys-on-surface-variant); }
  `,
})
export class WhoForDialogComponent {
  protected readonly t = inject(LanguageService).words;
}

/** Asks who a new tool is for: `me` or `others`, or null when the box was closed with no answer. */
export function askWhoFor(dialog: MatDialog): Promise<WhoFor | null> {
  const ref = dialog.open<WhoForDialogComponent, undefined, WhoFor>(WhoForDialogComponent, { autoFocus: 'dialog', width: '400px', maxWidth: 'calc(100vw - 32px)' });
  return firstValueFrom(ref.afterClosed()).then((answer) => answer ?? null);
}
