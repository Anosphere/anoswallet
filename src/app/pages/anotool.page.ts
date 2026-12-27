import { Location } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { StoreFrame, StoreOwner } from '../anostore-frame';
import { ToolFrame, ToolLine, ToolOwner, scriptRunAgain, scriptStopped, stoppedScriptsLook, typeName } from '../anotool-frame';
import { AnoToolScreenComponent, ScreenEntry } from '../components/anotool-screen.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { showDocument } from '../components/document-dialog.component';
import { showPhoto } from '../components/photo-dialog.component';
import { AnoCloudToolsService } from '../services/anocloudtools.service';
import { AnoStoreService } from '../services/anostore.service';
import { AnoToolOpeningService } from '../services/anotool-opening.service';
import { AnoToolsService, OpenedTool, maxPhotoOf } from '../services/anotools.service';
import { KeepersService } from '../services/keepers.service';
import { LanguageService } from '../services/language.service';
import { AnoCloudToolAgreed, AnoCloudToolAsks, AnoCloudToolOpened, AnoStoreOpened, AnoTool } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { ToolMakerService } from '../services/tool-maker.service';

/** How long a sentence that says what a press did stays. A sentence that says what went wrong stays until the next press, and so does one with a note under it, which takes longer to read. */
const DONE_LINE_MS = 4000;

/**
 * The page of one anoTool, at /anopod/tools/<the tool's id>. It is
 * reached by a tap on a tool of the anoTools screen (anotools.page), by
 * a tap on the notification that the tool's oldest entries will be
 * deleted (notifications.page), from the tool maker (tool-maker.page)
 * after a change of the tool was kept or thrown away and by its arrow,
 * and by its address.
 *
 * The tool has the whole screen (anotool-screen.component), as an app of
 * the phone has it: the wallet's top bar and menu are away, and the
 * wallet's own part of the screen is the small pill in the top right
 * corner. Its X closes the tool, and the anoTools screen opens. The
 * phone's own step back leads to the page from which the tool was opened,
 * which is mostly that screen. The three dots open a menu. "Change this
 * anoTool" opens the tool maker on this tool, where the member tells Joy
 * what to change. "Delete this anoTool": the wallet's confirmation box
 * asks, with the red second button, the tool is deleted with everything
 * that it saved (/delete-anotool), and the anoTools screen opens. A
 * third entry is there while the tool is on this device's list of
 * stopped scripts. A tool that was read and whose page the wallet cannot
 * build has the pill with its menu too, and the sentence that the tool
 * could not be loaded stands in its place: so the member can delete such
 * a tool, or have Joy change it.
 *
 * The tool's own page stands in a frame. The tool's words, its language
 * and its look are the tool's, and so is its script, when Joy wrote one
 * for it. The page reads the tool (/get-anotool), with the names of its
 * layouts and its typed words, and hands it to anotool-frame.ts, which
 * makes the frame and does what a tool's page needs the wallet for;
 * inside the frame the wallet's kit (src/anotool-kit.js) makes the
 * tool's buttons work, fills its lists, shows its pictures and starts
 * its script. That file's head says what the frame is, how a tool's
 * page gets into it, and that nothing of the wallet can be reached from
 * inside it. This page makes neither the frame nor anything in it
 * through its template.
 *
 * An anoCloudTool is a tool that its owner uses together with the members
 * whom they invite. At the top of its menu stands whose tool it is, how
 * many people are in it, and that others can read what is saved there.
 * The menu has "People", which opens the page of the people in the tool
 * (anocloudtool-people.page). "Change this anoCloudTool" and "Delete this
 * anoCloudTool" are its owner's; anybody else has "Leave this
 * anoCloudTool" in their place. While the tool is on the screen, the
 * wallet's request of every few seconds names it (app.ts), and what
 * somebody else has saved, changed or deleted shows in the tool by itself
 * (anotool-frame.ts). When the answer says that this person is no longer
 * in the tool, or that the tool was deleted, the tool is closed and one
 * sentence says so. When its owner has changed the tool itself, a sentence
 * under the pill says so, with the button "Open it again". When the owner's
 * change gave the tool its first script, or its first button that asks an
 * AI model, the masterpod hands the tool to anybody else only after their
 * yes: in the tool's place stands what is new, over two buttons, "Open"
 * and "Leave this anoCloudTool", so that whoever does not want it is not
 * kept in the tool.
 *
 * A tool that was added from the anoStore is shown on the same screen,
 * with the same pill, and differs in three things. Its page is no page
 * that the masterpod holds for it: it is the files of the tool of the
 * anoStore, which stand in an iframe of another kind (anostore-frame.ts),
 * and the wallet's kit has no part in it. What it saves is its data
 * store, which that file reaches for it; when the tool was not used for
 * an hour, the data store is closed, and the key of its newest blob is
 * handed to the masterpod before the tool shows (anostore.service). And
 * a member does not change such a tool, so its menu has no "Change this
 * anoTool"; its maker can update it, and the member then has the updated
 * tool at its next opening:
 * it has "Earlier saves", which opens the page of the tool's earlier
 * saves (anostore-saves.page), and "Delete this anoTool". One that is an
 * anoCloudTool has "People" first, and only its owner has "Earlier
 * saves" and "Delete this anoCloudTool"; anybody else has "Leave this
 * anoCloudTool". What somebody else has written in it reaches the tool
 * by itself, and when its owner has had an earlier save restored, the
 * tool is opened anew.
 *
 * A script that never stops freezes the wallet on a phone. When the
 * wallet ended while a tool with a script was open and in front, that
 * tool is on this device's list of stopped scripts (anotool-frame.ts),
 * and its page opens with no frame: one sentence says that the tool's
 * script stopped the wallet the last time, over three buttons. "Open
 * without its script" shows the tool in its frame with the script left
 * out, and the wallet says so under the pill; the other two are the
 * menu's "Change this anoTool" and "Delete this anoTool", or "Leave
 * this anoCloudTool" for somebody who does not own it. While the tool
 * is on the list, the menu has the entry "Run its script again", which
 * takes it off the list and opens it with its script. A tool whose
 * script Joy has changed since is off the list by itself.
 *
 * More on the screen is the wallet's own, in the wallet's language. The
 * pill says what a press does: a small ring turns in it while the press
 * is under way, and then one sentence comes out of it or stands under
 * it: what was done, which goes away after DONE_LINE_MS, or what went
 * wrong, which stays until the next press or until it is tapped away.
 * When the page opens right after a change of the tool was kept in the
 * tool maker, it says so. Under the sentence that a layout was made
 * stands, as text, what the AI model wrote about a thing that it left
 * out, and that stays until the next press too. While an AI model that
 * a button asked searches the web, the pill says so beside the ring.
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
 * file over, Delete, in an anoCloudTool only for whoever made the
 * document and for the tool's owner, and Close. And "Show more" under a
 * list, which the wallet's kit puts into the tool's page inside the
 * frame.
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
  imports: [AnoToolScreenComponent, MatButtonModule],
  template: `
    <app-anotool-screen
      [title]="title()"
      [icon]="face()?.icon ?? null"
      [colour]="face()?.colour ?? null"
      [about]="about()"
      [entries]="entries()"
      [notice]="changedBy()"
      [line]="line()"
      [instead]="instead()"
      (closed)="close()"
      (noticed)="openAgain()"
    >
      @if (trouble() === 'gone') {
        <p class="error">{{ t().anotools.notYours }}</p>
      } @else if (trouble() === 'out') {
        <p class="error">{{ t().anocloudtools.out }}</p>
      } @else if (trouble() === 'failed') {
        <p class="error">{{ t().anotools.toolFailed(name()) }}</p>
        <button mat-button type="button" (click)="load()">{{ t().common.retry }}</button>
      } @else if (asked(); as asked) {
        <h1>{{ asked.title }}</h1>
        <p>{{ t().anocloudtools.toolChanged(asked.owner) }}</p>
        @if (asked.asks.script) {
          <p>{{ t().anocloudtools.acceptScript }}</p>
        }
        @if (asked.asks.ai) {
          <p>{{ t().anocloudtools.acceptAi }}</p>
        }
        <div class="choices">
          <button mat-flat-button type="button" (click)="load(asked.asks)">{{ t().anocloudtools.open }}</button>
          <button mat-stroked-button type="button" (click)="leaveTool(asked.title)">{{ t().anocloudtools.leave }}</button>
        </div>
      } @else if (held() && !plain()) {
        <h1>{{ title() }}</h1>
        <p>{{ mine() ? t().anotools.scriptStopped(name()) : t().anocloudtools.scriptStopped }}</p>
        <div class="choices">
          <button mat-flat-button type="button" (click)="openWithout()">{{ t().anotools.openWithoutScript }}</button>
          @if (mine()) {
            <button mat-stroked-button type="button" (click)="changeTool()">{{ t().anotools.changeTool(name()) }}</button>
            <button mat-stroked-button type="button" (click)="deleteTool(title())">{{ t().anotools.deleteTool(name()) }}</button>
          } @else {
            <button mat-stroked-button type="button" (click)="leaveTool(title())">{{ t().anocloudtools.leave }}</button>
          }
        </div>
      }
    </app-anotool-screen>
  `,
  styles: `
    :host { display: block; }
    h1 { margin: 0 0 12px; font-size: 1.25rem; font-weight: 500; line-height: 1.3; overflow-wrap: anywhere; }
    p { margin: 0 0 12px; line-height: 1.4; }
    .error { color: var(--mat-sys-error); }
    .choices { display: flex; flex-wrap: wrap; gap: 8px; }
  `,
})
export class AnoToolPage {
  /** The tool, from the address: its id. */
  readonly toolId = input.required<string>();

  private readonly anostore = inject(AnoStoreService);
  private readonly anotools = inject(AnoToolsService);
  private readonly cloudTools = inject(AnoCloudToolsService);
  private readonly dialog = inject(MatDialog);
  private readonly keepers = inject(KeepersService);
  private readonly lang = inject(LanguageService);
  private readonly location = inject(Location);
  private readonly maker = inject(ToolMakerService);
  private readonly opening = inject(AnoToolOpeningService);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  private readonly tab = inject(Title);
  protected readonly t = this.lang.words;

  /** The whole screen with its pill, which holds the place of the frame. The frame itself is made by anotool-frame.ts, with the browser's own calls. */
  private readonly screen = viewChild.required(AnoToolScreenComponent);

  /** The tool that the page shows; null until it is read. */
  protected readonly tool = signal<AnoTool | null>(null);
  /** For a tool that was added from the anoStore, in the place of `tool`: the tool of the anoStore that it is, with the name of its folder and its title. Null for a tool that Joy made, and until the tool is read. */
  protected readonly added = signal<AnoStoreOpened['store'] | null>(null);
  /** For an anoCloudTool what came with it: whose it is, who is in it, and the number with which this page opened it. Null for an ordinary anoTool, and while no tool is shown. */
  protected readonly cloud = signal<AnoCloudToolOpened | null>(null);
  /** How many people are in the anoCloudTool now. */
  protected readonly people = signal(1);
  /** The owner has changed the anoCloudTool since this page opened it. */
  private readonly changed = signal(false);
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
  /** The member chose to open such a tool without its script: it stands in its frame with the script left out, and the wallet says so under the pill. */
  protected readonly plain = signal(false);
  /** What the wallet says of a press; null while it says nothing. */
  protected readonly line = signal<ToolLine | null>(null);
  /** Something stands in the tool's place: a sentence, or a question before the tool opens. */
  protected readonly instead = computed(() => this.trouble() !== null || this.asked() !== null || (this.held() && !this.plain()));
  /** The tool as the anoTools screen showed it last. */
  private readonly seen = computed(() => this.opening.item(this.toolId()));
  /** The tool's title, icon and colour: as they were read, and until then as they stood on the anoTools screen. */
  protected readonly face = computed(() => this.tool() ?? this.seen());
  protected readonly title = computed(() => this.added()?.title ?? this.face()?.title ?? this.asked()?.title ?? '');
  /** For the top of the menu: whose anoCloudTool it is, how many people are in it, and that others can read what is saved there. Null for an ordinary anoTool. */
  protected readonly about = computed(() => {
    const words = this.t().anocloudtools;
    const cloud = this.cloud();
    return cloud === null ? null : `${words.whose(cloud.owner, this.people())} ${this.people() === 1 ? words.invitedRead : words.othersRead}`;
  });
  /** The sentence that the owner has changed the tool itself, with its button; null while there is nothing of it to say. */
  protected readonly changedBy = computed(() => {
    const words = this.t().anocloudtools;
    const cloud = this.cloud();
    return cloud === null || !this.changed() ? null : { text: words.toolChanged(cloud.owner), button: words.openAgain };
  });
  /** The menu of the pill. A tool that did not come, or that this person is no longer in, has none. */
  protected readonly entries = computed<ScreenEntry[]>(() => {
    const words = this.t();
    const title = this.title();
    // A tool that was added from the anoStore: a member does not change it, and its owner can have an earlier save of it restored.
    if (this.added() !== null) {
      return [
        ...(this.cloud() === null ? [] : [{ label: words.anocloudtools.people, run: () => this.openPeople() }]),
        ...(this.mine() ? [{ label: words.anostore.saves, run: () => this.openSaves() }] : []),
        this.mine() ? { label: words.anotools.deleteTool(this.name()), run: () => void this.deleteTool(title) } : { label: words.anocloudtools.leave, run: () => void this.leaveTool(title) },
      ];
    }
    if (this.tool() === null) return [];
    return [
      ...(this.cloud() === null ? [] : [{ label: words.anocloudtools.people, run: () => this.openPeople() }]),
      ...(this.mine() ? [{ label: words.anotools.changeTool(this.name()), run: () => this.changeTool() }] : []),
      ...(this.held() ? [{ label: words.anotools.runScriptAgain, run: () => this.runAgain() }] : []),
      this.mine() ? { label: words.anotools.deleteTool(this.name()), run: () => void this.deleteTool(title) } : { label: words.anocloudtools.leave, run: () => void this.leaveTool(title) },
    ];
  });

  /** The frame with the tool's page; null while there is none. */
  private frame: ToolFrame | null = null;
  /** For a tool that was added from the anoStore, in the place of `frame`: what holds the iframe with the tool's own page; null while there is none. */
  private storeFrame: StoreFrame | null = null;
  /** The id of the tool that the page shows, or asks about, as the masterpod wrote it; null while it shows none. */
  private shownId: string | null = null;
  /** The loads counted, so a tool that comes after another one was asked for, or after the page was left, is dropped. */
  private loads = 0;
  /** What takes a sentence away after DONE_LINE_MS. */
  private lineTimer: ReturnType<typeof setTimeout> | undefined;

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
        this.storeFrame?.told(heard.news);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.loads += 1;
      this.cloudTools.onScreen.set(null);
      this.frame?.close();
      this.frame = null;
      this.storeFrame?.close();
      this.storeFrame = null;
      clearTimeout(this.lineTimer);
    });
  }

  /** Reads the tool that the address names and shows its page: when the page opens, at Retry, and at "Open it again". `agreed` is the person's yes to what an anoCloudTool of somebody else's has (asked): the masterpod keeps it and hands the tool out. */
  protected async load(agreed?: AnoCloudToolAgreed): Promise<void> {
    const load = ++this.loads;
    this.cloudTools.onScreen.set(null);
    this.frame?.close();
    this.frame = null;
    this.storeFrame?.close();
    this.storeFrame = null;
    this.shownId = null;
    this.tool.set(null);
    this.added.set(null);
    this.cloud.set(null);
    this.changed.set(false);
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
    // A tool that was added from the anoStore comes with no page of its own: with where its files are, and where its data store stands.
    if (body !== null && 'store' in body) {
      if (typeof body.toolId === 'string' && typeof body.store?.folder === 'string' && typeof body.store.title === 'string' && typeof body.data === 'object' && body.data !== null) await this.openAdded(load, body);
      else this.trouble.set('failed');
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
    this.tab.setTitle(typeName(cloud !== null));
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
      changed: () => {
        if (load === this.loads) this.changed.set(true);
      },
      words: () => this.t(),
      tag: () => this.lang.tag(),
    };
    const facts = cloud === null ? null : { mine: cloud.mine, me: this.session.username(), owner: cloud.owner, people: cloud.people };
    const frame = new ToolFrame(this.screen(), toolId, tool, owner, layouts, !held, facts);
    this.frame = frame;
    try {
      await frame.open();
    } catch {
      // A tool whose page cannot be built, and one whose frame did not load, is a tool that did not come. The pill stays, with its menu, so that the member can delete the tool or have Joy change it.
      if (load !== this.loads) return;
      frame.close();
      this.frame = null;
      this.show(null);
      this.trouble.set('failed');
      return;
    }
    if (held && load === this.loads) this.show({ kind: 'failed', text: this.t().anotools.withoutScript(this.name()) });
    // The line of a kept change, unless the first fill of the tool's lists left a sentence of its own.
    if (changed && load === this.loads && this.line() === null) this.show({ kind: 'done', text: this.t().toolMaker.keptChange(this.name()) });
  }

  /**
   * Shows a tool that was added from the anoStore, as /get-anotool
   * answered it: the tool's own page, a file of the tool of the anoStore,
   * in an iframe of its own kind (anostore-frame.ts). That file is handed
   * what needs the wallet's services: the requests of the tool's page to
   * its data store, the opening of a data store that is closed, and for
   * an anoCloudTool the read of who is in it. A tool whose closed data
   * store could not be opened is a tool that did not come: the pill
   * stays, with its menu, so that the member can still have an earlier
   * save restored, or delete the tool.
   */
  private async openAdded(load: number, body: AnoStoreOpened): Promise<void> {
    const { toolId, store, data } = body;
    const cloud = body.cloud ?? null;
    this.added.set(store);
    this.shownId = toolId;
    this.tab.setTitle(typeName(cloud !== null));
    if (cloud !== null) {
      // The masterpod names no number of changes with an added tool, also not after its maker updated the tool of the anoStore: 0 stands for it, so the wallet never opens an added tool anew because the tool was updated.
      this.cloud.set({ ...cloud, toolChanges: 0 });
      this.people.set(cloud.people.length);
      this.cloudTools.onScreen.set(toolId);
    }
    const opened = { toolId, secret: cloud?.secret ?? null };
    const owner: StoreOwner = {
      data: (taken) => this.anostore.data(toolId, taken),
      open: (blobId, head) => this.anostore.open(opened, blobId, head),
      facts: async () => {
        const again = await this.anotools.get(toolId);
        const now = again.ok && 'store' in again.body ? again.body : null;
        return now === null || !Array.isArray(now.cloud?.people) || typeof now.data?.limit !== 'number' ? null : { people: now.cloud.people.filter((one) => typeof one === 'string'), limit: now.data.limit };
      },
      line: (line) => this.show(line),
      restored: () => {
        if (load === this.loads) void this.load();
      },
      words: () => this.t(),
    };
    const frame = new StoreFrame(this.screen(), store, this.anostore.origin(store.folder), data, owner, this.session.username(), cloud === null ? null : cloud.people.filter((one) => typeof one === 'string'));
    this.storeFrame = frame;
    try {
      await frame.open();
    } catch {
      if (load !== this.loads) return;
      frame.close();
      this.storeFrame = null;
      this.show(null);
      this.trouble.set('failed');
    }
  }

  /** X in the pill: the step back to the anoTools screen, or that screen in this page's place when the tool was reached another way. */
  protected close(): void {
    if ((this.location.getState() as { fromTools?: unknown } | null)?.fromTools === true) this.location.back();
    else void this.router.navigate(['/anopod/tools'], { replaceUrl: true });
  }

  /** This person is no longer in the anoCloudTool on the screen, or its owner has deleted it: the tool is closed with every box that is open over it, its secret is forgotten, and one sentence says what happened. */
  private out(): void {
    this.loads += 1;
    if (this.shownId !== null) {
      this.cloudTools.forget(this.shownId);
      this.opening.forget(this.shownId);
    }
    this.cloudTools.onScreen.set(null);
    this.dialog.closeAll();
    this.frame?.close();
    this.frame = null;
    this.storeFrame?.close();
    this.storeFrame = null;
    this.shownId = null;
    this.tool.set(null);
    this.added.set(null);
    this.cloud.set(null);
    this.changed.set(false);
    this.held.set(false);
    this.show(null);
    this.trouble.set('out');
  }

  /** "Open it again" under the pill: the tool is read and shown as its owner has changed it. What this person has typed and not saved goes to the masterpod first, so that it stands in every box that the changed tool still has. */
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

  /** "Earlier saves", the menu's entry of a tool that was added from the anoStore, for its owner: opens the page of the tool's earlier saves. */
  protected openSaves(): void {
    if (this.shownId !== null) void this.router.navigate(['/anopod/tools', this.shownId, 'saves']);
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
    if (res.ok) {
      this.opening.forget(toolId);
      this.close();
    } else this.show({ kind: 'failed', text: this.t().anotools.failed });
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
   * anoTools screen opens, which reads the pod's tools anew. For a tool
   * that was added from the anoStore the box says that its earlier saves
   * go with it; the tool of the anoStore itself stays there. A delete
   * that the masterpod refused says so under the pill: that the tool is
   * not in the pod, when it was deleted before, and for anything else
   * that this did not work.
   */
  protected async deleteTool(title: string): Promise<void> {
    const words = this.t().anotools;
    const load = this.loads;
    const toolId = this.shownId;
    if (toolId === null) return;
    const others = this.cloud() === null ? 0 : this.people() - 1;
    const text = this.added() !== null ? words.deleteAddedText(this.name(), title, others) : this.cloud() === null ? words.deleteToolText(title) : this.t().anocloudtools.deleteText(title, others);
    if (!(await askConfirm(this.dialog, { title: words.deleteToolTitle(this.name()), lines: [], notes: [text], confirmLabel: words.delete, danger: true }))) return;
    if (load !== this.loads) return;
    this.show({ kind: 'working' });
    const res = await this.anotools.delete(toolId);
    if (load !== this.loads) return;
    if (res.ok) {
      this.opening.forget(toolId);
      this.close();
      return;
    }
    const reason = (res.body as { error?: unknown } | null)?.error;
    this.show({ kind: 'failed', text: res.status === 404 && reason === 'tool not found' ? (this.cloud() === null ? words.notYours : this.t().anocloudtools.out) : words.failed });
  }

  /** Says what a press did or is doing, or nothing more with null. A sentence that says what was done goes away by itself, unless a note stands under it. */
  private show(line: ToolLine | null): void {
    clearTimeout(this.lineTimer);
    this.line.set(line);
    if (line?.kind === 'done' && !line.note) this.lineTimer = setTimeout(() => this.line.set(null), DONE_LINE_MS);
  }
}
