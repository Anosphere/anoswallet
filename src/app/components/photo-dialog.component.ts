import { Component, Signal, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../services/language.service';

/** What opens the box: the picture, which hands out its address, one of the browser's own, once it is there, or null when it did not come or did not open. For a chat's photo also `download`, which the button Download runs straight from its tap; `canDelete`, which gives the box the button Delete; `deleteOff`, which is true while that button cannot be tapped; and `said`, a sentence that the box shows under the picture, or null. */
export interface PhotoData {
  picture: Promise<string | null>;
  download?: () => void;
  canDelete?: boolean;
  deleteOff?: Signal<boolean>;
  said?: Signal<string | null>;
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
 * A conversation opens the same box for a chat's photo, when a member
 * taps the photo (showChatPhoto; forclaude/chat-photos-plan-1.md). The
 * box then has two buttons more. Download hands the photo over as a
 * file, straight from its tap: on an iPhone or an iPad through the
 * phone's own share sheet, where "Save Image" puts the photo into
 * Photos, and everywhere else as a plain download (handOver in
 * keepers.service); when the phone would not open its sheet, the box
 * says the sentence that the conversation hands it. Delete is there for
 * the photo's sender, in a chat in which a member deletes their own
 * messages: it closes the box, and the conversation then asks before it
 * deletes anything.
 *
 * The box owns nothing. The picture's address belongs to whoever opened
 * the box: to the page of an anoTool, which hands it back to the browser
 * when it is left, and for a chat's photo to chat-photos.service, which
 * hands it back when no box shows the photo any more.
 */
@Component({
  selector: 'app-photo-dialog',
  imports: [MatButtonModule, MatDialogModule, MatIconModule, MatProgressBarModule],
  template: `
    <mat-dialog-content>
      @if (picture(); as address) {
        <img class="picture" [src]="address" [alt]="t().anotools.photo" />
      } @else if (failed()) {
        <p class="error">{{ t().keepers.photoNotLoaded }}</p>
      } @else {
        <mat-progress-bar mode="indeterminate" />
      }
      @if (data.said?.(); as sentence) {
        <p class="said" role="status">{{ sentence }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (data.canDelete) {
        <button mat-button type="button" [mat-dialog-close]="'delete'" [disabled]="data.deleteOff?.() ?? false">{{ t().chatRoom.delete }}</button>
      }
      @if (data.download; as download) {
        <button mat-button type="button" (click)="download()" [disabled]="picture() === null"><mat-icon>download</mat-icon>{{ t().keepers.download }}</button>
      }
      <button mat-button type="button" [mat-dialog-close]="true">{{ t().anotools.close }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-dialog-content { padding-top: 20px; }
    .picture { display: block; max-width: 100%; height: auto; max-height: 60vh; margin: 0 auto; border-radius: 8px; background: var(--mat-sys-surface-container); }
    .error { margin: 0; color: var(--mat-sys-error); }
    .said { margin: 12px 0 0; }
    mat-progress-bar { margin: 12px 0; }
  `,
})
export class PhotoDialogComponent {
  protected readonly data = inject<PhotoData>(MAT_DIALOG_DATA);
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

/** Opens the box for one photo of a chat, with the buttons Download and, when `canDelete` says so, Delete beside Close, and waits until it is closed: true when it was closed by Delete, false for every other way. `download` is run straight from the tap on Download. Delete cannot be tapped while `deleteOff` is true, and the box shows the sentence of `said` while it has one. The box is otherwise the one that showPhoto opens. */
export function showChatPhoto(dialog: MatDialog, picture: Promise<string | null>, name: string, download: () => void, canDelete: boolean, deleteOff: Signal<boolean>, said: Signal<string | null>): Promise<boolean> {
  const ref = dialog.open<PhotoDialogComponent, PhotoData, unknown>(PhotoDialogComponent, {
    data: { picture, download, canDelete, deleteOff, said },
    disableClose: true,
    autoFocus: 'dialog',
    ariaLabel: name,
    width: '480px',
    maxWidth: 'calc(100vw - 32px)',
  });
  return firstValueFrom(ref.afterClosed()).then((answer) => answer === 'delete');
}
