import { Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CloudNews, ToolFrame, ToolLine, ToolOwner, scriptRunAgain, scriptStopped, stoppedScriptsLook, typeName } from '../anotool-frame';
import { AnoCloudToolBarComponent } from '../components/anocloudtool-bar.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { showDocument } from '../components/document-dialog.component';
import { showPhoto } from '../components/photo-dialog.component';
import { AnoCloudToolsService } from '../services/anocloudtools.service';
import { AnoToolsService, OpenedTool, maxPhotoOf, toolColour, toolIcon, toolIconDark } from '../services/anotools.service';
import { KeepersService } from '../services/keepers.service';
import { LanguageService } from '../services/language.service';
import { AnoCloudToolAgreed, AnoCloudToolAsks, AnoCloudToolOpened, AnoTool } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { ToolMakerService } from '../services/tool-maker.service';

/** How long a sentence that says what a press did stays in the line at the bottom of the screen. A sentence that says what went wrong stays until the next press, and so does one with a note under it, which takes longer to read. */
const DONE_LINE_MS = 4000;

/**
 * The page of one anoTool, at /anopod/tools/<the tool's id>. It is
 * reached by a tap on a tool of the anoTools screen (anotools.page), by
 * a tap on the notification that the tool's oldest entries will be
 * deleted (notifications.page), from the tool maker (tool-maker.page)
 * after a change of the tool was kept or thrown away and by its arrow,
 * and by its address.
 *
 * At the top stands a row of the wallet's own: an arrow that leads back
 * to the anoTools screen, the tool's icon on its square, its title, and
 * at its end a button with three dots, which opens a menu. The menu has
 * two entries, and a third while the tool is on this device's list of
 * stopped scripts. "Change this anoTool" opens the tool maker on this tool,
 * where the member tells Joy what to change. "Delete this anoTool": the
 * wallet's confirmation box asks, with the red second button, the tool
 * is deleted with everything that it saved (/delete-anotool), and the
 * anoTools screen opens. A tool that was read and whose page the wallet
 * cannot build has that row too, with the sentence that the tool could
 * not be loaded under it: so the member can delete such a tool, or have
 * Joy change it.
 *
 * Under that row is the tool's own page, in a frame. The tool's words,
 * its language and its look are the tool's, and so is its script, when
 * Joy wrote one for it. The page reads the tool (/get-anotool), with
 * the names of its layouts and its typed words, and hands it to
 * anotool-frame.ts, which makes the frame and does what a tool's page
 * needs the wallet for; inside the frame the wallet's kit
 * (src/anotool-kit.js) makes the tool's buttons work, fills its lists,
 * shows its pictures and starts its script. That file's head says what
 * the frame is, how a tool's page gets into it, and that nothing of the
 * wallet can be reached from inside it. This page makes neither the
 * frame nor anything in it through its template.
 *
 * An anoCloudTool is a tool that its owner uses together with the members
 * whom they invite. Under its row at the top stands the wallet's own bar
 * (anocloudtool-bar.component), which stays on the screen while the tool
 * scrolls: whose tool it is, how many people are in it, that others can
 * read what is saved there, and what is new. The menu has "People", which
 * opens the page of the people in the tool
 * (anocloudtool-people.page). "Change this anoCloudTool" and "Delete this
 * anoCloudTool" are its owner's; anybody else has "Leave this
 * anoCloudTool" in their place. While the tool is on the screen, the
 * wallet's request of every few seconds names it (app.ts). When its answer
 * says that this person is no longer in the tool, or that the tool was
 * deleted, the tool is closed and one sentence says so. When the owner's
 * change gave the tool its first script, or its first button that asks an
 * AI model, the masterpod hands the tool to anybody else only after their
 * yes: in the tool's place stands what is new, over two buttons, "Open"
 * and "Leave this anoCloudTool", so that whoever does not want it is not
 * kept in the tool.
 *
 * A script that never stops freezes the wallet on a phone. When the
 * wallet ended while a tool with a script was open and in front, that
 * tool is on this device's list of stopped scripts (anotool-frame.ts),
 * and its page opens with no frame: one sentence says that the tool's
 * script stopped the wallet the last time, over three buttons. "Open
 * without its script" shows the tool in its frame with the script left
 * out, under a line that says so; the other two are the menu's "Change
 * this anoTool" and "Delete this anoTool", or "Leave this anoCloudTool"
 * for somebody who does not own it. While the tool is on the list, the
 * menu has the entry "Run its script again", which takes it off the
 * list and opens it with its script. A tool whose script Joy has
 * changed since is off the list by itself.
 *
 * Six more things on the screen are the wallet's own, in the wallet's
 * language. The line at the bottom of the screen shows a thin moving bar
 * while a press is under way, and then one sentence: what was done,
 * which goes away after DONE_LINE_MS, or what went wrong, which stays
 * until the next press. When the page opens right after a change of
 * the tool was kept in the tool maker, the line says so. Under the
 * sentence that a layout was made
 * stands, as text, what the AI model wrote about a thing that it left
 * out, and that line stays until the next press too. While an AI model
 * that a button asked searches
 * the web, the line says so under the bar. It stands at the bottom of
 * the screen wherever the page is scrolled to, as wide as the page's
 * own column, and the page is that much longer at its end while the
 * line shows, so that a button at the end of a tool's page can be
 * scrolled out from under it.
 * The box that asks before a delete of entries is the wallet's
 * confirmation box, with the red second button. The box that asks
 * before a photo is made a keeper is the confirmation box too; for a
 * tool that keeps small pictures it says that the keeper will be a
 * picture of 720 pixels. The box for one photo (photo-dialog.component)
 * opens at a tap on a small picture of a list and shows that photo at
 * 720 pixels. The box for one document (document-dialog.component)
 * opens at a tap on a document's row of a list of documents and after a
 * button made a document: it fills the screen, shows the document as
 * its layout says, and has Download, which hands the document's Word
 * file over, Delete and Close. And "Show more" under a list, which
 * the wallet's kit puts into the tool's page inside the frame.
 *
 * A tool that did not come has one sentence with Retry in its place. An
 * address that names no tool of this pod says that the tool is not in
 * the pod. The tool is read again at every opening, and leaving the
 * page takes the frame away, with the pictures that were opened for it.
 * One thing of a tool is kept on the device, in the browser's storage:
 * the list of stopped scripts, which names a tool by its id with a
 * short hash of its script and holds nothing that the tool saved.
 */
@Component({
  selector: 'app-anotool-page',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatMenuModule, MatProgressBarModule, AnoCloudToolBarComponent],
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
          <button mat-icon-button type="button" class="more" [matMenuTriggerFor]="menu" [attr.aria-label]="t().anotools.more"><mat-icon>more_vert</mat-icon></button>
          <mat-menu #menu="matMenu">
            @if (cloud() !== null) {
              <button mat-menu-item type="button" (click)="openPeople()">{{ t().anocloudtools.people }}</button>
            }
            @if (mine()) {
              <button mat-menu-item type="button" (click)="changeTool()">{{ t().anotools.changeTool(name()) }}</button>
            }
            @if (held()) {
              <button mat-menu-item type="button" (click)="runAgain()">{{ t().anotools.runScriptAgain }}</button>
            }
            @if (mine()) {
              <button mat-menu-item type="button" (click)="deleteTool(shown.title)">{{ t().anotools.deleteTool(name()) }}</button>
            } @else {
              <button mat-menu-item type="button" (click)="leaveTool(shown.title)">{{ t().anocloudtools.leave }}</button>
            }
          </mat-menu>
        } @else if (asked(); as asked) {
          <h1 class="name">{{ asked.title }}</h1>
        }
      </div>
      @if (cloud(); as shared) {
        <app-anocloudtool-bar [owner]="shared.owner" [people]="people()" [news]="news()" (show)="showNews()" (openAgain)="openAgain()" />
      }
      @if (trouble() === 'gone') {
        <p class="error">{{ t().anotools.notYours }}</p>
      } @else if (trouble() === 'out') {
        <p class="error">{{ t().anocloudtools.out }}</p>
      } @else if (trouble() === 'failed') {
        <p class="error">{{ t().anotools.toolFailed(name()) }}</p>
        <button mat-button type="button" class="retry" (click)="load()">{{ t().common.retry }}</button>
      } @else if (asked(); as asked) {
        <p class="stopped">{{ t().anocloudtools.toolChanged(asked.owner) }}</p>
        @if (asked.asks.script) {
          <p class="stopped">{{ t().anocloudtools.acceptScript }}</p>
        }
        @if (asked.asks.ai) {
          <p class="stopped">{{ t().anocloudtools.acceptAi }}</p>
        }
        <div class="choices">
          <button mat-flat-button type="button" (click)="load(asked.asks)">{{ t().anocloudtools.open }}</button>
          <button mat-stroked-button type="button" (click)="leaveTool(asked.title)">{{ t().anocloudtools.leave }}</button>
        </div>
      } @else if (tool() === null) {
        <mat-progress-bar mode="indeterminate" />
      } @else if (held() && !plain()) {
        <p class="stopped">{{ mine() ? t().anotools.scriptStopped(name()) : t().anocloudtools.scriptStopped }}</p>
        <div class="choices">
          <button mat-flat-button type="button" (click)="openWithout()">{{ t().anotools.openWithoutScript }}</button>
          @if (mine()) {
            <button mat-stroked-button type="button" (click)="changeTool()">{{ t().anotools.changeTool(name()) }}</button>
            <button mat-stroked-button type="button" (click)="deleteTool(tool()?.title ?? '')">{{ t().anotools.deleteTool(name()) }}</button>
          } @else {
            <button mat-stroked-button type="button" (click)="leaveTool(tool()?.title ?? '')">{{ t().anocloudtools.leave }}</button>
          }
        </div>
      } @else if (plain()) {
        <p class="without">{{ t().anotools.withoutScript(name()) }}</p>
      }
      <div #place class="place"></div>
    </mat-card>
    <div class="room" [style.height.px]="lineHeight()"></div>
    <div #strip class="line" role="status" [style.left.px]="lineLeft()" [style.width.px]="lineWidth()">
      @if (line(); as now) {
        @if (now.kind === 'working') {
          <mat-progress-bar mode="indeterminate" [attr.aria-label]="t().anotools.working" />
          @if (now.text; as under) {
            <p>{{ under }}</p>
          }
        } @else {
          <p>{{ now.text }}</p>
          @if (now.kind === 'done' && now.note; as note) {
            <p class="note">{{ note }}</p>
          }
        }
      }
    </div>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    mat-card { overflow: clip; }
    .top { display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 4px 12px 4px 4px; }
    .square { flex: none; width: 32px; height: 32px; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: #fff; }
    .square.dark { color: #1c1b1f; }
    .square mat-icon { width: 20px; height: 20px; font-size: 20px; }
    .name { margin: 0; min-width: 0; font-size: 1.125rem; font-weight: 500; line-height: 1.3; overflow-wrap: anywhere; }
    .more { flex: none; margin-left: auto; margin-right: -8px; }
    .error { margin: 8px 16px; color: var(--mat-sys-error); }
    .retry { align-self: flex-start; margin: 0 8px 8px; }
    .stopped { margin: 12px 16px 0; line-height: 1.4; }
    .choices { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 16px 16px; }
    .without { margin: 0; padding: 8px 16px; font-size: 14px; line-height: 1.4; color: var(--mat-sys-on-surface-variant); }
    .place { border-top: 1px solid var(--mat-sys-outline-variant); }
    .line { position: fixed; bottom: 0; z-index: 5; box-sizing: border-box; border-radius: 4px 4px 0 0; overflow: hidden; background: var(--mat-sys-inverse-surface); color: var(--mat-sys-inverse-on-surface); }
    .line p { margin: 0; padding: 12px 16px; font-size: 14px; line-height: 1.4; }
    .line p.note { padding-top: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  `,
})
export class AnoToolPage {
  /** The tool, from the address: its id. */
  readonly toolId = input.required<string>();

  private readonly anotools = inject(AnoToolsService);
  private readonly cloudTools = inject(AnoCloudToolsService);
  private readonly dialog = inject(MatDialog);
  private readonly keepers = inject(KeepersService);
  private readonly lang = inject(LanguageService);
  private readonly maker = inject(ToolMakerService);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = this.lang.words;

  /** Where the frame goes: an empty element of this page's own. The frame itself is made by anotool-frame.ts, with the browser's own calls. */
  private readonly place = viewChild.required<ElementRef<HTMLElement>>('place');
  /** The line at the bottom of the screen. */
  private readonly strip = viewChild.required<ElementRef<HTMLElement>>('strip');

  /** The tool that the page shows; null until it is read. */
  protected readonly tool = signal<AnoTool | null>(null);
  /** For an anoCloudTool what came with it: whose it is, who is in it, and the number with which this page opened it. Null for an ordinary anoTool, and while no tool is shown. */
  protected readonly cloud = signal<AnoCloudToolOpened | null>(null);
  /** How many people are in the anoCloudTool now. */
  protected readonly people = signal(1);
  /** What is new in the anoCloudTool, for its bar; null while the page shows everything. */
  protected readonly news = signal<CloudNews | null>(null);
  /** The tool is this person's own: always so for an ordinary anoTool. */
  protected readonly mine = computed(() => this.cloud()?.mine ?? true);
  /** The name of the tool's type, for the sentences. */
  protected readonly name = computed(() => typeName(this.cloud() !== null));
  /** What this person still has to agree to before the masterpod hands them somebody else's anoCloudTool: since they accepted, the owner's change has given it its first script, or its first button that asks an AI model. Null for any other tool. */
  protected readonly asked = signal<AnoCloudToolAsks | null>(null);
  /** Why no tool is shown: the address names no tool of this pod, the read failed, or this person is no longer in the anoCloudTool that stood here. */
  protected readonly trouble = signal<'gone' | 'failed' | 'out' | null>(null);
  /** The tool is on this device's list of stopped scripts with the script that it has: its script is held back, and the menu offers to run it again. */
  protected readonly held = signal(false);
  /** The member chose to open such a tool without its script: it stands in its frame with the script left out, under the line that says so. */
  protected readonly plain = signal(false);
  /** What the line at the bottom of the screen shows; null while it shows nothing. */
  protected readonly line = signal<ToolLine | null>(null);
  /** The line's place on the screen: the left edge and the width of this page's own column. */
  protected readonly lineLeft = signal(0);
  protected readonly lineWidth = signal(0);
  /** How high the line is now: the page is that much longer at its end. */
  protected readonly lineHeight = signal(0);

  /** The frame with the tool's page; null while there is none. */
  private frame: ToolFrame | null = null;
  /** The id of the tool that the page shows, or asks about, as the masterpod wrote it; null while it shows none. */
  private shownId: string | null = null;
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
      untracked(() => {
        this.plain.set(false);
        void this.load();
      });
    });
    // What the wallet's request of every few seconds says of the anoCloudTool on the screen.
    effect(() => {
      const heard = this.cloudTools.news();
      untracked(() => {
        const cloud = this.cloud();
        if (heard === null || cloud === null || heard.toolId !== this.shownId) return;
        if (heard.news === null) {
          this.out();
          return;
        }
        this.people.set(heard.news.people);
        this.frame?.told(heard.news, cloud.toolChanges);
      });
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
      this.cloudTools.onScreen.set(null);
      this.frame?.close();
      this.frame = null;
      watcher?.disconnect();
      clearTimeout(this.lineTimer);
    });
  }

  /** Reads the tool that the address names and shows its page: when the page opens, at Retry, and at "Open it again". `agreed` is the person's yes to what an anoCloudTool of somebody else's has (asked): the masterpod keeps it and hands the tool out. */
  protected async load(agreed?: AnoCloudToolAgreed): Promise<void> {
    const load = ++this.loads;
    this.cloudTools.onScreen.set(null);
    this.frame?.close();
    this.frame = null;
    this.shownId = null;
    this.tool.set(null);
    this.cloud.set(null);
    this.news.set(null);
    this.asked.set(null);
    this.trouble.set(null);
    this.held.set(false);
    this.show(null);
    // Before any tool is handed into a frame: a mark that stands in the browser's storage is of a tool whose script stopped the wallet, and goes onto this device's list.
    stoppedScriptsLook();
    // A change of this tool was kept in the tool maker right before this page opened: the line says so once the tool stands.
    const changed = this.maker.takeKeptChange(this.toolId());
    const res = await this.anotools.get(this.toolId(), agreed);
    if (load !== this.loads) return;
    const body = res.ok ? res.body : null;
    if (body !== null && 'asks' in body) {
      this.shownId = body.toolId;
      this.asked.set(body);
      return;
    }
    if (body === null || typeof body.toolId !== 'string' || !body.tool) {
      const reason = (res.body as { error?: unknown } | null)?.error;
      this.trouble.set((res.status === 404 && reason === 'tool not found') || (res.status === 400 && reason === 'invalid toolId') ? 'gone' : 'failed');
      return;
    }
    // The id as the masterpod wrote it, and not the address's own text: the tool's key is worked out from it.
    const { toolId, tool } = body;
    const cloud = body.cloud ?? null;
    const opened: OpenedTool = { toolId, cloud };
    // The masterpod's two limits for a photo's file came with the tool: a tool that keeps the full photo holds a picked file against the first before it sends it, and the sentence of a photo that is too large says both.
    const maxPhoto = maxPhotoOf(body);
    const layouts = Array.isArray(body.layouts) ? body.layouts.filter((name) => typeof name === 'string') : [];
    const typed = Array.isArray(body.typed) ? body.typed : [];
    this.tool.set(tool);
    this.shownId = toolId;
    if (cloud !== null) {
      this.cloud.set(cloud);
      this.people.set(cloud.people.length);
      this.cloudTools.onScreen.set(toolId);
    }
    // A tool that is on the list with the script that it has is not handed into a frame with it: the sentence and its three buttons stand in the frame's place, until the member opens the tool without its script.
    const held = scriptStopped(toolId, tool.script);
    this.held.set(held);
    if (!held) this.plain.set(false);
    else if (!this.plain()) return;
    const owner: ToolOwner = {
      press: (button, taken, picture) => this.anotools.press(opened, button, taken, picture),
      ask: (button, taken, onLine, picture) => this.anotools.ask(opened, button, taken, onLine, picture),
      picture: (file) => this.anotools.questionPicture(file),
      confirmDelete: (count) => {
        const words = this.t().anotools;
        return askConfirm(this.dialog, { title: words.deleteTitle(count), lines: [], notes: [words.deleteText(count)], confirmLabel: words.delete, danger: true });
      },
      photo: (file) => this.anotools.photoOf(file, tool.full_photo === true, maxPhoto.bytes),
      maxPhoto: () => maxPhoto,
      pictures: (entryIds, size, documentId) => this.anotools.pictures(opened, entryIds, size, documentId),
      photoKeys: (entryId) => this.anotools.photoKeys(opened, entryId),
      confirmKeeper: () => {
        const words = this.t().anotools;
        // A tool that keeps small pictures has no full photo to make a keeper of: the box says what the keeper will be.
        return askConfirm(this.dialog, { title: words.keeperTitle, lines: [], notes: tool.full_photo === true ? [words.keeperText] : [words.keeperText, words.keeperSmall(this.name())], confirmLabel: words.keeperConfirm });
      },
      keeperMade: () => this.keepers.savedElsewhere(),
      showPhoto: (picture) => {
        showPhoto(this.dialog, picture, this.t().anotools.photo);
        // The box that was just opened is the newest of the wallet's open boxes: anotool-frame.ts opens no second box for this tool until it has closed.
        const box = this.dialog.openDialogs.at(-1);
        return box === undefined ? Promise.resolve() : firstValueFrom(box.afterClosed()).then(() => undefined);
      },
      savePicture: (button, picture) => this.anotools.savePicture(opened, button, picture),
      ownPicture: (file) => this.anotools.ownPictureOf(file),
      ownPictures: () => this.anotools.ownPictures(opened),
      layoutNames: async () => {
        const again = await this.anotools.get(toolId);
        return again.ok && 'tool' in again.body && Array.isArray(again.body.layouts) ? again.body.layouts.filter((name) => typeof name === 'string') : null;
      },
      document: (documentId) => this.anotools.document(opened, documentId),
      download: (documentId, entryIds, pictures) => this.anotools.downloadDocument(opened, documentId, entryIds, pictures),
      deleteDocument: (documentId) => this.anotools.deleteDocument(toolId, documentId),
      showDocument: (box) => showDocument(this.dialog, box, this.t().anotools.document),
      typed: () => this.anotools.typedOpen(toolId, typed),
      saveTyped: (kind, name, text) => this.anotools.typedSave(toolId, kind, name, text),
      line: (line) => this.show(line),
      news: (news) => {
        if (load === this.loads) this.news.set(news);
      },
      words: () => this.t(),
      tag: () => this.lang.tag(),
    };
    const facts = cloud === null ? null : { mine: cloud.mine, me: this.session.username(), owner: cloud.owner, people: cloud.people };
    const frame = new ToolFrame(this.place().nativeElement, toolId, tool, owner, layouts, !held, facts);
    this.frame = frame;
    try {
      await frame.open();
    } catch {
      // A tool whose page cannot be built, and one whose frame did not load, is a tool that did not come. Its row at the top stays, with the menu, so that the member can delete the tool or have Joy change it.
      if (load !== this.loads) return;
      frame.close();
      this.frame = null;
      this.show(null);
      this.trouble.set('failed');
      return;
    }
    // The line of a kept change, unless the first fill of the tool's lists left a sentence of its own.
    if (changed && load === this.loads && this.line() === null) this.show({ kind: 'done', text: this.t().toolMaker.keptChange(this.name()) });
  }

  /** This person is no longer in the anoCloudTool on the screen, or its owner has deleted it: the tool is closed with every box that is open over it, its secret is forgotten, and one sentence says what happened. */
  private out(): void {
    this.loads += 1;
    if (this.shownId !== null) this.cloudTools.forget(this.shownId);
    this.cloudTools.onScreen.set(null);
    this.dialog.closeAll();
    this.frame?.close();
    this.frame = null;
    this.shownId = null;
    this.tool.set(null);
    this.cloud.set(null);
    this.news.set(null);
    this.held.set(false);
    this.show(null);
    this.trouble.set('out');
  }

  /** "Show" in the bar: the kit fills the tool's lists again, and the bar's sentence goes when it begins (anotool-frame.ts). */
  protected showNews(): void {
    this.frame?.show();
  }

  /** "Open it again" in the bar: the tool is read and shown as its owner has changed it. What this person has typed and not saved goes to the masterpod first, so that it stands in every box that the changed tool still has. */
  protected async openAgain(): Promise<void> {
    const load = this.loads;
    this.show({ kind: 'working' });
    await this.frame?.typedArrive();
    if (load === this.loads) void this.load();
  }

  /** "People", the menu's entry of an anoCloudTool. */
  protected openPeople(): void {
    if (this.shownId !== null) void this.router.navigate(['/anopod/tools', this.shownId, 'people']);
  }

  /** "Leave this anoCloudTool", the menu's entry for anybody but its owner, and a button where the page asks or where a script was stopped: the confirmation box asks first, and after the masterpod's yes the anoTools screen opens. What the person saved stays in the tool. */
  protected async leaveTool(title: string): Promise<void> {
    const words = this.t().anocloudtools;
    const load = this.loads;
    const toolId = this.shownId;
    if (toolId === null) return;
    if (!(await askConfirm(this.dialog, { title: words.leaveTitle(title), lines: [], notes: [words.leaveText], confirmLabel: words.leaveConfirm, danger: true }))) return;
    if (load !== this.loads) return;
    this.show({ kind: 'working' });
    const res = await this.cloudTools.leave(toolId);
    if (load !== this.loads) return;
    if (res.ok) void this.router.navigate(['/anopod/tools']);
    else this.show({ kind: 'failed', text: this.t().anotools.failed });
  }

  /** "Open without its script", under the sentence of a stopped script: the tool is read again and shown in its frame with its script left out. */
  protected openWithout(): void {
    this.plain.set(true);
    void this.load();
  }

  /** "Run its script again", the menu's entry while the tool is on this device's list of stopped scripts: takes the tool off the list and opens it with its script. */
  protected runAgain(): void {
    if (this.shownId === null) return;
    scriptRunAgain(this.shownId);
    this.plain.set(false);
    void this.load();
  }

  /** "Change this anoTool", the menu's entry: opens the tool maker on this tool, by the id as the masterpod wrote it. */
  protected changeTool(): void {
    if (this.shownId !== null) void this.router.navigate(['/anopod/tools', this.shownId, 'change']);
  }

  /**
   * "Delete this anoTool", the menu's entry. The wallet's confirmation
   * box asks first, with the tool's title and the red second button, and
   * for an anoCloudTool with how many others lose it. Then the tool is
   * deleted with everything that it saved, its photos too, and the
   * anoTools screen opens, which reads the pod's tools anew. A delete
   * that the masterpod refused says so in the line at the bottom of the
   * screen: that the tool is not in the pod, when it was deleted before,
   * and for anything else that this did not work.
   */
  protected async deleteTool(title: string): Promise<void> {
    const words = this.t().anotools;
    const load = this.loads;
    const toolId = this.shownId;
    if (toolId === null) return;
    const text = this.cloud() === null ? words.deleteToolText(title) : this.t().anocloudtools.deleteText(title, this.people() - 1);
    if (!(await askConfirm(this.dialog, { title: words.deleteToolTitle(this.name()), lines: [], notes: [text], confirmLabel: words.delete, danger: true }))) return;
    if (load !== this.loads) return;
    this.show({ kind: 'working' });
    const res = await this.anotools.delete(toolId);
    if (load !== this.loads) return;
    if (res.ok) {
      void this.router.navigate(['/anopod/tools']);
      return;
    }
    const reason = (res.body as { error?: unknown } | null)?.error;
    this.show({ kind: 'failed', text: res.status === 404 && reason === 'tool not found' ? (this.cloud() === null ? words.notYours : this.t().anocloudtools.out) : words.failed });
  }

  /** Shows the line at the bottom of the screen, or takes it away with null. A sentence that says what was done goes away by itself, unless a note stands under it. */
  private show(line: ToolLine | null): void {
    clearTimeout(this.lineTimer);
    this.placeLine();
    this.line.set(line);
    if (line?.kind === 'done' && !line.note) this.lineTimer = setTimeout(() => this.line.set(null), DONE_LINE_MS);
  }

  /** Puts the line under the page's own column. */
  private placeLine(): void {
    const column = this.host.nativeElement.getBoundingClientRect();
    this.lineLeft.set(column.left);
    this.lineWidth.set(column.width);
  }
}
