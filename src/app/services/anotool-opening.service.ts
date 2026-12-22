import { ApplicationRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { CanActivateFn, CanDeactivateFn, NavigationCancel, NavigationEnd, NavigationError, NavigationSkipped, Router } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { AnoCloudToolInvite, AnoToolItem } from './masterpod-api.service';
import { SessionService } from './session.service';

/** The address of the anoTools screen, from which a tool opens and into which it closes. */
const TOOLS_URL = '/anopod/tools';

/** How long a tool takes to grow out of its icon, and to shrink back into it. */
const OPEN_MS = 420;
const CLOSE_MS = 360;

/** Safari up to iOS 18 leaves what stands in a frame out of its picture of a page. A later one knows this property. */
const DRAWS_FRAMES = CSS.supports('anchor-name', '--a');

/** How long the shell's top bar takes no tap after a tool has closed: two quick taps are less than this apart. */
const SETTLING_MS = 500;

/** The corners of a tool's square on the anoTools screen, in pixels. */
const SQUARE_RADIUS = 16;

/** What the anoTools screen had on it: its tools, its invitations, and how far it was scrolled. */
export interface ToolsShown {
  tools: AnoToolItem[];
  invites: AnoCloudToolInvite[];
  scrolled: number;
}

/**
 * The way from the anoTools screen (pages/anotools.page.ts) into a tool
 * (pages/anotool.page.ts) and back. A tool fills the whole screen and
 * opens as an app of the phone does: its page grows out of its icon, and
 * the icon flies to the middle of the screen. However it is left for the
 * anoTools screen, by X, by the phone's own step back or after it was
 * deleted, it shrinks back into its icon.
 *
 * The browser draws both from pictures of the two pages (a view
 * transition). The two guards at this file's end, which stand at the
 * route of one tool and at no other, hold the router until the browser
 * has its picture of the page that is left. Where a browser has no view
 * transitions, where the person's phone is set to less motion, and where
 * the phone has drawn the step back itself, as Safari does for a swipe,
 * one page follows the other with nothing in between.
 *
 * `whole` is true while a tool is on the screen: the shell (app.ts) then
 * shows neither its top bar nor its menu, and the wallet's page asks for
 * the whole screen of the phone (viewport-fit). Only to such a page does
 * a phone say how much room its camera and the line at its lower edge
 * need (env(safe-area-inset-...)). The page of a video call
 * (pages/call.page.ts) sets `whole` too, for as long as the person is in
 * the call, and so do the streamer's page of a live stream
 * (pages/go-live.page.ts), while the live stream runs, and the
 * whole-screen view of a live picture
 * (components/live-post.component.ts). And the lists of the anoTools
 * screen are kept here, in the page's memory, until the session ends:
 * so that screen stands again at once when a tool closes, with the icon
 * into which the tool shrinks, and reads its lists anew behind it.
 */
@Injectable({ providedIn: 'root' })
export class AnoToolOpeningService {
  private readonly app = inject(ApplicationRef);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);

  /** A tool has the whole screen, or a video call has (pages/call.page.ts sets it), or a live stream has (pages/go-live.page.ts and components/live-post.component.ts set it). */
  readonly whole = signal(false);
  /** The page has the whole screen of the phone, with the parts under its clock and its line. It follows `whole` once the motion has ended. */
  readonly covers = signal(false);
  /** A tool has closed this moment, and the shell's top bar takes no tap yet. Its "Lock" stands where the X was, and the second of two quick taps on the X would press it. */
  readonly settling = signal(false);
  /** The opening picture stands over the tool once more: the browser is about to draw the way out, and would draw an empty page in the tool's place (DRAWS_FRAMES). */
  readonly veiled = signal(false);
  /** The pod whose lists are kept, and what its anoTools screen showed last. */
  private pod: string | null = null;
  private shown: ToolsShown | null = null;
  /** The browser drew the last step back itself. */
  private drawn = false;
  /** Ends with the motion that is under way. */
  private moving: Promise<unknown> = Promise.resolve();

  constructor() {
    // The session ended, or another pod unlocked in this tab: nothing of the pod before stays here.
    effect(() => {
      const pod = this.session.anopodId();
      untracked(() => {
        if (pod !== this.pod) this.shown = null;
        this.pod = pod;
      });
    });
    const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const plain = viewport?.content ?? '';
    let open = false;
    effect((onCleanup) => {
      const whole = this.whole();
      this.settling.set(open && !whole);
      open = whole;
      const settled = setTimeout(() => this.settling.set(false), SETTLING_MS);
      onCleanup(() => clearTimeout(settled));
      // After the motion, the one into a tool and the one out of it: the page gets another size with it, and a motion that is under way would break off.
      void this.moving.then(() => {
        if (whole !== untracked(this.whole)) return;
        this.covers.set(whole);
        if (viewport !== null) viewport.content = whole ? `${plain}, viewport-fit=cover` : plain;
        // A tool is pulled beyond its end without the whole screen moving along.
        document.documentElement.style.overscrollBehavior = whole ? 'none' : '';
      });
    });
    addEventListener('popstate', (event) => {
      this.drawn = (event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true;
    });
  }

  /** Keeps what the anoTools screen shows. */
  keep(shown: ToolsShown): void {
    if (this.session.anopodId() !== null) this.shown = shown;
  }

  /** What the anoTools screen showed last; null when nothing is kept. */
  kept(): ToolsShown | null {
    return this.session.anopodId() === this.pod ? this.shown : null;
  }

  /** The tool `toolId` as the anoTools screen showed it last: its title, its icon and its colour are known before the tool itself is read. */
  item(toolId: string): AnoToolItem | null {
    return this.kept()?.tools.find((tool) => tool.toolId === toolId) ?? null;
  }

  /** Takes a tool out of what is kept: it was deleted, or the person is no longer in it. */
  forget(toolId: string): void {
    if (this.shown !== null) this.shown = { ...this.shown, tools: this.shown.tools.filter((tool) => tool.toolId !== toolId) };
  }

  /** The guard of the way into a tool. */
  opens(toolId: string | null): Promise<boolean> | true {
    return this.router.url === TOOLS_URL && this.square(toolId) !== null ? this.draw('opening', toolId) : true;
  }

  /** The guard of the way out of a tool to the page `to`. */
  closes(toolId: string | null, to: string): Promise<boolean> | true {
    return to === TOOLS_URL ? this.draw('closing', toolId) : true;
  }

  /** The square of a tool's icon on the anoTools screen; null while it is not there. */
  private square(toolId: string | null): HTMLElement | null {
    return toolId === null ? null : document.querySelector<HTMLElement>(`[data-tool="${CSS.escape(toolId)}"] .square`);
  }

  /** Draws the way between the two pages. The promise lets the router go on once the browser has its picture of the page that is left. */
  private draw(way: 'opening' | 'closing', toolId: string | null): Promise<boolean> | true {
    const byPhone = this.drawn && this.router.getCurrentNavigation()?.trigger === 'popstate';
    if (byPhone || typeof document.startViewTransition !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    if (way === 'closing' && !DRAWS_FRAMES) {
      this.veiled.set(true);
      this.app.tick();
    }
    return new Promise((go) => {
      const root = document.documentElement;
      const before = way === 'opening' ? (this.square(toolId)?.getBoundingClientRect() ?? null) : null;
      // The icon on the anoTools screen and the one on the opening picture are one for the browser: it flies from the one to the other.
      let icon: HTMLElement | null = null;
      const name = () => {
        icon = this.square(toolId)?.querySelector('mat-icon') ?? null;
        icon?.style.setProperty('view-transition-name', 'anotool-icon');
      };
      if (way === 'opening') name();
      // A mark at the page's upper edge. The browser's picture can begin above the page: Chrome on Android has the room of its address bar in it.
      const edge = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'position:absolute;top:0;left:0;width:1px;height:1px;pointer-events:none;view-transition-name:anotool-edge' }));
      const ended = firstValueFrom(this.router.events.pipe(filter((event) => event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError || event instanceof NavigationSkipped)));
      root.classList.add('anotool-motion', `anotool-${way}`);
      let motion: Animation | null = null;
      const transition = document.startViewTransition(async () => {
        go(true);
        await ended;
        this.app.tick();
        if (this.veiled()) name();
      });
      transition.ready
        .then(() => {
          const [width, height] = [innerWidth, innerHeight];
          const square = before ?? this.square(toolId)?.getBoundingClientRect() ?? null;
          // Without its icon on the screen a tool goes in the middle of it.
          const spot = square !== null && square.bottom > 0 && square.top < height ? square : new DOMRect(width * 0.4, height * 0.45, width * 0.2, width * 0.2);
          const size = spot.width / width;
          const drawn = (name: string) => getComputedStyle(root, `::view-transition-group(${name})`);
          const above = new DOMMatrix(drawn('anotool-edge').transform).f - edge.getBoundingClientRect().top;
          const below = Math.max(0, parseFloat(drawn('root').height) - above - width);
          const small = { transform: `translate(${spot.left}px, ${spot.top + above * (1 - size)}px) scale(${size})`, clipPath: `inset(${above}px 0px ${below}px 0px round ${SQUARE_RADIUS / size}px)` };
          const large = { transform: 'translate(0px, 0px) scale(1)', clipPath: `inset(${above}px 0px 0px 0px round 0px)` };
          if (way === 'opening') motion = root.animate([small, large], { pseudoElement: '::view-transition-new(root)', duration: OPEN_MS, easing: 'cubic-bezier(.3,.7,.1,1)', fill: 'both' });
          else motion = root.animate([{ ...large, opacity: 1 }, { opacity: 1, offset: 0.55 }, { ...small, opacity: 0 }], { pseudoElement: '::view-transition-old(root)', duration: CLOSE_MS, easing: 'cubic-bezier(.35,.1,.2,1)', fill: 'both' });
        })
        .catch(() => undefined);
      transition.updateCallbackDone.catch(() => undefined);
      this.moving = transition.finished
        .catch(() => undefined)
        .then(() => {
          root.classList.remove('anotool-motion', `anotool-${way}`);
          // A motion that has ended still holds its last picture, and would hold it in the next motion too.
          motion?.cancel();
          edge.remove();
          this.veiled.set(false);
          icon?.style.removeProperty('view-transition-name');
        });
    });
  }
}

/** The guards of the route of one tool (app.routes.ts): the way in, and the way out. */
export const opensTool: CanActivateFn = (route) => inject(AnoToolOpeningService).opens(route.paramMap.get('toolId'));
export const closesTool: CanDeactivateFn<unknown> = (_page, route, _state, next) => inject(AnoToolOpeningService).closes(route.paramMap.get('toolId'), next.url);
