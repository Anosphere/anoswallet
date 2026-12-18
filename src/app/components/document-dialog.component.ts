import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { firstValueFrom } from 'rxjs';
import { DocumentBox, DocumentClosed, DocumentFrame, documentIsGone, documentRefused } from '../anotool-frame';
import { handOver } from '../services/keepers.service';
import { LanguageService } from '../services/language.service';
import { ApiResponse } from '../services/log.service';
import { AnoToolDocument } from '../services/masterpod-api.service';
import { askConfirm } from './confirm-dialog.component';

/** What opens the box: what the box does with its document, each as a call into the page of the tool behind it (DocumentBox in anotool-frame.ts), and a place into which the box writes how it ended, which the opener reads once the box has closed. */
export interface DocumentData {
  box: DocumentBox;
  ended: { how: DocumentClosed };
}

/**
 * The box for one document of an anoTool: a pop-up box of the wallet's
 * own beside the confirmation box (confirm-dialog.component) and the
 * box for one photo (photo-dialog.component), opened with MatDialog by
 * showDocument below. The page of one anoTool opens it when a member
 * taps a document's row in one of the tool's lists of documents, and
 * right after a button of the tool made a document (anotool.page,
 * anotool-frame.ts). It fills the screen and scrolls inside itself, and
 * the tool's page stays as it is behind it. It leaves the room free that
 * a phone needs for its clock, its camera and the line at its lower edge
 * (env(safe-area-inset-...)).
 *
 * The box opens at once, with a thin moving bar while the document is
 * read. Then it shows the document as its layout says, in a frame of
 * the wallet's own that anotool-frame.ts builds and fills
 * (DocumentFrame): the frame is as wide as the page of the layout and
 * is drawn as small as the box is wide. The small pictures of the
 * document's photos come after it, and when one did not come or did
 * not open, a sentence under the document says so. Under the document
 * stands, for a document that has an end, the day on which it will be
 * deleted. A document that did not come has one sentence in its place.
 *
 * The box has three buttons. Download has the masterpod build the
 * document's Word file and hands the file to the person as a keeper's
 * photo is handed over (handOver in keepers.service): the phone's own
 * sheet on an iPhone or an iPad, and a plain download everywhere else.
 * A sheet opens only for a tap that is a few seconds old, so the box
 * holds the file that was built last: when the phone opened no sheet,
 * the box says that the Word file is ready, and the next tap on
 * Download hands the held file over inside the tap. The file is held in
 * the page's memory while the box is open, and nowhere else. Delete
 * asks first, with the wallet's confirmation box and its red second
 * button, and closes this box after the masterpod's yes; the page
 * behind then reads its lists of documents again and says that the
 * document was deleted. In an anoCloudTool the button stands only for
 * whoever made the document and for the tool's owner. Close closes the
 * box. A thin bar moves above the buttons while a download or a delete
 * is under way, and what one of them has to say stands there. When the
 * masterpod says that the document is no longer there, the box says so,
 * and only Close is left.
 *
 * As with the other two boxes, a click outside the box and the Escape
 * key do nothing, the focus goes to the box itself, and a step back in
 * the browser's history closes it.
 *
 * The box owns nothing but the held file: the pictures that the frame
 * shows belong to the page that opened the box, which hands them back
 * to the browser when it is left.
 */
@Component({
  selector: 'app-document-dialog',
  imports: [MatButtonModule, MatDialogModule, MatProgressBarModule],
  template: `
    <mat-dialog-content>
      @if (reading()) {
        <mat-progress-bar mode="indeterminate" [attr.aria-label]="t().anotools.working" />
      }
      @if (trouble(); as text) {
        <p class="error">{{ text }}</p>
      }
      <div #place class="place"></div>
      @if (ends(); as day) {
        <p class="ends">{{ t().anotools.documentEnds(day) }}</p>
      }
      @if (pictureLost()) {
        <p class="error">{{ t().keepers.photoNotLoaded }}</p>
      }
    </mat-dialog-content>
    <div class="said" role="status">
      @if (working()) {
        <mat-progress-bar mode="indeterminate" [attr.aria-label]="t().anotools.working" />
      }
      @if (said(); as now) {
        <p [class.error]="now.failed">{{ now.text }}</p>
      }
    </div>
    <mat-dialog-actions align="end">
      @if (shown() !== null && !gone()) {
        <button mat-button type="button" [disabled]="working()" (click)="download()">{{ t().keepers.download }}</button>
        @if (mayDelete()) {
          <button mat-button type="button" [disabled]="working()" (click)="remove()">{{ t().anotools.delete }}</button>
        }
      }
      <button mat-button type="button" (click)="close()">{{ t().anotools.close }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    :host { --left: env(safe-area-inset-left, 0px); --right: env(safe-area-inset-right, 0px); --mat-dialog-with-actions-content-padding: 12px 12px 0; --mat-dialog-actions-padding: 4px calc(8px + var(--right)) calc(4px + env(safe-area-inset-bottom, 0px)) calc(8px + var(--left)); }
    :host mat-dialog-content { max-height: none; margin: env(safe-area-inset-top, 0px) var(--right) 0 var(--left); scrollbar-gutter: stable; }
    .place { min-width: 0; }
    .ends { margin: 12px 4px 0; }
    .error { margin: 12px 4px 0; color: var(--mat-sys-error); }
    .said { flex: none; margin: 0 var(--right) 0 var(--left); }
    .said p { margin: 0; padding: 8px 16px 0; font-size: 14px; line-height: 1.4; color: var(--mat-sys-on-surface); }
    .said p.error { color: var(--mat-sys-error); }
  `,
})
export class DocumentDialogComponent {
  private readonly data = inject<DocumentData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<DocumentDialogComponent>>(MatDialogRef);
  private readonly dialog = inject(MatDialog);
  private readonly lang = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = this.lang.words;

  /** Where the document's frame goes: an empty element of this box's own. The frame itself is made by anotool-frame.ts, with the browser's own calls. */
  private readonly place = viewChild.required<ElementRef<HTMLElement>>('place');

  /** True until the read of the document has ended. */
  protected readonly reading = signal(true);
  /** Why no document is shown: the sentence of a read that failed. */
  protected readonly trouble = signal<string | null>(null);
  /** The document that the box shows; null until it stands in its frame. */
  protected readonly shown = signal<AnoToolDocument | null>(null);
  /** The day on which the document will be deleted, as the wallet writes every date; null for a document with no end. */
  protected readonly ends = signal<string | null>(null);
  /** A small picture of the document did not come or did not open. */
  protected readonly pictureLost = signal(false);
  /** A download or a delete is under way: both buttons are off, and the bar moves. */
  protected readonly working = signal(false);
  /** What a download or a delete has to say; null while it has nothing to say. */
  protected readonly said = signal<{ text: string; failed: boolean } | null>(null);
  /** The masterpod said that the document is no longer there: Download and Delete are gone. */
  protected readonly gone = signal(false);
  /** This person can delete the document: in an anoCloudTool whoever made it can, and the tool's owner. */
  protected readonly mayDelete = computed(() => {
    const document = this.shown();
    return document !== null && this.data.box.mayDelete(document);
  });

  /** The document's frame; null while there is none. */
  private frame: DocumentFrame | null = null;
  /** The Word file that was built last, for the next tap on Download. */
  private held: File | null = null;
  /** The box was closed: an answer that comes now changes nothing. */
  private left = false;

  constructor() {
    afterNextRender(() => {
      // The box fills the screen, so its corners are the screen's own.
      this.host.nativeElement.closest<HTMLElement>('.cdk-overlay-pane')?.style.setProperty('--mat-dialog-container-shape', '0');
      void this.load();
    });
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
      this.frame?.close();
      this.frame = null;
      this.held = null;
    });
  }

  /** Reads the document, shows it in its frame, and has the small pictures of its photos put in. */
  private async load(): Promise<void> {
    const words = this.t();
    let res: ApiResponse<AnoToolDocument> | null;
    try {
      res = await this.data.box.read();
    } catch {
      res = { ok: false, status: 0, body: null as unknown as AnoToolDocument };
    }
    if (this.left) return;
    this.reading.set(false);
    if (res === null || !res.ok) {
      if (documentIsGone(res)) this.lost();
      this.trouble.set(documentRefused(res, words, 'read'));
      return;
    }
    const document = res.body;
    if (typeof document?.layout?.html !== 'string') {
      this.trouble.set(words.anotools.documentFailed);
      return;
    }
    const frame = this.data.box.frame(this.place().nativeElement, document);
    this.frame = frame;
    try {
      await frame.open();
    } catch {
      // A document whose layout cannot be built is a document that did not come.
      if (this.left) return;
      frame.close();
      this.frame = null;
      this.trouble.set(words.anotools.documentFailed);
      return;
    }
    if (this.left) return;
    this.shown.set(document);
    const end = typeof document.endsAt === 'string' ? new Date(document.endsAt) : null;
    if (end !== null && !Number.isNaN(end.getTime())) this.ends.set(end.toLocaleDateString(this.lang.tag(), { dateStyle: 'medium' }));
    let all: boolean;
    try {
      all = await this.data.box.pictures(document, frame);
    } catch {
      all = false;
    }
    if (!this.left && !all) this.pictureLost.set(true);
  }

  /** Download. A file that the box holds is handed over at once, inside this tap. Otherwise the Word file is built, held, and handed over. */
  protected async download(): Promise<void> {
    const document = this.shown();
    if (document === null || this.working()) return;
    this.said.set(null);
    if (this.held !== null) {
      this.hand(this.held);
      return;
    }
    const words = this.t();
    this.working.set(true);
    let got: { res: ApiResponse<unknown>; file: File | null } | null;
    try {
      got = await this.data.box.download(document);
    } catch {
      got = { res: { ok: false, status: 0, body: null }, file: null };
    }
    if (this.left) return;
    this.working.set(false);
    if (got === null || got.file === null) {
      const res = got === null ? null : got.res;
      if (documentIsGone(res)) this.lost();
      // An answer that says yes and holds no file is a Word file that could not be made.
      this.said.set({ text: res !== null && res.ok ? words.anotools.wordFailed : documentRefused(res, words, 'download'), failed: true });
      return;
    }
    this.held = got.file;
    this.hand(got.file);
  }

  /** Hands a Word file to the person, and says that it is ready when the phone would not open its sheet for it: the next tap on Download finds the file here. */
  private hand(file: File): void {
    handOver(file, () => {
      if (!this.left && this.held === file) this.said.set({ text: this.t().anotools.wordReady, failed: false });
    });
  }

  /** Delete. The wallet's confirmation box asks first, with the red second button. After the masterpod's yes the box closes, and the page behind it is told that the document was deleted. */
  protected async remove(): Promise<void> {
    if (this.shown() === null || this.working()) return;
    const words = this.t();
    const yes = await askConfirm(this.dialog, { title: words.anotools.deleteDocumentTitle, lines: [], notes: [words.anotools.deleteDocumentText(this.data.box.typeName)], confirmLabel: words.anotools.delete, danger: true });
    if (!yes || this.left) return;
    this.said.set(null);
    this.working.set(true);
    let res: ApiResponse<unknown>;
    try {
      res = await this.data.box.remove();
    } catch {
      res = { ok: false, status: 0, body: null };
    }
    if (this.left) return;
    this.working.set(false);
    if (res.ok) {
      this.data.ended.how = 'deleted';
      this.ref.close();
      return;
    }
    if (documentIsGone(res)) this.lost();
    this.said.set({ text: documentRefused(res, words, 'delete'), failed: true });
  }

  /** Close. */
  protected close(): void {
    this.ref.close();
  }

  /** The masterpod said that the document is no longer there: Download and Delete go, and the page behind the box reads its lists of documents again when the box has closed. */
  private lost(): void {
    this.gone.set(true);
    this.data.ended.how = 'gone';
  }
}

/** Opens the box for one document, and resolves when it has closed, with how it ended. `name` is what the box is called for a reader who does not see it. The box fills the screen. A click outside the box and the Escape key do nothing (disableClose), the focus goes to the box itself, and a step back or forward in the browser's history closes it (Angular Material's closeOnNavigation, on by default). */
export function showDocument(dialog: MatDialog, box: DocumentBox, name: string): Promise<DocumentClosed> {
  const ended: { how: DocumentClosed } = { how: null };
  const ref = dialog.open<DocumentDialogComponent, DocumentData>(DocumentDialogComponent, {
    data: { box, ended },
    disableClose: true,
    autoFocus: 'dialog',
    ariaLabel: name,
    width: '100vw',
    height: '100dvh',
    maxWidth: '100vw',
    maxHeight: '100dvh',
  });
  return firstValueFrom(ref.afterClosed()).then(() => ended.how);
}
