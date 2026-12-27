import { Component, DestroyRef, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { AnoStoreService } from '../services/anostore.service';
import { LanguageService } from '../services/language.service';
import { AnoStoreTool } from '../services/masterpod-api.service';

/**
 * The page "anoStore", at /anopod/store: the tools that approved makers
 * made for the anoSphere. It is reached by the icon anoStore of the
 * anoTools screen (anotools.page), and by the arrow of the page of one
 * of its tools (anostore-tool.page).
 *
 * Under the title stands one sentence that says what the anoStore is,
 * and under it the tools (/list-anostore), the newest first, each with
 * its picture, its title and its one sentence. A tool's picture is the
 * file icon.png of the tool's folder, which is served under the tool's
 * own host name (AnoStoreService.picture). A tap on a tool opens that
 * tool's page, where a member
 * reads what its maker wrote about it and adds it. An anoStore with no
 * tool says so. A read that fails shows one sentence with Retry, which
 * is what a business pod sees: the masterpod refuses it the read.
 *
 * The tools are read again at every opening, and the page holds nothing.
 */
@Component({
  selector: 'app-anostore-page',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule],
  template: `
    <mat-card appearance="outlined">
      <div class="top">
        <a mat-icon-button routerLink="/anopod/tools" [attr.aria-label]="t().anotools.back"><mat-icon>arrow_back</mat-icon></a>
        <h1>{{ t().anostore.title }}</h1>
      </div>
      <mat-card-content>
        <p>{{ t().anostore.what }}</p>
        @if (tools(); as list) {
          @if (list.length === 0) {
            <p class="muted">{{ t().anostore.none }}</p>
          }
          @for (tool of list; track tool.storeToolId) {
            <a class="row" [routerLink]="['/anopod/store', tool.storeToolId]">
              @if (picture(tool.folder); as address) {
                <img [src]="address" alt="" />
              }
              <span class="texts">
                <span class="name">{{ tool.title }}</span>
                <span class="muted">{{ tool.sentence }}</span>
              </span>
            </a>
          }
        } @else if (failed()) {
          <p class="error">{{ t().anostore.listFailed }}</p>
          <button mat-button type="button" (click)="load()">{{ t().common.retry }}</button>
        } @else {
          <mat-progress-bar mode="indeterminate" />
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .top { display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 4px 12px 4px 4px; }
    h1 { margin: 0; font-size: 1.125rem; font-weight: 500; line-height: 1.3; }
    p { line-height: 1.4; overflow-wrap: anywhere; }
    .row { display: flex; align-items: center; gap: 12px; padding: 12px 0; color: var(--mat-sys-on-surface); text-decoration: none; }
    .row + .row { border-top: 1px solid var(--mat-sys-outline-variant); }
    .row img { flex: none; width: 56px; height: 56px; border-radius: 14px; object-fit: cover; background: var(--mat-sys-surface-container-high); }
    .texts { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; line-height: 1.4; overflow-wrap: anywhere; }
    .name { font-weight: 500; }
    mat-progress-bar { margin-top: 12px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class AnoStorePage {
  private readonly anostore = inject(AnoStoreService);
  protected readonly t = inject(LanguageService).words;

  /** The tools of the anoStore, the newest first; null until they are read. */
  protected readonly tools = signal<AnoStoreTool[] | null>(null);
  /** The read failed: the page says so, and Retry reads again. */
  protected readonly failed = signal(false);
  /** The reads counted, so an answer that comes after a newer read began, or after the page was left, is dropped. */
  private reads = 0;

  /** The URL of a tool's picture, or null while the wallet's settings are not read. */
  protected picture(folder: string): string | null {
    return this.anostore.picture(folder);
  }

  constructor() {
    void this.load();
    inject(DestroyRef).onDestroy(() => {
      this.reads += 1;
    });
  }

  /** Reads the tools of the anoStore: when the page opens, and at Retry. */
  protected async load(): Promise<void> {
    const read = ++this.reads;
    this.tools.set(null);
    this.failed.set(false);
    const res = await this.anostore.list();
    if (read !== this.reads) return;
    if (res.ok && Array.isArray(res.body?.tools)) this.tools.set(res.body.tools);
    else this.failed.set(true);
  }
}
