import { Component, DestroyRef, ElementRef, afterNextRender, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { AnoToolsService, toolColour, toolIcon, toolIconDark } from '../services/anotools.service';
import { LanguageService } from '../services/language.service';
import { AnoToolItem } from '../services/masterpod-api.service';
import { ToolMakerService } from '../services/tool-maker.service';

/** How long the sentence that a tool was kept stays in the line at the bottom of the screen. */
const DONE_LINE_MS = 4000;

/**
 * The anoTools screen, at /anopod/tools: a person's anoTools, the small
 * apps of their own that live in their anoPod. It is reached by the icon
 * anoTools of the anoPod page (anopod.page), by the arrow at the top of
 * a tool's own page (anotool.page) and of the tool maker
 * (tool-maker.page), and after a tool was kept or deleted.
 *
 * Under the title stands one sentence that says what an anoTool is, and
 * under it the pod's tools in the order in which they were made
 * (/list-anotools), as many in a row as fit: each an icon on a square of
 * the tool's colour, with the tool's title under it. A tap opens the tool
 * on a page of its own. A tool that Joy made and that the member has not
 * kept yet is not among them: it waits in the tool maker. After the
 * tools stands a round "+", which opens the tool maker for a new tool. A
 * pod that has no tool reads that it has none, and has the "+". A read
 * that fails shows one sentence with Retry and no "+", which is what a
 * business pod sees: the masterpod refuses it the read.
 *
 * When the screen opens right after a tool was kept in the tool maker,
 * the line at the bottom of the screen says so for DONE_LINE_MS. It is
 * the wallet's own line, as the page of one tool has it.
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
            <a class="tool" routerLink="/anopod/tools/new" [attr.aria-label]="t().anotools.make">
              <span class="circle"><mat-icon>add</mat-icon></span>
            </a>
          </div>
        } @else if (failed()) {
          <p class="error">{{ t().anotools.listFailed }}</p>
          <button mat-button type="button" (click)="load()">{{ t().common.retry }}</button>
        } @else {
          <mat-progress-bar mode="indeterminate" />
        }
      </mat-card-content>
    </mat-card>
    <div class="line" role="status" [style.left.px]="lineLeft()" [style.width.px]="lineWidth()">
      @if (line(); as text) {
        <p>{{ text }}</p>
      }
    </div>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 16px 8px; margin: 16px 0 8px; }
    .tool { display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 0; color: var(--mat-sys-on-surface); text-decoration: none; }
    .square { width: 64px; height: 64px; border-radius: 16px; display: flex; align-items: center; justify-content: center; color: #fff; }
    .square.dark { color: #1c1b1f; }
    .square mat-icon { width: 32px; height: 32px; font-size: 32px; }
    .circle { width: 64px; height: 64px; box-sizing: border-box; border-radius: 50%; display: flex; align-items: center; justify-content: center; border: 2px solid var(--mat-sys-outline); color: var(--mat-sys-on-surface-variant); }
    .circle mat-icon { width: 32px; height: 32px; font-size: 32px; }
    .name { max-width: 100%; font-size: 13px; line-height: 1.3; text-align: center; overflow-wrap: anywhere; }
    mat-progress-bar { margin-top: 12px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
    .line { position: fixed; bottom: 0; z-index: 5; box-sizing: border-box; border-radius: 4px 4px 0 0; overflow: hidden; background: var(--mat-sys-inverse-surface); color: var(--mat-sys-inverse-on-surface); }
    .line p { margin: 0; padding: 12px 16px; font-size: 14px; line-height: 1.4; }
  `,
})
export class AnoToolsPage {
  private readonly anotools = inject(AnoToolsService);
  private readonly maker = inject(ToolMakerService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(LanguageService).words;

  /** The pod's tools; null until they are read. */
  protected readonly tools = signal<AnoToolItem[] | null>(null);
  /** The read failed: the page says so, and Retry reads again. */
  protected readonly failed = signal(false);
  /** The reads counted, so an answer that comes after a newer read began, or after the page was left, is dropped. */
  private reads = 0;
  /** What the line at the bottom of the screen says; null while it shows nothing. */
  protected readonly line = signal<string | null>(null);
  /** The line's place on the screen: the left edge and the width of this page's own column. */
  protected readonly lineLeft = signal(0);
  protected readonly lineWidth = signal(0);

  protected readonly colour = toolColour;
  protected readonly iconDark = toolIconDark;
  protected readonly icon = toolIcon;

  constructor() {
    void this.load();
    // A tool was kept in the tool maker right before this screen opened: the line says so, under the page's own column, and goes away by itself.
    let lineTimer: ReturnType<typeof setTimeout> | undefined;
    let watcher: ResizeObserver | null = null;
    const kept = this.maker.takeKeptTool();
    afterNextRender(() => {
      const place = () => {
        const column = this.host.nativeElement.getBoundingClientRect();
        this.lineLeft.set(column.left);
        this.lineWidth.set(column.width);
      };
      watcher = new ResizeObserver(place);
      watcher.observe(this.host.nativeElement);
      place();
      if (!kept) return;
      this.line.set(this.t().toolMaker.keptTool);
      lineTimer = setTimeout(() => this.line.set(null), DONE_LINE_MS);
    });
    inject(DestroyRef).onDestroy(() => {
      this.reads += 1;
      watcher?.disconnect();
      clearTimeout(lineTimer);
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
