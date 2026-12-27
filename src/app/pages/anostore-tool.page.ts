import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';
import { askWhoFor } from '../components/who-for-dialog.component';
import { AnoStoreService } from '../services/anostore.service';
import { LanguageService } from '../services/language.service';
import { AnoStoreToolAbout } from '../services/masterpod-api.service';

/**
 * The page of one tool of the anoStore, at /anopod/store/<the tool's
 * id>. It is reached by a tap on a tool of the page "anoStore"
 * (anostore.page).
 *
 * It shows the tool's picture, its title, and what its maker wrote about
 * it (/get-anostore-tool): the text of the tool's about.md after its
 * first three lines, which hold the title, the one sentence and whether
 * the tool is cloud enabled, each in a fixed form. The text stands on
 * the page as plain text, line for line as the maker wrote it, and never
 * as HTML: whatever it holds is letters here.
 *
 * Under it stands "Add". A tool that is not cloud enabled is added for
 * the member alone, and nothing is asked. For a cloud-enabled tool the
 * wallet asks who the tool is for, with the box of the round "+" of the
 * anoTools screen (who-for-dialog.component): "Only me" adds it as an
 * anoTool, and "Me and people I invite" as an anoCloudTool, for which
 * this wallet first makes the tool's secret and its key pair
 * (anostore.service). The answer stays for good. A member who wants the
 * other one adds the tool again, and each added tool has a data store of
 * its own. After the masterpod's yes the anoTools screen opens, and its
 * line says that the tool is among the pod's tools. An add that did not
 * go through says why under the button: the pod holds its tools in all,
 * this tab has no chat keys for the keys of an anoCloudTool, or this did
 * not work.
 *
 * A tool that did not come has one sentence with Retry in its place.
 * The tool is read again at every opening, and the page holds nothing.
 */
@Component({
  selector: 'app-anostore-tool-page',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule],
  template: `
    <mat-card appearance="outlined">
      <div class="top">
        <a mat-icon-button routerLink="/anopod/store" [attr.aria-label]="t().anostore.back"><mat-icon>arrow_back</mat-icon></a>
        <h1>{{ t().anostore.title }}</h1>
      </div>
      <mat-card-content>
        @if (tool(); as now) {
          <div class="head">
            @if (picture(now.folder); as address) {
              <img [src]="address" alt="" />
            }
            <h2>{{ now.title }}</h2>
          </div>
          <p class="about">{{ about() }}</p>
          <button mat-flat-button type="button" (click)="add(now)" [disabled]="busy()">{{ t().anostore.add }}</button>
          @if (busy()) {
            <mat-progress-bar mode="indeterminate" />
          }
          @if (said(); as text) {
            <p class="error" role="status">{{ text }}</p>
          }
        } @else if (failed()) {
          <p class="error">{{ t().anostore.toolFailed }}</p>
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
    .head { display: flex; align-items: center; gap: 16px; margin: 4px 0 16px; }
    .head img { flex: none; width: 96px; height: 96px; border-radius: 24px; object-fit: cover; background: var(--mat-sys-surface-container-high); }
    h2 { min-width: 0; margin: 0; font-size: 1.25rem; font-weight: 500; line-height: 1.3; overflow-wrap: anywhere; }
    p { line-height: 1.4; overflow-wrap: anywhere; }
    .about { margin: 0 0 16px; line-height: 1.5; white-space: pre-wrap; }
    mat-progress-bar { margin-top: 12px; }
    .error { color: var(--mat-sys-error); }
  `,
})
export class AnoStoreToolPage {
  /** The tool of the anoStore, from the page's URL: its id. */
  readonly storeToolId = input.required<string>();

  private readonly anostore = inject(AnoStoreService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  protected readonly t = inject(LanguageService).words;

  /** The tool that the page shows; null until it is read. */
  protected readonly tool = signal<AnoStoreToolAbout | null>(null);
  /** The read failed, or the page's URL names no tool of the anoStore: the page says so, and Retry reads again. */
  protected readonly failed = signal(false);
  /** The add is on its way: the button is off. */
  protected readonly busy = signal(false);
  /** Why an add did not go through; null while there is nothing to say. */
  protected readonly said = signal<string | null>(null);
  /** What the tool's maker wrote about it: the text of its about.md after the first three lines, with the empty lines before and after it taken off. */
  protected readonly about = computed(() => {
    const text = this.tool()?.about;
    return typeof text === 'string' ? text.split(/\r?\n/).slice(3).join('\n').trim() : '';
  });
  /** The reads counted, so that a tool that comes after another one was asked for is dropped. */
  private reads = 0;
  /** The page was left: an answer that comes now changes nothing. */
  private left = false;

  /** The URL of the tool's picture, or null while the wallet's settings are not read. */
  protected picture(folder: string): string | null {
    return this.anostore.picture(folder);
  }

  constructor() {
    // The tool is read when the page opens, and again when the page's URL names another one.
    effect(() => {
      this.storeToolId();
      untracked(() => void this.load());
    });
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
    });
  }

  /** Reads the tool that the page's URL names: when the page opens, and at Retry. */
  protected async load(): Promise<void> {
    const read = ++this.reads;
    this.tool.set(null);
    this.failed.set(false);
    this.said.set(null);
    const res = await this.anostore.tool(this.storeToolId());
    if (read !== this.reads || this.left) return;
    if (res.ok && typeof res.body?.storeToolId === 'string' && typeof res.body.folder === 'string' && typeof res.body.title === 'string') this.tool.set(res.body);
    else this.failed.set(true);
  }

  /** "Add": for a cloud-enabled tool the box asks first who the tool is for, and a box that was closed with no answer adds nothing. Then the tool is added, and after the masterpod's yes the anoTools screen opens. */
  protected async add(tool: AnoStoreToolAbout): Promise<void> {
    if (this.busy()) return;
    let shared = false;
    if (tool.cloudEnabled === true) {
      const who = await askWhoFor(this.dialog);
      if (who === null || this.left || this.busy()) return;
      shared = who === 'others';
    }
    const words = this.t();
    this.busy.set(true);
    this.said.set(null);
    try {
      const res = await this.anostore.add(tool, shared);
      if (this.left) return;
      if (res.ok) {
        void this.router.navigate(['/anopod/tools']);
        return;
      }
      const refused = res.body as { error?: unknown; perPod?: unknown } | null;
      this.said.set(res.status === 409 && refused?.error === 'too many tools' && typeof refused.perPod === 'number' ? words.toolMaker.full(refused.perPod) : words.anotools.failed);
    } catch {
      // The keys of a new anoCloudTool could not be made, because this tab holds no chat keys: nothing was sent.
      if (!this.left) this.said.set(words.common.noChatKeysUnlock);
    } finally {
      this.busy.set(false);
    }
  }
}
