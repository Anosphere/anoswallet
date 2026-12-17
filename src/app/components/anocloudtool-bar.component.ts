import { Component, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { CloudNews } from '../anotool-frame';
import { LanguageService } from '../services/language.service';

/**
 * The wallet's own bar over an anoCloudTool, on the page of one tool
 * (anotool.page). It stays at the top of the screen while the tool
 * scrolls. It always says whose tool this is, how many people are in it,
 * and that others can read what is saved there: the tool's own page is its
 * owner's, and can say anything.
 *
 * Under that it says what is new. When somebody else has saved, changed or
 * deleted something that the tool's lists do not show yet, it says so with
 * the button "Show", which has the lists filled again. When the owner has
 * changed the tool itself, it says that with the button "Open it again":
 * the page that stands there is the tool of before, and every press in it
 * is refused. What is new is worked out by the page's frame
 * (anotool-frame.ts).
 */
@Component({
  selector: 'app-anocloudtool-bar',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <p class="whose"><mat-icon>group</mat-icon><span>{{ t().anocloudtools.bar(owner(), people()) }} {{ people() === 1 ? t().anocloudtools.barAlone : t().anocloudtools.barOthers }}</span></p>
    <div role="status">
      @if (news() === 'tool') {
        <p class="news"><span>{{ t().anocloudtools.toolChanged(owner()) }}</span><button mat-button type="button" (click)="openAgain.emit()">{{ t().anocloudtools.openAgain }}</button></p>
      } @else if (news() === 'changed') {
        <p class="news"><span>{{ t().anocloudtools.changed }}</span><button mat-button type="button" (click)="show.emit()">{{ t().anocloudtools.show }}</button></p>
      }
    </div>
  `,
  styles: `
    :host { display: block; position: sticky; top: 0; z-index: 4; background: var(--mat-sys-surface-container); border-top: 1px solid var(--mat-sys-outline-variant); color: var(--mat-sys-on-surface-variant); }
    p { margin: 0; font-size: 13px; line-height: 1.4; overflow-wrap: anywhere; }
    .whose { display: flex; align-items: flex-start; gap: 8px; padding: 6px 12px; }
    .whose mat-icon { flex: none; width: 18px; height: 18px; font-size: 18px; }
    .news { display: flex; align-items: center; gap: 8px; padding: 0 4px 0 12px; border-top: 1px solid var(--mat-sys-outline-variant); background: var(--mat-sys-primary-container); color: var(--mat-sys-on-primary-container); font-size: 14px; }
    .news span { flex: 1; min-width: 0; padding: 6px 0; }
    .news button { flex: none; color: inherit; }
  `,
})
export class AnoCloudToolBarComponent {
  /** The username of the tool's owner. */
  readonly owner = input.required<string>();
  /** How many people are in the tool, its owner among them. */
  readonly people = input.required<number>();
  /** What is new; null when the tool shows everything. */
  readonly news = input<CloudNews | null>(null);
  /** A tap on "Show". */
  readonly show = output<void>();
  /** A tap on "Open it again". */
  readonly openAgain = output<void>();

  protected readonly t = inject(LanguageService).words;
}
