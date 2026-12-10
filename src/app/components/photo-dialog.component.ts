import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { LanguageService } from '../services/language.service';

/** What opens the box: the picture, which hands out its address, one of the browser's own, once it is there, or null when it did not come or did not open. */
export interface PhotoData {
  picture: Promise<string | null>;
}

/**
 * The box for one photo: a pop-up box of the wallet's own beside the
 * confirmation box (confirm-dialog.component), opened with MatDialog by
 * showPhoto below. The page of one anoTool opens it when a member taps
 * the small picture of an entry's photo in one of the tool's lists
 * (anotool.page, anotool-frame.ts): it shows that photo at 720 pixels,
 * over the tool's page, which stays as it is behind it.
 *
 * The box opens at once, with a thin moving bar while the picture is
 * fetched and opened. Then it shows the picture, no wider than the box
 * and no higher than a good half of the screen, or, when the picture
 * did not come or did not open, one sentence that says so. It has one
 * button, Close. As with the confirmation box, a click outside the box
 * and the Escape key do nothing, the focus goes to the box itself, and
 * a step back in the browser's history closes it.
 *
 * The box owns nothing: the picture's address belongs to the page that
 * opened it, which hands it back to the browser when it is left.
 */
@Component({
  selector: 'app-photo-dialog',
  imports: [MatButtonModule, MatDialogModule, MatProgressBarModule],
  template: `
    <mat-dialog-content>
      @if (picture(); as address) {
        <img class="picture" [src]="address" [alt]="t().anotools.photo" />
      } @else if (failed()) {
        <p class="error">{{ t().keepers.photoNotLoaded }}</p>
      } @else {
        <mat-progress-bar mode="indeterminate" />
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [mat-dialog-close]="true">{{ t().anotools.close }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-dialog-content { padding-top: 20px; }
    .picture { display: block; max-width: 100%; height: auto; max-height: 60vh; margin: 0 auto; border-radius: 8px; background: var(--mat-sys-surface-container); }
    .error { margin: 0; color: var(--mat-sys-error); }
    mat-progress-bar { margin: 12px 0; }
  `,
})
export class PhotoDialogComponent {
  private readonly data = inject<PhotoData>(MAT_DIALOG_DATA);
  protected readonly t = inject(LanguageService).words;

  /** The picture's address, once it is there; null until then, and when the picture did not come. */
  protected readonly picture = signal<string | null>(null);
  /** The picture did not come or did not open: the box says so. */
  protected readonly failed = signal(false);

  constructor() {
    this.data.picture.then(
      (address) => {
        if (address === null) this.failed.set(true);
        else this.picture.set(address);
      },
      () => this.failed.set(true),
    );
  }
}

/** Opens the box for one photo. `name` is what the box is called for a reader who does not see it. A click outside the box and the Escape key do nothing (disableClose), the focus goes to the box itself, and a step back or forward in the browser's history closes it (Angular Material's closeOnNavigation, on by default). */
export function showPhoto(dialog: MatDialog, picture: Promise<string | null>, name: string): void {
  dialog.open<PhotoDialogComponent, PhotoData>(PhotoDialogComponent, {
    data: { picture },
    disableClose: true,
    autoFocus: 'dialog',
    ariaLabel: name,
    width: '480px',
    maxWidth: 'calc(100vw - 32px)',
  });
}
