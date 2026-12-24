import { Component, DestroyRef, ElementRef, afterNextRender, afterRenderEffect, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { FrameColours, ToolFrame, ToolLine, ToolScreen } from '../anotool-frame';
import { AnoToolOpeningService } from '../services/anotool-opening.service';
import { toolColour, toolIcon, toolIconDark } from '../services/anotools.service';
import { LanguageService } from '../services/language.service';

/** One entry of the pill's menu. */
export interface ScreenEntry {
  label: string;
  run: () => void;
}

/** A sentence that stands under the pill until it is tapped away. One with a button of its own (`button`) stands until that is tapped, before any sentence of a press. */
export interface ScreenNotice {
  text: string;
  button?: string;
}

// The room at the lower edge of the screen is asked for (styles, `covers`) only once the tool has grown: at the first question for it Chrome on Android lays the page out anew, and the motion would break off.

/** How long the opening picture stays at the least: as long as the tool grows, and with a sentence on it long enough to read that. */
const PICTURE_MS = 500;
const PICTURE_WITH_WORDS_MS = 1500;
/** How long the picture takes to fade. */
const FADE_MS = 260;
/** When the strips above and below the page take the tool's colour: when the tool has grown to them. */
const GROWN_MS = 300;
/** The longest text, in characters, that comes out of the pill itself. A longer one stands under it. */
const PILL_TEXT_MAX = 22;
/** A part of the window's height that is gone beyond this while somebody types is the phone's keyboard. */
const KEYBOARD_MIN_PX = 120;
/** The bars from which Safari from iOS 26 on takes the colours of the strips above and below a page: their height; whether this is such a Safari, which alone knows both properties; and whether the wallet stands in a tab. Opened from the Home Screen it has a strip above it, behind the clock, and none below it. */
const BAR_PX = 6;
const BY_BARS = CSS.supports('-webkit-touch-callout', 'none') && CSS.supports('anchor-name', '--a');
const IN_TAB = !matchMedia('(display-mode: standalone)').matches;
/** The height of the pill with the room around it, and the room that is left free beside it. */
const PILL_PX = 50;
const PILL_ROOM_PX = 6;

/**
 * The whole screen of an anoTool. The tool's page fills it, and the
 * wallet's own part of it is one small pill in the top right corner. Two
 * pages use it: the page of one tool (anotool.page), and the tool maker
 * for the tool that is being tried (tool-maker.page).
 *
 * THE PILL stands over the frame, so nothing of a tool can cover it or
 * take it away. X closes the tool. The three dots open the menu, which
 * has the tool's title at its top and, where there is one, the sentence
 * `about`. `word` is a white button at the pill's beginning: "Keep" for
 * a tool that is being tried. What a press did comes out of the pill
 * too (`line`): a turning ring while it is under way, and then a short
 * sentence such as "Saved.". A longer sentence, and one with a note,
 * stands in a bubble under the pill, which a tap takes away.
 *
 * THE OPENING PICTURE covers the screen until the tool's page stands:
 * the tool's icon and title on its colour, and the sentence `words`
 * under them.
 *
 * THE PHONE. The tool's page stands in the part of the screen that the
 * phone leaves free: beside the camera of a phone on its side, and
 * above the line at the lower edge of a phone without a button. A page
 * that scrolls, and that has nothing pinned there, runs on under that
 * line, as a list does in an app. What lies around the tool's page has
 * the page's own colours. On a wide window the page is 720 pixels wide
 * and stands in the middle, the pill stands beside it, and the wheel of
 * a mouse scrolls the tool also where it turns beside it. While the
 * phone's keyboard is open the frame ends above it. Or the frame keeps
 * its height, when the tool's page scrolls: the keyboard then covers
 * the end of it, with a menu that the tool has there. The screen itself
 * never scrolls (overflow: clip): a tool that brings a part of its page
 * into sight would else have the browser move the wallet's screen too.
 *
 * The strips above and below a browser's page are the browser's. Safari
 * up to iOS 18 and Chrome take the colour that the page names for them
 * (theme-color). Safari from iOS 26 on looks for a part with position:
 * fixed at the upper and at the lower edge, at least 6 pixels high, and
 * takes its colour, and it looks again only when another element stands
 * there. For that Safari alone such bars are put in (bars), each in the
 * colour that the tool's page has at that edge.
 *
 * What the page puts between this component's tags stands in the tool's
 * place when no tool can be shown.
 */
@Component({
  selector: 'app-anotool-screen',
  imports: [MatIconModule, MatMenuModule],
  host: { '[class.off]': '!open()', '[class.covers]': 'opening.covers()', '[class.runs]': 'runs()', '[style.background-color]': 'colours()?.ground', '(wheel)': 'wheeled($event)' },
  template: `
    <div #column class="column">
      @if (lowered()) {
        <div class="above" [style.background-color]="colours()?.top"></div>
      }
      <div #place class="place" [class.lowered]="lowered()"></div>
      <div class="below" [style.background-color]="colours()?.bottom"></div>
      @if (instead()) {
        <div class="instead"><ng-content /></div>
      }
    </div>
    @if (picture() || opening.veiled()) {
      <div class="picture" [class.gone]="leaving() && !opening.veiled()" [class.dark]="dark()" [style.background-color]="paint()" [style.--middle.px]="middle()">
        <div class="drawn">
          @if (iconName(); as name) {
            <mat-icon>{{ name }}</mat-icon>
          }
        </div>
        <div class="words" [class.off]="opening.veiled()">
          <b>{{ title() }}</b>
          @if (words(); as text) {
            <p>{{ text }}</p>
          }
          <span class="late"><i class="ring"></i></span>
        </div>
      </div>
    }
    @if (bubble(); as now) {
      <button type="button" class="bubble" (click)="closedBubble.set(now)"><span>{{ now.text }}@if (now.note) {<small>{{ now.note }}</small>}</span><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7l-10 10" /></svg></button>
    } @else if (notice(); as now) {
      <div class="bubble"><span>{{ now.text }}</span><button type="button" (click)="noticed.emit()">{{ now.button ?? t().anotools.close }}</button></div>
    }
    <div class="pill">
      @if (line()?.kind === 'working') {
        <i class="ring"></i>
      }
      @if (short(); as text) {
        <span class="said">{{ text }}</span>
      } @else if (word(); as text) {
        <button type="button" class="word" (click)="chosen.emit()" [disabled]="busy()" [attr.aria-label]="hint()"><span>{{ text }}</span></button>
      }
      <div #standing class="standing">
        @if (entries().length > 0) {
          <button type="button" (click)="anchor.openMenu()" [attr.aria-label]="t().anotools.more"><svg viewBox="0 0 24 24" class="full"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg></button>
          <span class="between"></span>
        }
        <button type="button" class="close" (click)="closed.emit()" [attr.aria-label]="t().anotools.close"><svg viewBox="0 0 24 24"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></svg></button>
      </div>
      <span class="anchor" #anchor="matMenuTrigger" [matMenuTriggerFor]="menu"></span>
    </div>
    <p class="spoken" role="status">{{ spoken() }}</p>
    <mat-menu #menu="matMenu" class="anotool-menu" xPosition="before">
      <div class="menu-head" (click)="$event.stopPropagation()">
        <b>{{ title() }}</b>
        @if (about(); as text) {
          <p>{{ text }}</p>
        }
      </div>
      @for (entry of entries(); track entry.label) {
        <button mat-menu-item type="button" [disabled]="busy()" (click)="entry.run()">{{ entry.label }}</button>
      }
    </mat-menu>
  `,
  styles: `
    :host { position: absolute; inset: 0; z-index: 3; box-sizing: border-box; overflow: clip; padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) 0 env(safe-area-inset-left, 0px); background-color: var(--mat-sys-surface); }
    :host(.covers) { --foot: env(safe-area-inset-bottom, 0px); }
    :host(.covers:not(.typing):not(.runs)) { padding-bottom: var(--foot); }
    :host(.off) { visibility: hidden; pointer-events: none; }
    .column { position: relative; height: 100%; max-width: 720px; margin: 0 auto; transition: height 0.25s cubic-bezier(0.38, 0.7, 0.125, 1); }
    .place { height: 100%; }
    .place.lowered { box-sizing: border-box; padding-top: 50px; }
    .above { position: absolute; top: 0; left: 0; right: 0; height: 50px; }
    .below { position: absolute; top: 100%; left: 0; right: 0; height: 100vh; }
    .instead { position: absolute; inset: 0; overflow: auto; padding: 64px 16px 16px; background: var(--mat-sys-surface); }
    .picture { position: absolute; inset: 0; z-index: 2; display: grid; grid-template-rows: calc(env(safe-area-inset-top, 0px) + var(--middle)) 1fr; justify-items: center; gap: 16px; padding: 0 24px 24px; color: #fff; text-align: center; transition: opacity 0.26s; }
    .picture.dark { color: #1c1b1f; }
    .picture.gone { opacity: 0; pointer-events: none; }
    .picture mat-icon { width: 72px; height: 72px; font-size: 72px; view-transition-name: anotool-icon; }
    .drawn { align-self: end; }
    .words { display: grid; justify-items: center; align-content: start; gap: 12px; animation: fade 0.22s 0.2s both; }
    .words.off { display: none; }
    .picture b { font-size: 22px; font-weight: 500; overflow-wrap: anywhere; }
    .picture p { margin: 0; max-width: 300px; font-size: 15px; line-height: 1.45; }
    .pill { position: absolute; z-index: 4; top: env(safe-area-inset-top, 0px); right: env(safe-area-inset-right, 0px); display: flex; align-items: center; height: 50px; padding-left: 8px; color: #fff; pointer-events: none; }
    .pill::before { content: ''; position: absolute; inset: 8px; border-radius: 17px; background: rgba(28, 27, 31, 0.62); -webkit-backdrop-filter: blur(14px) saturate(1.6); backdrop-filter: blur(14px) saturate(1.6); box-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.28), 0 2px 10px rgba(0, 0, 0, 0.18); }
    .standing { position: relative; display: flex; align-items: center; }
    .pill button { position: relative; flex: none; display: flex; align-items: center; justify-content: center; min-width: 42px; height: 50px; padding: 0; border: 0; background: none; color: inherit; font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; pointer-events: auto; -webkit-tap-highlight-color: transparent; }
    .pill .close { padding-right: 8px; }
    .pill button:active svg { opacity: 0.5; }
    .pill button:focus-visible { outline: 2px solid #fff; outline-offset: -12px; border-radius: 24px; }
    svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; }
    svg.full { fill: currentColor; stroke: none; }
    .pill .word { padding: 0 0 0 4px; animation: come 0.3s cubic-bezier(0.2, 0.9, 0.3, 1); }
    .word span { display: flex; align-items: center; height: 26px; padding: 0 12px; border-radius: 13px; background: #fff; color: #1c1b1f; white-space: nowrap; }
    .word:active span { background: #ddd; }
    .word:disabled span { opacity: 0.6; }
    .between { width: 1px; height: 16px; background: rgba(255, 255, 255, 0.3); }
    .anchor { position: absolute; top: 50px; right: 8px; width: 1px; height: 0; }
    .said { position: relative; padding-left: 14px; overflow: hidden; white-space: nowrap; font-size: 14px; font-weight: 500; animation: come 0.3s cubic-bezier(0.2, 0.9, 0.3, 1); }
    .ring { display: block; position: relative; flex: none; width: 16px; height: 16px; box-sizing: border-box; border-radius: 50%; border: 2px solid currentColor; border-top-color: transparent; opacity: 0.85; animation: turn 0.7s linear infinite; }
    .pill .ring { margin-left: 12px; animation: turn 0.7s linear infinite, wide 0.2s 0.3s backwards; }
    .late { margin-top: 12px; animation: fade 0.3s 1.8s backwards; }
    .bubble { position: absolute; z-index: 4; top: calc(env(safe-area-inset-top, 0px) + 50px); right: calc(env(safe-area-inset-right, 0px) + 8px); display: flex; align-items: center; gap: 10px; box-sizing: border-box; max-width: min(340px, calc(100% - 16px)); max-height: calc(100% - 66px); overflow: auto; padding: 12px 14px; border: 0; border-radius: 16px; background: rgba(28, 27, 31, 0.94); color: #fff; font: inherit; font-size: 14px; line-height: 1.4; text-align: left; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.25); overflow-wrap: anywhere; }
    .bubble svg { flex: none; width: 18px; height: 18px; opacity: 0.7; }
    .bubble small { display: block; margin-top: 6px; font-size: 13px; white-space: pre-wrap; }
    .bubble button { flex: none; height: 30px; padding: 0 12px; border: 0; border-radius: 15px; background: #fff; color: #1c1b1f; font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; }
    .spoken { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .menu-head { padding: 8px 12px 12px; border-bottom: 1px solid var(--mat-sys-outline-variant); color: var(--mat-sys-on-surface); }
    .menu-head b { font-weight: 500; overflow-wrap: anywhere; }
    .menu-head p { margin: 4px 0 0; font-size: 13px; line-height: 1.4; color: var(--mat-sys-on-surface-variant); }
    @keyframes come { from { max-width: 0; opacity: 0; } to { max-width: 240px; opacity: 1; } }
    @keyframes fade { from { opacity: 0; } }
    @keyframes turn { to { transform: rotate(1turn); } }
    @keyframes wide { from { width: 0; margin-left: 0; border-width: 0; opacity: 0; } }
  `,
})
export class AnoToolScreenComponent implements ToolScreen {
  /** The screen is open. While it is not, the tool stands behind it, built and out of sight. */
  readonly open = input(true);
  readonly title = input('');
  /** The tool's icon and colour by their names; null until they are known. */
  readonly icon = input<string | null>(null);
  readonly colour = input<string | null>(null);
  /** A sentence about the tool, at the top of the menu. */
  readonly about = input<string | null>(null);
  /** The sentence on the opening picture. */
  readonly words = input<string | null>(null);
  readonly entries = input<ScreenEntry[]>([]);
  /** The white button in the pill, and what a person hears of it who has the screen read out. */
  readonly word = input<string | null>(null);
  readonly hint = input<string | null>(null);
  readonly notice = input<ScreenNotice | null>(null);
  /** What a press did, or is doing. */
  readonly line = input<ToolLine | null>(null);
  /** The page shows something in the tool's place. */
  readonly instead = input(false);
  /** The menu's entries and the white button are off. */
  readonly busy = input(false);
  /** X. */
  readonly closed = output<void>();
  /** The white button. */
  readonly chosen = output<void>();
  /** The button of `notice`. */
  readonly noticed = output<void>();

  protected readonly t = inject(LanguageService).words;
  protected readonly opening = inject(AnoToolOpeningService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly column = viewChild.required<ElementRef<HTMLElement>>('column');
  private readonly placeBox = viewChild.required<ElementRef<HTMLElement>>('place');
  private readonly standing = viewChild.required<ElementRef<HTMLElement>>('standing');
  private readonly menu = viewChild('anchor', { read: MatMenuTrigger });
  /** The pill has a menu now. */
  private readonly hasMenu = computed(() => this.open() && this.entries().length > 0);

  /** The opening picture is on the screen, and it is fading out. */
  protected readonly picture = signal(false);
  protected readonly leaving = signal(false);
  /** Where the icon stands on that picture, from the upper edge of the free part of the screen. It is worked out once: the page gets the parts of the screen under the phone's clock and line only after the tool has grown, and the icon stays where it is. */
  protected readonly middle = signal(0);
  /** The tool has grown to the edges of the screen. */
  private readonly grown = signal(false);
  /** The tool's page stands in the frame. */
  private readonly standsNow = signal(false);
  /** The colours of that page, as the frame told them. */
  private readonly own = signal<FrameColours | null>(null);
  /** The frame begins under the pill. */
  protected readonly lowered = signal(false);
  /** The tool's page runs on under the line at the phone's lower edge. */
  protected readonly runs = signal(false);
  /** The sentence that was tapped away. */
  protected readonly closedBubble = signal<unknown>(null);

  /** The wallet's icons are letters of a font. Before that has come, the opening picture has no icon. */
  private readonly font = signal(false);
  protected readonly iconName = computed(() => (this.font() ? toolIcon(this.icon() ?? '') : null));
  protected readonly paint = computed(() => {
    const colour = this.colour();
    return colour === null ? 'var(--mat-sys-surface)' : toolColour(colour);
  });
  protected readonly dark = computed(() => {
    const colour = this.colour();
    return colour === null || toolIconDark(colour);
  });
  /** The colours around the tool's page: the opening picture's, then the page's own, and the wallet's while something stands in the tool's place. */
  protected readonly colours = computed<FrameColours | null>(() => {
    const colour = this.colour();
    if (!this.grown() || this.instead()) return null;
    if (!this.picture() || this.leaving()) return this.own();
    const paint = colour === null ? null : toolColour(colour);
    return paint === null ? null : { ground: paint, top: paint, bottom: paint };
  });
  /** The text that comes out of the pill itself. */
  protected readonly short = computed(() => {
    const line = this.line();
    return line !== null && line.kind !== 'failed' && !!line.text && line.text.length <= PILL_TEXT_MAX && !(line.kind === 'done' && line.note) ? line.text : null;
  });
  private readonly long = computed(() => {
    const line = this.line();
    return line === null || !line.text || this.short() !== null ? null : { text: line.text, note: line.kind === 'done' ? (line.note ?? null) : null };
  });
  protected readonly bubble = computed(() => {
    const long = this.long();
    return long === this.closedBubble() || this.notice()?.button ? null : long;
  });
  /** What a person hears who has the screen read out. */
  protected readonly spoken = computed(() => {
    const line = this.line();
    return line === null ? (this.notice()?.text ?? '') : line.kind === 'working' ? (line.text ?? this.t().anotools.working) : `${line.text} ${line.kind === 'done' ? (line.note ?? '') : ''}`;
  });

  /** The frame with the tool's page: the ToolFrame of a tool that Joy made (anotool-frame.ts), or the StoreFrame of a tool that was added from the anoStore (anostore-frame.ts). The screen asks two things of either: to hear how much room there is, and that the wheel of a mouse turned beside it. */
  private frame: Pick<ToolFrame, 'room' | 'wheel'> | null = null;
  /** Somebody types in it. */
  private types: { keeps: boolean } | null = null;
  private since = 0;

  constructor() {
    const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const was = theme?.content ?? '';
    // The screen opens, and closes again with the page or with the try-out.
    effect((onCleanup) => {
      if (!this.open()) return;
      untracked(() => {
        this.opening.whole.set(true);
        this.since = performance.now();
        this.font.set(document.fonts.check('24px "Material Symbols Outlined"'));
        this.leaving.set(false);
        this.middle.set(Math.round(innerHeight * 0.45));
        this.picture.set(true);
        this.grown.set(false);
      });
      const grow = setTimeout(() => this.grown.set(true), GROWN_MS);
      onCleanup(() => {
        clearTimeout(grow);
        this.opening.whole.set(false);
      });
    });
    // The opening picture goes when the tool's page stands, or when something else stands in its place, and not before it was seen.
    effect((onCleanup) => {
      const [open, ready, words] = [this.open(), this.standsNow() || this.instead(), this.words() !== null];
      if (!open) return;
      if (!ready) {
        this.leaving.set(false);
        this.picture.set(true);
        return;
      }
      let timer = setTimeout(
        () => {
          this.leaving.set(true);
          timer = setTimeout(() => this.picture.set(false), FADE_MS);
        },
        Math.max(0, this.since + (words ? PICTURE_WITH_WORDS_MS : PICTURE_MS) - performance.now()),
      );
      onCleanup(() => clearTimeout(timer));
    });
    // The menu closes with the screen, and when nothing is left in it.
    effect(() => {
      if (!this.hasMenu()) untracked(() => this.menu()?.closeMenu());
    });
    // The strips above and below the browser's page.
    effect((onCleanup) => {
      const colours = this.open() ? this.colours() : null;
      if (colours === null) return;
      document.body.style.backgroundColor = colours.ground;
      if (theme) theme.content = colours.top;
      const bars = BY_BARS ? [`top:0;background:${colours.top}`, ...(IN_TAB ? [`bottom:var(--keyboard,0px);background:${colours.bottom}`] : [])].map((at) => Object.assign(document.createElement('div'), { style: `position:fixed;z-index:1;left:env(safe-area-inset-left,0px);right:env(safe-area-inset-right,0px);max-width:720px;height:${BAR_PX}px;margin:0 auto;pointer-events:none;${at}` })) : [];
      this.host.append(...bars);
      onCleanup(() => {
        for (const bar of bars) bar.remove();
        document.body.style.backgroundColor = '';
        if (theme) theme.content = was;
      });
    });
    // The line at the phone's lower edge is heard of only after the motion, and where the frame ends depends on it.
    afterRenderEffect(() => {
      this.opening.covers();
      this.runs();
      untracked(() => this.fit());
    });
    const fit = () => this.fit();
    const view = window.visualViewport;
    const watcher = new ResizeObserver(fit);
    afterNextRender(() => {
      watcher.observe(this.standing().nativeElement);
      watcher.observe(this.place());
    });
    window.addEventListener('resize', fit);
    view?.addEventListener('resize', fit);
    view?.addEventListener('scroll', fit);
    inject(DestroyRef).onDestroy(() => {
      watcher.disconnect();
      window.removeEventListener('resize', fit);
      view?.removeEventListener('resize', fit);
      view?.removeEventListener('scroll', fit);
    });
  }

  place(): HTMLElement {
    return this.placeBox().nativeElement;
  }

  holds(frame: Pick<ToolFrame, 'room' | 'wheel'> | null): void {
    this.frame = frame;
    this.types = null;
    this.standsNow.set(false);
    this.own.set(null);
    this.lowered.set(false);
    this.runs.set(false);
    if (frame !== null) this.fit();
  }

  stands(): void {
    this.standsNow.set(true);
  }

  coloured(colours: FrameColours): void {
    this.own.set(colours);
  }

  typing(typing: { keeps: boolean } | null): void {
    this.types = typing;
    this.fit();
  }

  cornerTaken(): void {
    this.lowered.set(true);
  }

  runsOn(runs: boolean): void {
    this.runs.set(runs);
  }

  /** The wheel of a mouse turned over the tool's colour beside its page, or over the pill: the frame itself hears only of what happens over it. */
  protected wheeled(event: WheelEvent): void {
    // Some browsers count in lines.
    if (!event.ctrlKey) this.frame?.wheel(event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1));
  }

  /** Fits the screen to the phone's keyboard, and tells the frame what stands over it. */
  private fit(): void {
    const view = window.visualViewport;
    const full = document.documentElement.clientHeight;
    // A page that the person has made larger with two fingers shows less of itself too: that is no keyboard.
    const covered = view === null || view.scale > 1.05 ? 0 : Math.max(0, Math.round(full - view.height));
    const open = this.types !== null && covered > KEYBOARD_MIN_PX;
    const ends = open && this.types?.keeps === false;
    this.host.classList.toggle('typing', open);
    this.host.style.setProperty('--keyboard', ends ? `${covered}px` : '0px');
    this.column().nativeElement.style.height = ends ? `${full - covered}px` : '';
    // Safari moves the page up when the keyboard opens: the screen follows, so that the pill stays in sight.
    this.host.style.transform = open && view !== null && view.offsetTop > 0 ? `translateY(${view.offsetTop}px)` : '';
    if (this.frame === null) return;
    const frame = this.place().getBoundingClientRect();
    const pill = this.standing().nativeElement.getBoundingClientRect();
    const width = Math.ceil(Math.max(0, frame.right - pill.left + PILL_ROOM_PX));
    if (width <= PILL_ROOM_PX) this.lowered.set(false);
    const foot = this.runs() && !open ? Math.round(parseFloat(getComputedStyle(this.host).getPropertyValue('--foot'))) || 0 : 0;
    this.frame.room({ covered: open && !ends ? covered : 0, foot, corner: width <= PILL_ROOM_PX || this.lowered() ? { width: 0, height: 0 } : { width, height: PILL_PX } });
  }
}
