import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { ToolFrame, ToolLine } from '../anotool-frame';
import { askConfirm } from '../components/confirm-dialog.component';
import { AnoToolsService, toolColour, toolIcon, toolIconDark } from '../services/anotools.service';
import { LanguageService } from '../services/language.service';
import { AnoTool } from '../services/masterpod-api.service';

/** How long a sentence that says what a press did stays in the line at the bottom of the screen. A sentence that says what went wrong stays until the next press. */
const DONE_LINE_MS = 4000;

/**
 * The page of one anoTool, at /anopod/tools/<the tool's id>. It is
 * reached by a tap on a tool of the anoTools screen (anotools.page), and
 * by its address.
 *
 * At the top stands a row of the wallet's own: an arrow that leads back
 * to the anoTools screen, the tool's icon on its square, and its title.
 * Under it is the tool's own page, in a frame. The tool's words, its
 * language and its look are the tool's. The page reads the tool
 * (/get-anotool) and hands it to anotool-frame.ts, which builds the
 * frame, makes the tool's buttons work and fills its lists; that file's
 * head says how a tool's page gets into the frame and what keeps a
 * script out of it. This page makes neither the frame nor anything in
 * it through its template.
 *
 * Three more things on the screen are the wallet's own, in the wallet's
 * language. The line at the bottom of the screen shows a thin moving bar
 * while a press is under way, and then one sentence: what was done,
 * which goes away after DONE_LINE_MS, or what went wrong, which stays
 * until the next press. It stands at the bottom of the screen wherever
 * the page is scrolled to, as wide as the page's own column, and the
 * page is that much longer at its end while the line shows, so that a
 * button at the end of a tool's page can be scrolled out from under it.
 * The box that asks before a delete is the wallet's confirmation box,
 * with the red second button. And "Show more" under a list, which
 * anotool-frame.ts puts into the tool's page.
 *
 * A tool that did not come has one sentence with Retry in its place. An
 * address that names no tool of this pod says that the tool is not in
 * the pod. Nothing of a tool is kept: the tool is read again at every
 * opening, and leaving the page takes the frame away.
 */
@Component({
  selector: 'app-anotool-page',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule],
  template: `
    <mat-card appearance="outlined">
      <div class="top">
        <a mat-icon-button routerLink="/anopod/tools" [attr.aria-label]="t().anotools.back"><mat-icon>arrow_back</mat-icon></a>
        @if (tool(); as shown) {
          <span class="square" [class.dark]="iconDark(shown.colour)" [style.background-color]="colour(shown.colour)">
            @if (icon(shown.icon); as name) {
              <mat-icon>{{ name }}</mat-icon>
            }
          </span>
          <h1 class="name">{{ shown.title }}</h1>
        }
      </div>
      @if (trouble() === 'gone') {
        <p class="error">{{ t().anotools.notYours }}</p>
      } @else if (trouble() === 'failed') {
        <p class="error">{{ t().anotools.toolFailed }}</p>
        <button mat-button type="button" class="retry" (click)="load()">{{ t().common.retry }}</button>
      } @else if (tool() === null) {
        <mat-progress-bar mode="indeterminate" />
      }
      <div #place class="place"></div>
    </mat-card>
    <div class="room" [style.height.px]="lineHeight()"></div>
    <div #strip class="line" role="status" [style.left.px]="lineLeft()" [style.width.px]="lineWidth()">
      @if (line(); as now) {
        @if (now.kind === 'working') {
          <mat-progress-bar mode="indeterminate" [attr.aria-label]="t().anotools.working" />
        } @else {
          <p>{{ now.text }}</p>
        }
      }
    </div>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    mat-card { overflow: hidden; }
    .top { display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 4px 12px 4px 4px; }
    .square { flex: none; width: 32px; height: 32px; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: #fff; }
    .square.dark { color: #1c1b1f; }
    .square mat-icon { width: 20px; height: 20px; font-size: 20px; }
    .name { margin: 0; min-width: 0; font-size: 1.125rem; font-weight: 500; line-height: 1.3; overflow-wrap: anywhere; }
    .error { margin: 8px 16px; color: var(--mat-sys-error); }
    .retry { align-self: flex-start; margin: 0 8px 8px; }
    .place { border-top: 1px solid var(--mat-sys-outline-variant); }
    .line { position: fixed; bottom: 0; z-index: 5; box-sizing: border-box; border-radius: 4px 4px 0 0; overflow: hidden; background: var(--mat-sys-inverse-surface); color: var(--mat-sys-inverse-on-surface); }
    .line p { margin: 0; padding: 12px 16px; font-size: 14px; line-height: 1.4; }
  `,
})
export class AnoToolPage {
  /** The tool, from the address: its id. */
  readonly toolId = input.required<string>();

  private readonly anotools = inject(AnoToolsService);
  private readonly dialog = inject(MatDialog);
  private readonly lang = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = this.lang.words;

  /** Where the frame goes: an empty element of this page's own. The frame itself is made by anotool-frame.ts, with the browser's own calls. */
  private readonly place = viewChild.required<ElementRef<HTMLElement>>('place');
  /** The line at the bottom of the screen. */
  private readonly strip = viewChild.required<ElementRef<HTMLElement>>('strip');

  /** The tool that the page shows; null until it is read. */
  protected readonly tool = signal<AnoTool | null>(null);
  /** Why no tool is shown: the address names no tool of this pod, or the read failed. */
  protected readonly trouble = signal<'gone' | 'failed' | null>(null);
  /** What the line at the bottom of the screen shows; null while it shows nothing. */
  protected readonly line = signal<ToolLine | null>(null);
  /** The line's place on the screen: the left edge and the width of this page's own column. */
  protected readonly lineLeft = signal(0);
  protected readonly lineWidth = signal(0);
  /** How high the line is now: the page is that much longer at its end. */
  protected readonly lineHeight = signal(0);

  /** The frame with the tool's page; null while there is none. */
  private frame: ToolFrame | null = null;
  /** The loads counted, so a tool that comes after another one was asked for, or after the page was left, is dropped. */
  private loads = 0;
  /** What takes a sentence out of the line after DONE_LINE_MS. */
  private lineTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly colour = toolColour;
  protected readonly iconDark = toolIconDark;
  protected readonly icon = toolIcon;

  constructor() {
    // The tool is read when the page opens, and again when the address names another one.
    effect(() => {
      this.toolId();
      untracked(() => void this.load());
    });
    // The line keeps the place of the page's own column while the window changes, and the page's end keeps the line's height.
    let watcher: ResizeObserver | null = null;
    afterNextRender(() => {
      watcher = new ResizeObserver(() => {
        this.placeLine();
        this.lineHeight.set(this.strip().nativeElement.offsetHeight);
      });
      watcher.observe(this.host.nativeElement);
      watcher.observe(this.strip().nativeElement);
    });
    inject(DestroyRef).onDestroy(() => {
      this.loads += 1;
      this.frame?.close();
      this.frame = null;
      watcher?.disconnect();
      clearTimeout(this.lineTimer);
    });
  }

  /** Reads the tool that the address names and shows its page: when the page opens, and at Retry. */
  protected async load(): Promise<void> {
    const load = ++this.loads;
    this.frame?.close();
    this.frame = null;
    this.tool.set(null);
    this.trouble.set(null);
    this.show(null);
    const res = await this.anotools.get(this.toolId());
    if (load !== this.loads) return;
    if (!res.ok || typeof res.body?.toolId !== 'string' || !res.body.tool) {
      const reason = (res.body as { error?: unknown } | null)?.error;
      this.trouble.set((res.status === 404 && reason === 'tool not found') || (res.status === 400 && reason === 'invalid toolId') ? 'gone' : 'failed');
      return;
    }
    // The id as the masterpod wrote it, and not the address's own text: the tool's key is worked out from it.
    const { toolId, tool } = res.body;
    this.tool.set(tool);
    const frame = new ToolFrame(this.place().nativeElement, tool, {
      press: (button, taken) => this.anotools.press(toolId, button, taken),
      newEntryId: () => this.anotools.newEntryId(),
      confirmDelete: (count) => {
        const words = this.t().anotools;
        return askConfirm(this.dialog, { title: words.deleteTitle(count), lines: [], notes: [words.deleteText(count)], confirmLabel: words.delete, danger: true });
      },
      line: (line) => this.show(line),
      words: () => this.t(),
      tag: () => this.lang.tag(),
    });
    this.frame = frame;
    try {
      await frame.open();
    } catch {
      // A tool whose page cannot be built is a tool that did not come.
      if (load !== this.loads) return;
      frame.close();
      this.frame = null;
      this.tool.set(null);
      this.show(null);
      this.trouble.set('failed');
    }
  }

  /** Shows the line at the bottom of the screen, or takes it away with null. A sentence that says what was done goes away by itself. */
  private show(line: ToolLine | null): void {
    clearTimeout(this.lineTimer);
    this.placeLine();
    this.line.set(line);
    if (line?.kind === 'done') this.lineTimer = setTimeout(() => this.line.set(null), DONE_LINE_MS);
  }

  /** Puts the line under the page's own column. */
  private placeLine(): void {
    const column = this.host.nativeElement.getBoundingClientRect();
    this.lineLeft.set(column.left);
    this.lineWidth.set(column.width);
  }
}
