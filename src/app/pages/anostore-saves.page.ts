import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';
import { typeName } from '../anotool-frame';
import { askConfirm } from '../components/confirm-dialog.component';
import { AddedTool, AnoStoreService } from '../services/anostore.service';
import { AnoToolsService } from '../services/anotools.service';
import { LanguageService } from '../services/language.service';
import { AnoStoreSave } from '../services/masterpod-api.service';

/** A tool that was added from the anoStore, with its earlier saves, as the page shows them: the tool as far as the keys of its blobs need it, its title, whether it is an anoCloudTool, the saves, the newest first, how many saves the masterpod keeps of a tool, and after how many minutes without a use it makes one. */
interface SavesFound {
  tool: AddedTool;
  title: string;
  cloud: boolean;
  saves: AnoStoreSave[];
  kept: number;
  minutes: number;
}

/**
 * The page "Earlier saves" of a tool that was added from the anoStore,
 * at /anopod/tools/<the tool's id>/saves. It is reached by "Earlier
 * saves" in the menu of the tool's own page (anotool.page), which the
 * tool's owner has.
 *
 * What an added tool has saved is its data store. When the tool has not
 * been used for an hour, the masterpod encrypts the whole data store as
 * one blob, and it keeps the last ten of a tool (anostore.service). The
 * wallet's word for such a blob is a save. The page says in two sentences
 * how many saves are kept and when one is made, with the two numbers as
 * the masterpod answered them, which are settings there; and it lists
 * the tool's saves (/list-anostore-saves), the
 * newest first, each as the day and the time at which it was made,
 * written as the wallet writes a moment (LanguageService.dateTime). A
 * tool that was never left alone for an hour has none, and the page
 * says so.
 *
 * A tap on a save has the wallet's confirmation box ask whether it is to
 * be restored. After the yes this wallet works the key of that blob out
 * from its head, with the pod's chat keys, or for an anoCloudTool with
 * the tool's own key pair, and hands it to the masterpod
 * (/restore-anostore-save). The masterpod first keeps the tool's data as
 * it is at this moment as one more save, and then puts the chosen one in
 * its place, so a restore loses nothing. Then the tool opens, as it was
 * at that time. In an anoCloudTool only the owner restores, and the
 * restore replaces the data for everybody in it: where somebody has the
 * tool on the screen, their wallet opens it anew.
 *
 * The page reads the tool too (/get-anotool): for its title, its type
 * and, for an anoCloudTool, this pod's copy of the tool's secret. A read
 * that fails shows one sentence with Retry. So does the URL of a tool
 * that Joy made, which has no saves, and of somebody else's
 * anoCloudTool, whose saves the masterpod hands to its owner alone.
 * Both are read again at every opening, and the page holds nothing.
 */
@Component({
  selector: 'app-anostore-saves-page',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule],
  template: `
    <mat-card appearance="outlined">
      <div class="top">
        <a mat-icon-button [routerLink]="['/anopod/tools', toolId()]" [attr.aria-label]="t().anostore.backToTool(name())"><mat-icon>arrow_back</mat-icon></a>
        <h1>{{ t().anostore.saves }}</h1>
      </div>
      <mat-card-content>
        @if (found(); as now) {
          <p class="title">{{ now.title }}</p>
          <p>{{ t().anostore.savesWhat(name(), now.kept, now.minutes) }}</p>
          @if (now.saves.length === 0) {
            <p class="muted">{{ t().anostore.savesNone(name()) }}</p>
          }
          @for (save of now.saves; track save.blobId) {
            <button type="button" class="save" (click)="restore(save)" [disabled]="busy()">
              <mat-icon>history</mat-icon>
              <span>{{ moment(save.madeAt) }}</span>
            </button>
          }
          @if (busy()) {
            <mat-progress-bar mode="indeterminate" />
          }
          @if (said(); as text) {
            <p class="error" role="status">{{ text }}</p>
          }
        } @else if (failed()) {
          <p class="error">{{ t().anostore.savesFailed }}</p>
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
    .title { margin: 0; font-weight: 500; }
    .save { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px; padding: 8px 0; border: 0; border-top: 1px solid var(--mat-sys-outline-variant); background: none; color: var(--mat-sys-on-surface); font: inherit; text-align: start; cursor: pointer; -webkit-tap-highlight-color: transparent; }
    .save:disabled { color: var(--mat-sys-on-surface-variant); cursor: default; }
    .save mat-icon { flex: none; color: var(--mat-sys-on-surface-variant); }
    mat-progress-bar { margin-top: 12px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class AnoStoreSavesPage {
  /** The tool, from the page's URL: its id. */
  readonly toolId = input.required<string>();

  private readonly anostore = inject(AnoStoreService);
  private readonly anotools = inject(AnoToolsService);
  private readonly dialog = inject(MatDialog);
  private readonly lang = inject(LanguageService);
  private readonly router = inject(Router);
  protected readonly t = this.lang.words;

  /** The tool and its earlier saves, as the masterpod answered last; null until both are read. */
  protected readonly found = signal<SavesFound | null>(null);
  /** A read failed: the page says so, and Retry reads again. */
  protected readonly failed = signal(false);
  /** A restore is on its way: the saves take no tap. */
  protected readonly busy = signal(false);
  /** Why a restore did not go through; null while there is nothing to say. */
  protected readonly said = signal<string | null>(null);
  /** The name of the tool's type, for the sentences. */
  protected readonly name = computed(() => typeName(this.found()?.cloud === true));
  /** The reads counted, so that an answer that comes after a newer read began is dropped. */
  private reads = 0;
  /** The page was left: an answer that comes now changes nothing. */
  private left = false;

  constructor() {
    // The tool and its saves are read when the page opens, and again when the page's URL names another tool.
    effect(() => {
      this.toolId();
      untracked(() => void this.load());
    });
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
    });
  }

  /** Reads the tool and its earlier saves: when the page opens, and at Retry. */
  protected async load(): Promise<void> {
    const read = ++this.reads;
    this.found.set(null);
    this.failed.set(false);
    this.said.set(null);
    const [tool, saves] = await Promise.all([this.anotools.get(this.toolId()), this.anostore.saves(this.toolId())]);
    if (read !== this.reads || this.left) return;
    const added = tool.ok && 'store' in tool.body ? tool.body : null;
    if (added === null || typeof added.toolId !== 'string' || typeof added.store?.title !== 'string' || !saves.ok || !Array.isArray(saves.body?.saves) || !Number.isSafeInteger(saves.body.kept) || !Number.isSafeInteger(saves.body.minutesOpen)) {
      this.failed.set(true);
      return;
    }
    const cloud = added.cloud ?? null;
    this.found.set({
      // The id as the masterpod wrote it, and not the text of the page's URL.
      tool: { toolId: added.toolId, secret: cloud?.secret ?? null },
      title: added.store.title,
      cloud: cloud !== null,
      saves: saves.body.saves.filter((save) => typeof save?.blobId === 'string' && typeof save.madeAt === 'string' && typeof save.head === 'string'),
      kept: saves.body.kept,
      minutes: saves.body.minutesOpen,
    });
  }

  /** The moment at which a save was made, as the wallet writes a day and a time. */
  protected moment(madeAt: string): string {
    return this.lang.dateTime(madeAt);
  }

  /** A tap on a save: the confirmation box asks, and after the member's yes the key of that save's blob is worked out and handed to the masterpod, which puts the save in the place of the tool's data. Then the tool opens. A restore that did not go through says why under the saves: this tab has no chat keys, or this did not work. */
  protected async restore(save: AnoStoreSave): Promise<void> {
    const found = this.found();
    if (found === null || this.busy()) return;
    const words = this.t();
    if (!(await askConfirm(this.dialog, { title: words.anostore.restoreTitle(this.moment(save.madeAt)), lines: [], notes: [words.anostore.restoreText(found.title)], confirmLabel: words.anostore.restore }))) return;
    if (this.left || this.busy()) return;
    this.busy.set(true);
    this.said.set(null);
    try {
      const res = await this.anostore.restore(found.tool, save);
      if (this.left) return;
      if (res !== null && res.ok) {
        void this.router.navigate(['/anopod/tools', found.tool.toolId], { replaceUrl: true });
        return;
      }
      this.said.set(res === null ? words.common.noChatKeysUnlock : words.anotools.failed);
    } finally {
      this.busy.set(false);
    }
  }
}
