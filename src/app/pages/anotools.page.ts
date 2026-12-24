import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';
import { AvatarComponent } from '../components/avatar.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { askWhoFor } from '../components/who-for-dialog.component';
import { AnoCloudToolsService } from '../services/anocloudtools.service';
import { AnoStoreService, storePicture } from '../services/anostore.service';
import { AnoToolOpeningService } from '../services/anotool-opening.service';
import { AnoToolsService, toolColour, toolIcon, toolIconDark } from '../services/anotools.service';
import { LanguageService } from '../services/language.service';
import { ApiResponse } from '../services/log.service';
import { AnoCloudToolInvite, AnoToolItem } from '../services/masterpod-api.service';
import { ToolMakerService } from '../services/tool-maker.service';

/** How long a sentence that says what was done stays in the line at the bottom of the screen. */
const DONE_LINE_MS = 4000;

/** And how long the sentence that a new anoCloudTool was kept stays there: it says how people are invited to it, which takes longer to read. */
const KEPT_CLOUD_LINE_MS = 10_000;

/** How long "Decline" does nothing after an invitation has come by itself. */
const CAME_MS = 500;

/**
 * The anoTools screen, at /anopod/tools: a person's anoTools, the small
 * apps of their own that live in their anoPod. It is reached by the icon
 * anoTools of the anoPod page (anopod.page), by X in the pill over a
 * tool (anotool.page), by the arrow of the tool maker (tool-maker.page),
 * and after a tool was kept or deleted.
 *
 * Under the title stands one sentence that says what an anoTool is, and
 * under it the pod's tools in the order in which they were made
 * (/list-anotools), as many in a row as fit: each an icon on a square
 * of the tool's colour, with the tool's title under it. A tap opens the
 * tool on the whole screen: it grows out of its icon, and shrinks back
 * into it when it is closed (anotool-opening.service). A tool that Joy
 * made and that the member has not kept yet is not among them: it waits
 * in the tool maker. After the tools stands a round "+", which asks who
 * the new tool is for (who-for-dialog.component) and opens the tool
 * maker for an anoTool or for an anoCloudTool. A pod that has no tool
 * reads that it has none, and has the "+". Beside the "+" stands one
 * more icon, with the name "anoStore" under it, which opens the page
 * "anoStore" (anostore.page): there a member finds tools that approved
 * makers made, and adds one. A read that fails shows one sentence with
 * Retry, no "+" and no anoStore, which is what a business pod sees: the
 * masterpod refuses it the read.
 *
 * A tool that was added from the anoStore stands among the others, and
 * its icon is the tool's own picture, the file icon.png of the folder of
 * that tool of the anoStore, which the wallet's server program hands
 * out. The wallet's icon that the tool names stays on the square under
 * the picture, out of sight: the way into a tool looks for it there and
 * draws it into the middle of the screen (anotool-opening.service), and
 * it shows, on its colour, when the picture does not load.
 *
 * An anoCloudTool is a tool that its owner uses together with the members
 * whom they invite. It stands among the others with a small mark of two
 * heads on its icon, and one of somebody else's with its owner's username
 * under its title. Above the tools stand the invitations to other people's
 * anoCloudTools that this pod has not answered, the oldest first, each
 * with the tool's icon and title, who invited it, and "Accept" and
 * "Decline". Before a yes the wallet's confirmation box says what
 * accepting means: what the owner can read and do, and, for a tool that
 * has them, that a script of the owner's runs on this person's phone and
 * that buttons send texts or photos to an AI company. For a tool that
 * its owner added from the anoStore the box says so, in the place of who
 * made the tool, and an invitation that names such a tool shows the
 * tool's own picture.
 *
 * When the screen opens right after a tool was kept in the tool maker,
 * or right after one was added from the anoStore, the line at the bottom
 * of the screen says so for DONE_LINE_MS. It is the wallet's own. It
 * also says what became of an answer to an invitation.
 *
 * The tools and the invitations are read at every opening, and again by
 * themselves when a notification of an anoCloudTool comes, such as an
 * invitation. Back from a tool the screen stands at once as it was, from
 * the page's memory (anotool-opening.service), and is read anew behind
 * that.
 */
@Component({
  selector: 'app-anotools-page',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule, AvatarComponent],
  template: `
    @if (invites().length > 0) {
      <mat-card appearance="outlined" class="invites">
        <mat-card-header>
          <mat-card-title>{{ t().anocloudtools.invitations }}</mat-card-title>
        </mat-card-header>
        <mat-card-content>
          @for (invite of invites(); track invite.toolId) {
            <div class="invite">
              <div class="which">
                <span class="square small" [class.dark]="iconDark(invite.colour)" [class.own]="picture(invite) !== null" [style.background-color]="picture(invite) !== null ? null : colour(invite.colour)">
                  @if (icon(invite.icon); as name) {
                    <mat-icon>{{ name }}</mat-icon>
                  }
                  @if (picture(invite); as address) {
                    <img [src]="address" alt="" (error)="noPicture(invite)" />
                  }
                </span>
                <span class="which-title">{{ invite.title }}</span>
              </div>
              <div class="from">
                <app-avatar [anopodId]="invite.owner.anopodId" [username]="invite.owner.username" [size]="40" />
                <span class="texts">
                  <span>{{ invite.owner.firstName }} {{ invite.owner.lastName }}</span>
                  <span class="muted">{{ invite.owner.username }}</span>
                </span>
              </div>
              <p>{{ t().anocloudtools.invitedYou(invite.owner.username) }}</p>
              <div class="buttons">
                <button mat-flat-button type="button" (click)="accept(invite)" [disabled]="busy()">{{ t().common.accept }}</button>
                <button mat-button type="button" (click)="decline(invite)" [disabled]="busy()">{{ t().common.decline }}</button>
              </div>
            </div>
          }
        </mat-card-content>
      </mat-card>
    }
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
              <a class="tool" [routerLink]="['/anopod/tools', tool.toolId]" [state]="{ fromTools: true }" [attr.data-tool]="tool.toolId">
                <span class="square" [class.dark]="iconDark(tool.colour)" [class.own]="picture(tool) !== null" [style.background-color]="picture(tool) !== null ? null : colour(tool.colour)">
                  @if (icon(tool.icon); as name) {
                    <mat-icon>{{ name }}</mat-icon>
                  }
                  @if (picture(tool); as address) {
                    <img [src]="address" alt="" (error)="noPicture(tool)" />
                  }
                  @if (tool.cloud) {
                    <span class="mark"><mat-icon>group</mat-icon></span>
                  }
                </span>
                <span class="name">{{ tool.title }}</span>
                @if (tool.cloud && !tool.cloud.mine) {
                  <span class="name muted">{{ tool.cloud.owner }}</span>
                }
              </a>
            }
            <button class="tool plus" type="button" (click)="make()" [attr.aria-label]="t().anotools.make">
              <span class="circle"><mat-icon>add</mat-icon></span>
            </button>
            <a class="tool" routerLink="/anopod/store">
              <span class="circle"><mat-icon>storefront</mat-icon></span>
              <span class="name">{{ t().anostore.title }}</span>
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
    .square { position: relative; flex: none; width: 64px; height: 64px; border-radius: 16px; display: flex; align-items: center; justify-content: center; color: #fff; }
    .square.dark { color: #1c1b1f; }
    .square mat-icon { width: 32px; height: 32px; font-size: 32px; }
    .square.small { width: 40px; height: 40px; border-radius: 10px; }
    .square.small mat-icon { width: 24px; height: 24px; font-size: 24px; }
    .square img { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: inherit; object-fit: cover; }
    .square.own > mat-icon { visibility: hidden; }
    .mark { position: absolute; right: -6px; bottom: -6px; width: 24px; height: 24px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--mat-sys-surface); color: var(--mat-sys-on-surface-variant); border: 1px solid var(--mat-sys-outline-variant); }
    .mark mat-icon { width: 16px; height: 16px; font-size: 16px; }
    .plus { align-self: start; padding: 0; border: 0; background: none; font: inherit; cursor: pointer; }
    .invites { margin-bottom: 16px; }
    .invite + .invite { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--mat-sys-outline-variant); }
    .which, .from { display: flex; align-items: center; gap: 12px; margin-top: 8px; }
    .which-title { min-width: 0; font-weight: 500; overflow-wrap: anywhere; }
    .texts { min-width: 0; display: flex; flex-direction: column; overflow-wrap: anywhere; }
    .invite p { margin: 8px 0; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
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
  private readonly anostore = inject(AnoStoreService);
  private readonly anotools = inject(AnoToolsService);
  private readonly cloudTools = inject(AnoCloudToolsService);
  private readonly dialog = inject(MatDialog);
  private readonly maker = inject(ToolMakerService);
  private readonly opening = inject(AnoToolOpeningService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(LanguageService).words;

  /** The pod's tools; null until they are read. */
  protected readonly tools = signal<AnoToolItem[] | null>(null);
  /** The invitations to other people's anoCloudTools that this pod has not answered. */
  protected readonly invites = signal<AnoCloudToolInvite[]>([]);
  /** The folders of the tools of the anoStore whose picture did not load: on the square of such a tool the wallet's icon shows. */
  private readonly noPictures = signal<ReadonlySet<string>>(new Set());
  /** An answer to an invitation is on its way: the buttons of the invitations are off. */
  protected readonly busy = signal(false);
  /** The read failed: the page says so, and Retry reads again. */
  protected readonly failed = signal(false);
  /** The reads counted, so an answer that comes after a newer read began, or after the page was left, is dropped. */
  private reads = 0;
  /** When an invitation came by itself the last time. */
  private came = -CAME_MS;
  /** What the line at the bottom of the screen says; null while it shows nothing. */
  protected readonly line = signal<string | null>(null);
  /** What takes the sentence out of the line again. */
  private lineTimer: ReturnType<typeof setTimeout> | undefined;
  /** The line's place on the screen: the left edge and the width of this page's own column. */
  protected readonly lineLeft = signal(0);
  protected readonly lineWidth = signal(0);

  protected readonly colour = toolColour;
  protected readonly iconDark = toolIconDark;
  protected readonly icon = toolIcon;

  constructor() {
    // Back from a tool the screen stands at once as it was, and its lists are read anew behind it.
    const before = this.opening.kept();
    if (before !== null) {
      this.tools.set(before.tools);
      this.invites.set(before.invites);
    }
    void this.load(before !== null);
    // An invitation that arrives while the screen is open shows by itself, and a tool that this pod is no longer in goes.
    let told = this.cloudTools.told();
    effect(() => {
      const now = this.cloudTools.told();
      if (now !== told) untracked(() => void this.load(true));
      told = now;
    });
    // A tool was kept in the tool maker right before this screen opened: the line says so, under the page's own column, and goes away by itself.
    let watcher: ResizeObserver | null = null;
    const kept = this.maker.takeKeptTool();
    // And so does one that was added from the anoStore right before.
    const added = this.anostore.takeAdded();
    afterNextRender(() => {
      if (before !== null) this.scroller()?.scrollTo({ top: before.scrolled });
      const place = () => {
        const column = this.host.nativeElement.getBoundingClientRect();
        this.lineLeft.set(column.left);
        this.lineWidth.set(column.width);
      };
      watcher = new ResizeObserver(place);
      watcher.observe(this.host.nativeElement);
      place();
      if (kept === 'anotool') this.say(this.t().toolMaker.keptTool);
      if (kept === 'anocloudtool') this.say(this.t().anocloudtools.kept, KEPT_CLOUD_LINE_MS);
      if (added !== null) this.say(this.t().anostore.added(added));
    });
    inject(DestroyRef).onDestroy(() => {
      const tools = this.tools();
      if (tools !== null) this.opening.keep({ tools, invites: this.invites(), scrolled: this.scroller()?.scrollTop ?? 0 });
      this.reads += 1;
      watcher?.disconnect();
      clearTimeout(this.lineTimer);
    });
  }

  /** The shell's own box, in which the wallet's pages scroll. */
  private scroller(): Element | null {
    return this.host.nativeElement.closest('mat-sidenav-content');
  }

  /** The URL of the picture of a tool that was added from the anoStore, or of an invitation to one: the file icon.png of the folder of that tool of the anoStore. Null for a tool that Joy made, and for a picture that did not load. */
  protected picture(tool: { store: { folder: string } | null }): string | null {
    const folder = tool.store?.folder;
    return typeof folder !== 'string' || this.noPictures().has(folder) ? null : storePicture(folder);
  }

  /** A tool's own picture did not load: the wallet's icon shows on its square from now on. */
  protected noPicture(tool: { store: { folder: string } | null }): void {
    const folder = tool.store?.folder;
    if (typeof folder === 'string') this.noPictures.update((folders) => new Set(folders).add(folder));
  }

  /** Reads the pod's tools and its open invitations: when the page opens, at Retry, and after an answer to an invitation, when what stands on the screen stays until the new lists are there (`quiet`). */
  protected async load(quiet = false): Promise<void> {
    const read = ++this.reads;
    if (!quiet) this.tools.set(null);
    this.failed.set(false);
    const res = await this.anotools.list();
    if (read !== this.reads) return;
    if (res.ok && Array.isArray(res.body?.tools)) {
      const invites = Array.isArray(res.body.invites) ? res.body.invites : [];
      if (quiet && invites.length > this.invites().length) this.came = performance.now();
      this.tools.set(res.body.tools);
      this.invites.set(invites);
    } else if (!quiet || this.tools() === null) this.failed.set(true);
  }

  /** The round "+": asks who the new tool is for, and opens the tool maker for that type. */
  protected async make(): Promise<void> {
    const who = await askWhoFor(this.dialog);
    if (who !== null) void this.router.navigate(who === 'others' ? ['/anopod/tools/new/anocloudtool'] : ['/anopod/tools/new']);
  }

  /** "Accept": the confirmation box says what accepting means, and after the person's yes the masterpod puts them on the list of the people in the tool. The yes covers the script and the buttons that the box spoke of. Of a tool that its owner added from the anoStore the box says that, and that the owner can delete it: nobody made it in the wallet, and nobody can change it. */
  protected async accept(invite: AnoCloudToolInvite): Promise<void> {
    const words = this.t().anocloudtools;
    const owner = invite.owner.username;
    const notes = [invite.store ? words.acceptAdded(owner) : words.acceptOwner(owner), words.acceptStays, ...(invite.script ? [words.acceptScript] : []), ...(invite.ai ? [words.acceptAi] : [])];
    if (!(await askConfirm(this.dialog, { title: words.acceptTitle(invite.title, owner), lines: [], notes, confirmLabel: this.t().common.accept }))) return;
    await this.answer(() => this.cloudTools.answer(invite.toolId, true, { script: invite.script, ai: invite.ai }), words.accepted(invite.title));
  }

  /** "Decline": the invitation goes, and the owner is told. An invitation that has just come by itself has moved the tools down: a tap in that moment was meant for one of them. */
  protected async decline(invite: AnoCloudToolInvite): Promise<void> {
    if (performance.now() - this.came < CAME_MS) return;
    await this.answer(() => this.cloudTools.answer(invite.toolId, false, { script: false, ai: false }), null);
  }

  /** Sends an answer to an invitation, reads the lists again and says in the line what became of it: `done` for an answer that was taken, that the invitation is gone when its owner has taken it back, and for anything else that this did not work. */
  private async answer(send: () => Promise<ApiResponse<unknown>>, done: string | null): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const res = await send();
      const gone = res.status === 404 && (res.body as { error?: unknown } | null)?.error === 'invitation not found';
      if (res.ok || gone) await this.load(true);
      if (res.ok && done !== null) this.say(done);
      else if (!res.ok) this.say(gone ? this.t().anocloudtools.invitationGone : this.t().anotools.failed);
    } finally {
      this.busy.set(false);
    }
  }

  /** Shows a sentence in the line at the bottom of the screen for a while. */
  private say(text: string, forMs = DONE_LINE_MS): void {
    clearTimeout(this.lineTimer);
    this.line.set(text);
    this.lineTimer = setTimeout(() => this.line.set(null), forMs);
  }
}
