import { Component, ElementRef, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../services/language.service';

/** What opens the box: the picked photos in their order, each as an address of the browser's own for the JPEG that would be sent. */
export interface PhotoPickData {
  photos: string[];
}

/**
 * The box that a conversation shows after a pick of photos, before
 * anything is sent (forclaude/chat-photos-plan-1.md): a pop-up box of
 * the wallet's own beside the confirmation box
 * (confirm-dialog.component), opened with MatDialog by askPhotoPick
 * below. It shows the picked photos small, in the order in which they
 * would be sent, each with a cross that takes it out, and the two
 * buttons Cancel and Send. Each small photo is named by the word for a
 * photo and its number in the pick, so that a reader who does not see
 * the box hears which photo a cross takes out, and after a tap on a
 * cross the focus goes to the cross of the next photo. Nothing has left
 * the phone while it is open.
 * Send closes it with the photos that are left; Cancel, and the cross on
 * the last photo that is left, close it with none. As with the
 * confirmation box, a click outside the box and the Escape key do
 * nothing, the focus goes to the box itself, and a step back in the
 * browser's history closes it, with none.
 *
 * The box owns nothing: the photos' addresses belong to the conversation
 * that opened it.
 */
@Component({
  selector: 'app-photo-pick-dialog',
  imports: [MatButtonModule, MatDialogModule, MatIconModule],
  template: `
    <h2 mat-dialog-title>{{ t().chatRoom.photosToSend(left().length) }}</h2>
    <mat-dialog-content>
      <div class="photos">
        @for (photo of left(); track photo.place) {
          <div class="photo">
            <img [src]="photo.address" [alt]="t().chatRoom.photo + ' ' + (photo.place + 1)" />
            <button type="button" class="out" (click)="takeOut(photo.place)" [attr.aria-label]="t().chatRoom.photoTakeOut"><mat-icon>close</mat-icon></button>
          </div>
        }
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [mat-dialog-close]="null">{{ t().common.cancel }}</button>
      <button mat-flat-button type="button" (click)="send()">{{ t().common.send }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    .photos { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 8px; padding-top: 4px; }
    .photo { position: relative; aspect-ratio: 1; border-radius: 10px; overflow: hidden; background: var(--mat-sys-surface-container-high); }
    .photo img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .out { position: absolute; top: 4px; right: 4px; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgb(0 0 0 / 60%); color: #fff; cursor: pointer; }
    .out mat-icon { font-size: 18px; width: 18px; height: 18px; }
  `,
})
export class PhotoPickDialogComponent {
  private readonly data = inject<PhotoPickData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<PhotoPickDialogComponent, number[] | null>>(MatDialogRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(LanguageService).words;

  /** The places, in the pick, of the photos that were taken out. */
  private readonly out = signal<ReadonlySet<number>>(new Set());
  /** The photos that are left, each with its place in the pick. */
  protected readonly left = computed(() => this.data.photos.map((address, place) => ({ address, place })).filter((photo) => !this.out().has(photo.place)));

  /** The cross on a photo: the photo is taken out. With the last one the box closes, and nothing is sent. */
  protected takeOut(place: number): void {
    const at = this.left().findIndex((photo) => photo.place === place);
    this.out.update((out) => new Set(out).add(place));
    if (this.left().length === 0) {
      this.ref.close(null);
      return;
    }
    // The cross that was tapped is gone with its photo: the focus goes to the cross that now stands in its place, or to the last one.
    setTimeout(() => {
      const crosses = this.host.nativeElement.querySelectorAll<HTMLButtonElement>('button.out');
      crosses[Math.min(Math.max(at, 0), crosses.length - 1)]?.focus();
    });
  }

  /** Send: the box closes with the places of the photos that are left. */
  protected send(): void {
    this.ref.close(this.left().map((photo) => photo.place));
  }
}

/** Opens the box and waits for its answer: the places, in `photos`, of the photos that are to be sent, in their order; null when nothing is to be sent, by Cancel, by the cross on the last photo, or by a step back or forward in the browser's history, which closes every dialog (Angular Material's closeOnNavigation, on by default). A click outside the box and the Escape key do nothing (disableClose), and the focus goes to the box itself. */
export function askPhotoPick(dialog: MatDialog, photos: string[]): Promise<number[] | null> {
  const ref = dialog.open<PhotoPickDialogComponent, PhotoPickData, number[] | null>(PhotoPickDialogComponent, {
    data: { photos },
    disableClose: true,
    autoFocus: 'dialog',
    width: '480px',
    maxWidth: 'calc(100vw - 32px)',
  });
  return firstValueFrom(ref.afterClosed()).then((answer) => (Array.isArray(answer) && answer.length > 0 ? answer : null));
}
