import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { AnoCircle } from '../services/anoshare.service';
import { LanguageService } from '../services/language.service';

/** What the Share dialog is opened with: the pod's own circles, and the ids of the circles that the keeper is shared with at this moment. */
export interface ShareKeeperData {
  circles: AnoCircle[];
  shared: string[];
}

/** What a Save of the Share dialog answers: the circles that the keeper is to be shared with from now on, and the ones that it is to be taken out of, by their ids. */
export interface ShareKeeperAnswer {
  add: string[];
  remove: string[];
}

/**
 * The Share dialog of the page of one keeper (keeper.page), opened with
 * MatDialog by askShareKeeper below: the list of the person's own
 * anoCircles, a checkbox beside each, and Save. A circle that the keeper
 * is shared with has its tick. Ticking a circle and Save shares the
 * keeper with it; taking a tick off and Save stops sharing it with that
 * circle. Save closes the box with what changed, and the page does the
 * rest. A person who has no circle reads where to make one.
 *
 * As with the confirmation box (confirm-dialog.component), a step back
 * in the browser's history closes the box with no answer. A tap outside
 * it does so too: nothing has been written yet.
 */
@Component({
  selector: 'app-share-keeper-dialog',
  imports: [MatButtonModule, MatCheckboxModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title>{{ t().anoshare.shareTitle }}</h2>
    <mat-dialog-content>
      @if (data.circles.length === 0) {
        <p>{{ t().anoshare.shareNoCircles }}</p>
      } @else {
        <p class="muted">{{ t().anoshare.shareWhat }}</p>
        <div class="circles">
          @for (circle of data.circles; track circle.circleId) {
            <mat-checkbox [checked]="ticked().has(circle.circleId)" (change)="tick(circle.circleId, $event.checked)">
              <span class="name">{{ circle.name ?? t().anoshare.circleNoName }}</span>
              <span class="muted"> · {{ t().anoshare.peopleIn(circle.people) }}</span>
            </mat-checkbox>
          }
        </div>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ t().common.cancel }}</button>
      @if (data.circles.length > 0) {
        <button mat-flat-button type="button" (click)="save()" [disabled]="!changed()">{{ t().anoshare.save }}</button>
      }
    </mat-dialog-actions>
  `,
  styles: `
    .circles { display: flex; flex-direction: column; padding: 4px 0 8px; }
    p { margin: 0 0 8px; line-height: 1.4; }
    .name { overflow-wrap: anywhere; }
    .muted { color: var(--mat-sys-on-surface-variant); }
  `,
})
export class ShareKeeperDialogComponent {
  protected readonly data = inject<ShareKeeperData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<ShareKeeperDialogComponent, ShareKeeperAnswer>>(MatDialogRef);
  protected readonly t = inject(LanguageService).words;

  /** The ids of the circles that have a tick. */
  protected readonly ticked = signal<ReadonlySet<string>>(new Set(this.data.shared));

  /** A checkbox was tapped. */
  protected tick(circleId: string, on: boolean): void {
    this.ticked.update((now) => {
      const next = new Set(now);
      if (on) next.add(circleId);
      else next.delete(circleId);
      return next;
    });
  }

  /** The ticks are no longer the ones that the box opened with: Save is on. */
  protected changed(): boolean {
    const ticked = this.ticked();
    return ticked.size !== this.data.shared.length || this.data.shared.some((circleId) => !ticked.has(circleId));
  }

  /** Save: the box closes with the circles that got a tick and the ones that lost theirs. */
  protected save(): void {
    const ticked = this.ticked();
    const before = new Set(this.data.shared);
    this.ref.close({ add: this.data.circles.map((one) => one.circleId).filter((circleId) => ticked.has(circleId) && !before.has(circleId)), remove: this.data.shared.filter((circleId) => !ticked.has(circleId)) });
  }
}

/** Opens the Share dialog for a keeper: what a Save changed, or null when the box was closed with no Save. */
export function askShareKeeper(dialog: MatDialog, data: ShareKeeperData): Promise<ShareKeeperAnswer | null> {
  const ref = dialog.open<ShareKeeperDialogComponent, ShareKeeperData, ShareKeeperAnswer>(ShareKeeperDialogComponent, { data, autoFocus: 'dialog', width: '400px', maxWidth: 'calc(100vw - 32px)' });
  return firstValueFrom(ref.afterClosed()).then((answer) => answer ?? null);
}
