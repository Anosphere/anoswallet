import { TextFieldModule } from '@angular/cdk/text-field';
import { Location } from '@angular/common';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ToolFrame, ToolLine, ToolOwner, scriptStopped, stoppedScriptsLook, typeName } from '../anotool-frame';
import { AnoToolScreenComponent, ScreenEntry } from '../components/anotool-screen.component';
import { askChoice, askConfirm } from '../components/confirm-dialog.component';
import { showDocument } from '../components/document-dialog.component';
import { showPhoto } from '../components/photo-dialog.component';
import { AnoToolsService, OpenedTool } from '../services/anotools.service';
import { KeepersService } from '../services/keepers.service';
import { LanguageService } from '../services/language.service';
import { AnoToolDraft } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { MakerMessage, MakerTool, ToolMakerService, makerAddress } from '../services/tool-maker.service';

/** While an answer is being written the thread follows it only when the reader is this close to the bottom. */
const FOLLOW_PX = 120;

/** How long a sentence that says what a press of the try-out did stays, as on the page of one tool. */
const DONE_LINE_MS = 4000;

/**
 * The tool maker: the page on which a member has Joy make an anoTool,
 * at /anopod/tools/new, or an anoCloudTool, which they use together
 * with the members whom they invite, at /anopod/tools/new/anocloudtool,
 * or change a tool of their own, at /anopod/tools/<the tool's
 * id>/change. The first two are reached by the round "+" of the
 * anoTools screen (anotools.page), which asks who the tool is for, the
 * third by "Change this anoTool" in the menu of a tool's own page
 * (anotool.page). An anoCloudTool is tried by its owner alone: nobody
 * is invited to it before it is kept, and a change reaches the others
 * when it is kept. A fourth address, /anopod/tools/maker, shows no page
 * of its own: it leads on to whichever of the three the pod's last
 * message in the tool maker was about (toToolMaker in
 * tool-maker.service), and the notification that Joy has answered leads
 * to it.
 *
 * At the top stand an arrow, the title and two tabs, "Chat" and "Try
 * it". The arrow leads to the anoTools screen, and for a change to the
 * tool's own page. Under the tabs one line says what the page is, and
 * that what is written here leaves the wallet.
 *
 * "Chat" is open first. It holds the thread and, at its foot, the
 * message box, which grows to five lines (Enter sends, Shift+Enter a
 * new line), with the round Send. The member's messages stand at the
 * right, Joy's at the left, drawn as she wrote them. An answer shows
 * while it is written; until its first piece has come, "Joy is
 * writing…" stands in its place, and from the moment at which Joy
 * begins to hand a tool over, "Joy is making your anoTool…". While an
 * answer is under way the message box is off, and the round Send is a
 * round Stop, which stops Joy; it stands where Send stood, and takes no
 * tap in its first half second. Under an answer whose
 * message made or changed the tool stands the button "Try it", which
 * opens the try-out. Under an answer that did not end as an answer
 * should stands a grey line that says so; an answer after which the
 * tool stands has none that asks for the message again. A message that
 * was refused, or whose answer failed before a word of it came, goes
 * back into the message box, with the reason in red above the box. A
 * pod that cannot keep a new tool now, and has no tool waiting here,
 * reads the sentence of that limit in the chat's place, and its message
 * box is off.
 *
 * "Try it" opens the try-out: the tool that Joy made and that the
 * member has not kept yet, working, on the whole screen, as the page of
 * one tool shows it (anotool-screen.component). It is a step of its own
 * in the address (?try=1), so X in the pill and the phone's own step
 * back lead to the chat. One sentence of the wallet's own says until
 * when the tool waits here, and for a change of a kept tool that the
 * try-out starts empty. It stands on the opening picture of a new tool,
 * once; for a change under the pill, until it is closed or the member
 * goes back to the chat; and always at the top of the pill's menu. The
 * pill has a white button, "Keep", which is also the menu's first
 * entry; the second is "Throw away". "Keep this anoTool" makes the tool
 * the member's, and the anoTools screen opens. "Keep this change" asks
 * the masterpod what the change does to what the tool saved, says it in
 * the wallet's confirmation box, and after the member's yes the tool's
 * own page opens in its new form. "Throw away" asks in the confirmation
 * box, with the red second button, and deletes the tool that waits
 * here: for a new tool the tool maker stays open, empty, and for a
 * change the tool's own page opens. With no tool to try, the tab says
 * so; and when the tool maker could not be opened, or the tool that is
 * to be changed is not in the pod, it says that, as "Chat" does. "Keep"
 * and "Throw away" are off while an answer of Joy's is under way, and
 * the message box while one of the two is at work.
 *
 * The tool's own page stands in a frame, built by anotool-frame.ts as
 * the page of one tool builds it, for the id of the tool that waits
 * here. So everything of that page works here: what the pill says of a
 * press, the box for one photo, the box for one document, "Show more",
 * and the tool's script, when Joy wrote one. What a member saves while
 * trying is saved for real. The frame is built anew each time Joy has
 * made or changed the tool, also while the member is on "Chat". Nothing
 * of a tool, of a layout or of Joy's answer is ever written as HTML by
 * this page: that file's head says how a tool's page gets into the
 * frame.
 *
 * When the wallet ended while the try-out of a tool with a script was
 * open and in front, that script is on this device's list of stopped
 * scripts (anotool-frame.ts), and the try-out opens with no frame: one
 * sentence says that the tool's script stopped the wallet the last
 * time, over the button "Open without its script", which shows the
 * try-out with the script left out, and the pill says so. When
 * Joy has changed the script, the try-out runs it again.
 *
 * When the pod has a tool waiting here that is another thing than the
 * one that the page was opened for, a box of the wallet's own asks
 * first, with that tool's title: "Throw away" deletes it and goes on,
 * and "Cancel" opens the tool maker with the tool that waits. When Joy
 * is still at work on a message about another thing, the box asks
 * whether to stop her: "Stop Joy" stops her and goes on, and "Cancel"
 * opens the tool maker with that message.
 *
 * The chat and the tool that waits are held by tool-maker.service, and
 * the chat is kept in the browser by it. When the member leaves this
 * page in the middle of an answer, Joy goes on with it at the masterpod:
 * the page that opens next says that she is still at work, or shows her
 * answer.
 */
@Component({
  selector: 'app-tool-maker-page',
  imports: [AnoToolScreenComponent, FormsModule, RouterLink, TextFieldModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, MatTabsModule],
  template: `
    <div class="maker">
      <header class="head">
        <a mat-icon-button [routerLink]="back()" [attr.aria-label]="toolId() ? t().common.back : t().anotools.back"><mat-icon>arrow_back</mat-icon></a>
        <h1 class="title">{{ t().toolMaker.title(name()) }}</h1>
      </header>
      <nav mat-tab-nav-bar class="tabs" [tabPanel]="panel">
        <button mat-tab-link type="button" [active]="tab() === 'chat'" (click)="show('chat')">{{ t().toolMaker.chat }}</button>
        <button mat-tab-link type="button" [active]="tab() === 'try'" (click)="show('try')">{{ t().toolMaker.tryIt }}</button>
      </nav>
      <p class="notice">{{ t().toolMaker.notice(name()) }}</p>
      <mat-tab-nav-panel #panel class="panel">
        <div class="chat" [class.off]="tab() !== 'chat'">
          <div class="thread" #threadBox>
            @if (maker.state() === 'reading') {
              <mat-progress-bar mode="indeterminate" />
            } @else if (maker.state() === 'failed') {
              <p class="error">{{ t().anotools.failed }}</p>
              <button mat-button type="button" class="retry" (click)="open()">{{ t().common.retry }}</button>
            } @else if (maker.state() === 'gone') {
              <p class="error">{{ t().anotools.notYours }}</p>
            } @else if (maker.limit(); as limit) {
              <p class="muted empty">{{ maker.limitSentence(limit) }}</p>
            } @else if (maker.state() === 'ready') {
              @for (m of maker.messages(); track $index) {
                <div class="message" [class.mine]="m.role === 'user'">
                  @if (m.text) {
                    <div class="bubble">{{ m.text }}</div>
                  }
                  @if (m.end; as end) {
                    <span class="mark">{{ endWords(end) }}</span>
                  }
                  @if (m.made) {
                    <button mat-stroked-button type="button" class="totry" (click)="show('try')">{{ t().toolMaker.tryIt }}</button>
                  }
                </div>
              } @empty {
                @if (maker.answer() === null) {
                  <p class="muted empty">{{ emptyWords() }}</p>
                }
              }
              @if (maker.answer() !== null) {
                <div class="message">
                  @if (maker.answer(); as written) {
                    <div class="bubble">{{ written }}</div>
                    @if (maker.making()) {
                      <span class="mark">{{ t().toolMaker.making(name()) }}</span>
                    }
                  } @else {
                    <div class="bubble waiting">{{ maker.making() ? t().toolMaker.making(name()) : t().joy.writing }}</div>
                  }
                </div>
              }
            }
          </div>
          @if (maker.error(); as text) {
            <p class="error note">{{ text }}</p>
          }
          <div class="foot">
            <div class="composer">
              <mat-form-field appearance="outline" class="grow" subscriptSizing="dynamic">
                <mat-label>{{ t().joy.message }}</mat-label>
                <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="1" cdkAutosizeMaxRows="5" [ngModel]="maker.box()" (ngModelChange)="maker.box.set($event)" (keydown.enter)="enter($event)" [disabled]="boxOff()"></textarea>
              </mat-form-field>
              @if (maker.writing()) {
                <button mat-mini-fab type="button" class="send" (click)="maker.stopAnswer()" [disabled]="maker.stopping() || !maker.stopOn()" [attr.aria-label]="t().toolMaker.stopJoy"><mat-icon>stop</mat-icon></button>
              } @else {
                <button mat-mini-fab type="button" class="send" (click)="send()" [disabled]="boxOff() || !maker.box().trim()" [attr.aria-label]="t().common.send"><mat-icon>send</mat-icon></button>
              }
            </div>
          </div>
        </div>
        <div class="try" [class.off]="tab() !== 'try'">
          @if (maker.state() === 'ready') {
            <p class="muted nothing">{{ t().toolMaker.nothingYet }}</p>
          } @else if (maker.state() === 'gone') {
            <p class="error gone">{{ t().anotools.notYours }}</p>
          } @else if (maker.state() === 'failed') {
            <p class="error gone">{{ t().anotools.failed }}</p>
            <button mat-button type="button" class="retry" (click)="open()">{{ t().common.retry }}</button>
          }
        </div>
      </mat-tab-nav-panel>
    </div>
    <app-anotool-screen
      [open]="trying()"
      [title]="maker.tool()?.tool?.title ?? ''"
      [icon]="maker.tool()?.tool?.icon ?? null"
      [colour]="maker.tool()?.tool?.colour ?? null"
      [about]="waits()"
      [words]="told() || maker.draft()?.changes ? null : waits()"
      [notice]="told() || !maker.draft()?.changes ? null : { text: waits() ?? '' }"
      [entries]="entries()"
      [word]="maker.draft()?.changes ? t().toolMaker.pillChange : t().toolMaker.pillTool"
      [hint]="keepWords()"
      [line]="line()"
      [instead]="instead()"
      [busy]="busy() || maker.writing()"
      (closed)="show('chat')"
      (chosen)="keep()"
      (noticed)="told.set(true)"
    >
      @if (maker.toolFailed() || unbuilt()) {
        <p class="error">{{ t().anotools.toolFailed(name()) }}</p>
        <button mat-button type="button" (click)="maker.readTool()">{{ t().common.retry }}</button>
      } @else if (held() && !plain()) {
        <p>{{ t().toolMaker.scriptStopped(name()) }}</p>
        <button mat-stroked-button type="button" (click)="openWithout()">{{ t().anotools.openWithoutScript }}</button>
      }
    </app-anotool-screen>
  `,
  styles: `
    :host { display: block; --room: calc(100dvh - 64px - 32px); }
    .maker { display: flex; flex-direction: column; height: var(--room); max-width: 720px; margin: 0 auto; border: 1px solid var(--mat-sys-outline-variant); border-radius: 12px; overflow: hidden; background: var(--mat-sys-surface); }
    .head { flex: none; display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 4px 12px 0 4px; }
    .title { flex: 1; min-width: 0; margin: 0; font-size: 1.125rem; font-weight: 500; line-height: 1.3; overflow-wrap: anywhere; }
    .tabs { flex: none; }
    .notice { flex: none; margin: 0; padding: 6px 12px; font-size: 12px; line-height: 16px; color: var(--mat-sys-on-surface-variant); background: var(--mat-sys-surface-container); border-bottom: 1px solid var(--mat-sys-outline-variant); }
    .panel { flex: 1; min-height: 0; display: flex; flex-direction: column; }
    .chat { flex: 1; min-height: 0; display: flex; flex-direction: column; }
    .chat.off { display: none; }
    .thread { flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 8px; padding: 12px; }
    .message { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; max-width: 88%; align-self: flex-start; }
    .message.mine { align-items: flex-end; max-width: 80%; align-self: flex-end; }
    .bubble { padding: 8px 12px; border-radius: 16px; background: var(--mat-sys-surface-container); white-space: pre-wrap; overflow-wrap: anywhere; }
    .message.mine .bubble { background: var(--mat-sys-primary-container); }
    .bubble.waiting { color: var(--mat-sys-on-surface-variant); }
    .mark { font-size: 12px; color: var(--mat-sys-on-surface-variant); margin: 0 8px 2px; }
    .totry { margin: 2px 0 4px; }
    .foot { flex: none; border-top: 1px solid var(--mat-sys-outline-variant); }
    .composer { display: flex; gap: 4px; align-items: flex-end; padding: 8px 12px; }
    .grow { flex: 1; min-width: 0; }
    .send { flex: none; margin: 0 0 4px 4px; }
    .note { flex: none; padding: 8px 12px; margin: 0; }
    .empty { text-align: center; margin: auto; max-width: 320px; }
    .retry { align-self: flex-start; }
    .try.off { display: none; }
    .try .error { margin: 0 16px 8px; }
    .try .error.gone { margin-top: 12px; }
    .try .retry { margin: 0 8px 8px; }
    .nothing { margin: 0; padding: 24px 16px; text-align: center; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
    app-anotool-screen p { margin: 0 0 12px; line-height: 1.4; }
    @media (max-width: 599px) {
      :host { --room: calc(100dvh - 56px - 32px); }
    }
  `,
})
export class ToolMakerPage {
  /** From the address: the id of the kept tool that is to be changed. The address of a new tool has none. */
  readonly toolId = input<string>();
  /** From the address of a new tool: it is to be an anoCloudTool. */
  readonly cloud = input<boolean>();

  protected readonly maker = inject(ToolMakerService);
  private readonly anotools = inject(AnoToolsService);
  private readonly dialog = inject(MatDialog);
  private readonly keepers = inject(KeepersService);
  private readonly lang = inject(LanguageService);
  private readonly location = inject(Location);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  private readonly injector = inject(Injector);
  protected readonly t = this.lang.words;

  private readonly threadBox = viewChild<ElementRef<HTMLElement>>('threadBox');
  /** The whole screen with its pill, which holds the place of the try-out's frame. The frame itself is made by anotool-frame.ts, with the browser's own calls. */
  private readonly screen = viewChild.required(AnoToolScreenComponent);

  /** The name of the type of tool that is made or changed here, for the sentences. */
  protected readonly name = computed(() => typeName(this.maker.about()?.cloud ?? this.cloud() === true));
  /** From the address: "Try it" is open. It is a step of its own in the browser's history, so the phone's step back leads from the try-out to the chat. */
  readonly try = input<string>();
  /** Which tab is open. */
  protected readonly tab = computed(() => (this.try() === undefined ? 'chat' : 'try'));
  /** The try-out has the whole screen. */
  protected readonly trying = computed(() => this.tab() === 'try' && this.maker.draft() !== null);
  /** Something stands in the try-out's place: a sentence with its button. */
  protected readonly instead = computed(() => this.maker.toolFailed() || this.unbuilt() || (this.held() && !this.plain()));
  /** Until when the tool waits here, and for a change that the try-out starts empty. */
  protected readonly waits = computed(() => {
    const draft = this.maker.draft();
    return draft === null ? null : this.waitsWords(draft);
  });
  /** That sentence was read: it stands on the opening picture of a new tool's first try-out, and of a change under the pill, until it is closed or the member goes back to the chat. It is always at the top of the pill's menu. */
  protected readonly told = signal(false);
  protected readonly keepWords = computed(() => (this.maker.draft()?.changes ? this.t().toolMaker.keepChange : this.t().toolMaker.keepTool(this.name())));
  /** The menu of the pill. */
  protected readonly entries = computed<ScreenEntry[]>(() => [
    { label: this.keepWords(), run: () => void this.keep() },
    { label: this.t().toolMaker.throwAway, run: () => void this.throwAway() },
  ]);
  /** True while "Keep" or "Throw away" is under way, with its box: the two buttons are off. */
  protected readonly busy = signal(false);
  /** True when the tool that waits here was read and its page could not be built. */
  protected readonly unbuilt = signal(false);
  /** The tool that waits here is on this device's list of stopped scripts with the script that it has: its script is held back. */
  protected readonly held = signal(false);
  /** The member chose to open such a try-out without its script: it stands in its frame with the script left out, and the wallet says so under the pill. */
  protected readonly plain = signal(false);
  /** What the wallet says of a press; null while it says nothing. */
  protected readonly line = signal<ToolLine | null>(null);

  /** The tool whose try-out was opened last. */
  private toldFor: string | null = null;
  /** The frame with the try-out; null while there is none. */
  private frame: ToolFrame | null = null;
  /** The builds of the try-out counted, so a frame that opens after a newer one was begun, or after the page was left, is dropped. */
  private builds = 0;
  /** The page was left: an answer that comes now changes nothing here. */
  private left = false;
  /** What takes a sentence away after DONE_LINE_MS. */
  private lineTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // The tool maker is opened when the page opens, and again when the address names another tool.
    effect(() => {
      this.toolId();
      this.cloud();
      untracked(() => void this.open());
    });
    // A new tool's sentence was on the opening picture once the member is back in the chat. Another tool that waits here gets its own.
    effect(() => {
      if (this.trying()) untracked(() => (this.toldFor = this.maker.draft()?.toolId ?? null));
      else this.told.set(this.toldFor !== null && this.toldFor === this.maker.draft()?.toolId);
    });
    // The try-out is built anew for each read of the tool that waits here, also while "Chat" is open.
    effect(() => {
      const made = this.maker.tool();
      untracked(() => void this.build(made));
    });
    // The thread follows what is added at its end, a message, the next piece of an answer or the words on the making, while the reader is near the end. The red line stands under the thread and takes its room from it, so the thread follows it too.
    effect(() => {
      this.maker.messages();
      this.maker.answer();
      this.maker.making();
      this.maker.error();
      untracked(() => {
        if (this.nearBottom()) this.scrollToBottom();
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
      this.builds += 1;
      this.maker.leave();
      this.frame?.close();
      this.frame = null;
      clearTimeout(this.lineTimer);
    });
  }

  /** Where the arrow leads: the anoTools screen, and for a change the tool's own page. */
  protected back(): string[] {
    const toolId = this.toolId();
    return toolId ? ['/anopod/tools', toolId] : ['/anopod/tools'];
  }

  /**
   * Opens the tool maker for what the address names: when the page
   * opens, and at Retry. When the pod has a tool waiting here that is
   * another thing, the wallet's box asks first, with that tool's title.
   * "Throw away" deletes the waiting tool and opens the tool maker for
   * what was asked. "Cancel" opens the tool maker with the tool that
   * waits, at that tool's own address. A step back in the browser closes
   * the box with neither, and leaves this page. When Joy is still at
   * work on a message about another thing, the box asks whether to stop
   * her, in the same way: "Stop Joy" has her stopped and opens the tool
   * maker for what was asked, and "Cancel" opens the tool maker with
   * that message, at its own address.
   */
  protected async open(): Promise<void> {
    const opened = await this.maker.open(this.toolId() ?? null, this.cloud() === true);
    if (this.left || typeof opened !== 'object') return;
    const words = this.t().toolMaker;
    if ('working' in opened) {
      const under = opened.working;
      const stop = await askChoice(this.dialog, { title: words.workingTitle, lines: [], notes: [words.workingText(typeName(under.cloud))], confirmLabel: words.stopJoy, danger: true });
      if (this.left || stop === null) return;
      if (!stop) {
        void this.router.navigate(makerAddress(under.changes, under.cloud), { replaceUrl: true });
        return;
      }
      // A stop that did not work leaves Joy at work: the page then says that it could not be opened, with Retry.
      if (!(await this.maker.stopOther(under)) || this.left) return;
      await this.open();
      return;
    }
    const waiting = opened.waiting;
    const choice = await askChoice(this.dialog, { title: words.waitingTitle(typeName(waiting.cloud)), lines: [], notes: [words.waitingText(typeName(waiting.cloud), waiting.title)], confirmLabel: words.throwAway, danger: true });
    if (this.left || choice === null) return;
    if (!choice) {
      void this.router.navigate(waiting.changes ? ['/anopod/tools', waiting.changes.toolId, 'change'] : waiting.cloud ? ['/anopod/tools/new/anocloudtool'] : ['/anopod/tools/new'], { replaceUrl: true });
      return;
    }
    // A delete that did not work leaves the waiting tool: the page then says that it could not be opened, with Retry.
    if (!(await this.maker.throwWaiting(waiting)) || this.left) return;
    await this.open();
  }

  /** Opens a tab. "Try it" is a step of its own in the browser's history, and "Chat" is the step back from it, unless the address was opened with "Try it" in it. */
  protected show(tab: 'chat' | 'try'): void {
    if (tab === this.tab()) return;
    if (tab === 'try') void this.router.navigate([], { relativeTo: this.route, queryParams: { try: 1 }, state: { fromChat: true } });
    else if ((this.location.getState() as { fromChat?: unknown } | null)?.fromChat === true) this.location.back();
    else void this.router.navigate([], { relativeTo: this.route, replaceUrl: true });
    if (tab === 'chat') this.scrollToBottom();
  }

  /** True while no message can be written: the tool maker is not open, an answer is under way, the pod cannot keep a new tool now, or "Keep" or "Throw away" is at work. */
  protected boxOff(): boolean {
    return this.maker.state() !== 'ready' || this.maker.writing() || this.maker.limit() !== null || this.busy();
  }

  /** The sentence of an empty chat: for a new tool, or for a change with the kept tool's title. */
  protected emptyWords(): string {
    const about = this.maker.about();
    if (about === null) return '';
    return about.kind === 'change' ? this.t().toolMaker.emptyChange(this.name(), about.title) : about.cloud ? this.t().anocloudtools.emptyNew : this.t().toolMaker.emptyNew;
  }

  /** The grey line under an answer that did not end as an answer should. */
  protected endWords(end: NonNullable<MakerMessage['end']>): string {
    const words = this.t();
    return end === 'length' ? words.joy.stopLength : end === 'refused' ? words.joy.stopRefused : end === 'unfinished' ? words.toolMaker.unfinished : words.joy.cutOff;
  }

  /** The sentence of the try-out: until when the tool waits here, as the day and the time of the member's own clock, and for a change that the try-out starts empty. */
  protected waitsWords(draft: AnoToolDraft): string {
    const time = new Date(draft.endsAt).toLocaleString(this.lang.tag(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    return draft.changes ? this.t().toolMaker.waitsChange(this.name(), time) : this.t().toolMaker.waitsNew(this.name(), time);
  }

  /** Enter sends; Shift+Enter is left to the textarea, a new line, and so is an Enter that only ends a word of an input method. */
  protected enter(event: Event): void {
    const key = event as KeyboardEvent;
    if (key.shiftKey || key.isComposing) return;
    event.preventDefault();
    this.send();
  }

  /** The message box's text goes to Joy, and the thread goes to its end. */
  protected send(): void {
    if (this.boxOff() || !this.maker.box().trim()) return;
    void this.maker.send();
    this.scrollToBottom();
  }

  /**
   * "Keep this anoTool" and "Keep this change". For a change the
   * masterpod is asked first what it does to what the tool saved, and the
   * wallet's confirmation box says it: always that the tool takes its new
   * form and keeps everything that it saved; the boxes whose values go
   * out of sight, with how many entries the tool holds; a changed length
   * of keeping; for an anoCloudTool the boxes that only its owner could
   * see and that everybody in it sees from then on, and that the others
   * get the changed tool when they open it the next time; and always that
   * what was saved while trying the change is not kept. After the
   * masterpod's yes the anoTools screen opens for a new tool, and the
   * tool's own page for a change, and that page's line says so. A refusal
   * says its sentence in the line, and the tool goes on waiting here.
   */
  protected async keep(): Promise<void> {
    const draft = this.maker.draft();
    if (draft === null || this.busy() || this.maker.writing()) return;
    const words = this.t().toolMaker;
    this.busy.set(true);
    try {
      if (draft.changes !== null) {
        this.showLine({ kind: 'working' });
        const found = await this.maker.effects();
        if (this.left) return;
        this.showLine(found === 'failed' ? { kind: 'failed', text: this.t().anotools.failed } : null);
        if (typeof found !== 'object') return;
        // The labels of boxes as the sentences name them.
        const named = (labels: string[]) => labels.map((label) => `"${label}"`).join(', ');
        const notes = [words.keepChangeText(this.name(), found.draft.changes?.title ?? draft.changes.title)];
        if (found.effects !== null && found.effects.fields.length > 0) notes.push(words.keepChangeFields(this.name(), named(found.effects.fields), found.effects.fields.length, found.effects.entries));
        if (found.effects?.keeps === 'no_end') notes.push(words.keepChangeNoEnd(this.name()));
        if (found.effects?.keeps === 'one_year') notes.push(words.keepChangeOneYear(this.name()));
        if (found.effects !== null && found.effects.shown.length > 0) notes.push(this.t().anocloudtools.keepShown(named(found.effects.shown), found.effects.shown.length));
        if (found.effects !== null && found.effects.opens.length > 0) notes.push(this.t().anocloudtools.keepOpens(found.effects.opens.includes('entries'), found.effects.opens.includes('documents')));
        if (draft.cloud) notes.push(this.t().anocloudtools.keepOthers);
        notes.push(words.keepChangeTried);
        if (!(await askConfirm(this.dialog, { title: words.keepChangeTitle, lines: [], notes, confirmLabel: words.keepChange }))) return;
        if (this.left) return;
      }
      this.showLine({ kind: 'working' });
      const out = await this.maker.keepDraft();
      if (this.left) return;
      if (out === 'gone') {
        this.showLine(null);
        return;
      }
      if ('refused' in out) {
        this.showLine({ kind: 'failed', text: out.refused });
        return;
      }
      void this.router.navigate(out.change ? ['/anopod/tools', out.kept] : ['/anopod/tools'], { replaceUrl: this.tab() === 'try' });
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * "Throw away": the wallet's confirmation box asks, with the red
   * second button, and the tool that waits here is deleted with what
   * the member saved while trying it. For a new tool the tool maker
   * stays open, empty. For a change the tool's own page opens. A delete
   * that did not work says so in the line.
   */
  protected async throwAway(): Promise<void> {
    const draft = this.maker.draft();
    if (draft === null || this.busy() || this.maker.writing()) return;
    const words = this.t().toolMaker;
    const kept = draft.changes;
    this.busy.set(true);
    try {
      if (!(await askConfirm(this.dialog, { title: kept ? words.throwChangeTitle : words.throwToolTitle(this.name()), lines: [], notes: [kept ? words.throwChangeText(this.name()) : words.throwToolText(this.name())], confirmLabel: words.throwAway, danger: true }))) return;
      if (this.left) return;
      this.showLine({ kind: 'working' });
      const done = await this.maker.throwAway();
      if (this.left) return;
      this.showLine(done ? null : { kind: 'failed', text: this.t().anotools.failed });
      if (!done) return;
      if (kept) void this.router.navigate(['/anopod/tools', kept.toolId], { replaceUrl: this.tab() === 'try' });
      else {
        this.show('chat');
        await this.open();
      }
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * Builds the try-out for a read of the tool that waits here, in the
   * place of the one before, as the page of one tool builds its frame:
   * the frame is made by anotool-frame.ts, and this page hands it what
   * needs the wallet's services, for the id of the tool that waits. With
   * null the try-out is taken away. A tool whose page cannot be built
   * says that it could not be loaded; it can still be thrown away.
   */
  private async build(made: MakerTool | null): Promise<void> {
    const build = ++this.builds;
    this.frame?.close();
    this.frame = null;
    this.unbuilt.set(false);
    this.held.set(false);
    this.showLine(null);
    if (made === null) {
      this.plain.set(false);
      return;
    }
    const { toolId, tool, layouts, typed, maxPhoto, cloud } = made;
    const opened: OpenedTool = { toolId, cloud };
    // Before any tool is handed into a frame: a mark that stands in the browser's storage is of a tool whose script stopped the wallet, and goes onto this device's list. A tool that is on the list with the script that it has is not handed into a frame with it: the sentence and its button stand in the frame's place, until the member opens the try-out without its script.
    stoppedScriptsLook();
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
      line: (line) => {
        if (build === this.builds) this.showLine(line);
      },
      // Nobody else is in an anoCloudTool that is being tried, and nobody changes it meanwhile.
      changed: () => undefined,
      words: () => this.t(),
      tag: () => this.lang.tag(),
    };
    const facts = cloud === null ? null : { mine: cloud.mine, me: this.session.username(), owner: cloud.owner, people: cloud.people };
    const frame = new ToolFrame(this.screen(), toolId, tool, owner, layouts, !held, facts);
    this.frame = frame;
    try {
      await frame.open();
      if (held && build === this.builds) this.showLine({ kind: 'failed', text: this.t().anotools.withoutScript(this.name()) });
    } catch {
      if (build !== this.builds) return;
      frame.close();
      this.frame = null;
      this.showLine(null);
      this.unbuilt.set(true);
    }
  }

  /** "Open without its script", under the sentence of a stopped script: the try-out is built again, with the tool's script left out. */
  protected openWithout(): void {
    this.plain.set(true);
    void this.build(this.maker.tool());
  }

  /** Says what a press did or is doing, or nothing more with null. A sentence that says what was done goes away by itself, unless a note stands under it. */
  private showLine(line: ToolLine | null): void {
    clearTimeout(this.lineTimer);
    this.line.set(line);
    if (line?.kind === 'done' && !line.note) this.lineTimer = setTimeout(() => this.line.set(null), DONE_LINE_MS);
  }

  /** True when the reader is within FOLLOW_PX of the thread's bottom, or the thread is not drawn. */
  private nearBottom(): boolean {
    const el = this.threadBox()?.nativeElement;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight <= FOLLOW_PX;
  }

  private scrollToBottom(): void {
    afterNextRender(
      () => {
        const el = this.threadBox()?.nativeElement;
        if (el) el.scrollTop = el.scrollHeight;
      },
      { injector: this.injector },
    );
  }
}
