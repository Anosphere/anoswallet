import { Component, DestroyRef, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { AnoToolsService, toolColour, toolIcon, toolIconDark } from '../services/anotools.service';
import { LanguageService } from '../services/language.service';
import { AnoToolItem } from '../services/masterpod-api.service';

/**
 * The anoTools screen, at /anopod/tools: a person's anoTools, the small
 * apps of their own that live in their anoPod. No menu entry, tile or
 * button of the wallet leads to it: it is reached by its address, and by
 * the arrow at the top of a tool's own page (anotool.page).
 *
 * Under the title stands one sentence that says what an anoTool is, and
 * under it the pod's tools in the order in which they were made
 * (/list-anotools), as many in a row as fit: each an icon on a square of
 * the tool's colour, with the tool's title under it. A tap opens the tool
 * on a page of its own. A pod that has no tool reads that it has none. A
 * read that fails shows one sentence with Retry, which is what a business
 * pod sees: the masterpod refuses it the read.
 *
 * The page holds nothing between two openings: the tools are read again
 * each time.
 */
@Component({
  selector: 'app-anotools-page',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().anotools.title }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        <p>{{ t().anotools.what }}</p>
        @if (tools(); as list) {
          @if (list.length === 0) {
            <p class="muted">{{ t().anotools.none }}</p>
          }
          <div class="grid">
            @for (tool of list; track tool.toolId) {
              <a class="tool" [routerLink]="['/anopod/tools', tool.toolId]">
                <span class="square" [class.dark]="iconDark(tool.colour)" [style.background-color]="colour(tool.colour)">
                  @if (icon(tool.icon); as name) {
                    <mat-icon>{{ name }}</mat-icon>
                  }
                </span>
                <span class="name">{{ tool.title }}</span>
              </a>
            }
          </div>
        } @else if (failed()) {
          <p class="error">{{ t().anotools.listFailed }}</p>
          <button mat-button type="button" (click)="load()">{{ t().common.retry }}</button>
        } @else {
          <mat-progress-bar mode="indeterminate" />
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 16px 8px; margin: 16px 0 8px; }
    .tool { display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 0; color: var(--mat-sys-on-surface); text-decoration: none; }
    .square { width: 64px; height: 64px; border-radius: 16px; display: flex; align-items: center; justify-content: center; color: #fff; }
    .square.dark { color: #1c1b1f; }
    .square mat-icon { width: 32px; height: 32px; font-size: 32px; }
    .name { max-width: 100%; font-size: 13px; line-height: 1.3; text-align: center; overflow-wrap: anywhere; }
    mat-progress-bar { margin-top: 12px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class AnoToolsPage {
  private readonly anotools = inject(AnoToolsService);
  protected readonly t = inject(LanguageService).words;

  /** The pod's tools; null until they are read. */
  protected readonly tools = signal<AnoToolItem[] | null>(null);
  /** The read failed: the page says so, and Retry reads again. */
  protected readonly failed = signal(false);
  /** The reads counted, so an answer that comes after a newer read began, or after the page was left, is dropped. */
  private reads = 0;

  protected readonly colour = toolColour;
  protected readonly iconDark = toolIconDark;
  protected readonly icon = toolIcon;

  constructor() {
    void this.load();
    inject(DestroyRef).onDestroy(() => {
      this.reads += 1;
    });
  }

  /** Reads the pod's tools: when the page opens, and at Retry. */
  protected async load(): Promise<void> {
    const read = ++this.reads;
    this.tools.set(null);
    this.failed.set(false);
    const res = await this.anotools.list();
    if (read !== this.reads) return;
    if (res.ok && Array.isArray(res.body?.tools)) this.tools.set(res.body.tools);
    else this.failed.set(true);
  }
}
