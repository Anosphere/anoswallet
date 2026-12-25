import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Location } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { Router } from '@angular/router';
import type { Track } from 'livekit-client';
import { map } from 'rxjs';
import { CallChatComponent } from '../components/call-chat.component';
import { CallTileComponent } from '../components/call-tile.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { AnoToolOpeningService } from '../services/anotool-opening.service';
import { CallPerson, CallService } from '../services/call.service';
import { ChatService } from '../services/chat.service';
import { LanguageService } from '../services/language.service';
import { SessionService } from '../services/session.service';
import { keyboardUp, seenBox } from '../visual-viewport';

/** How many people one page of the call's screen shows: on a phone, and on a wider screen. */
const PEOPLE_ON_A_PHONE = 6;
const PEOPLE_ON_A_WIDE_SCREEN = 16;

/** The key of the shared screen among the pictures of the call's screen; every other picture's key is its person's pod id. */
const SCREEN = 'screen';

/** One picture of the call's screen while one of them is large: a person, this person's own picture, or the shared screen. */
interface Picture {
  /** The person's pod id, or SCREEN for the shared screen. */
  key: string;
  anopodId: string;
  username: string | null;
  /** The words in the place of the username: "You", and whose screen it is. */
  label: string | null;
  track: Track | null;
  /** True for the shared screen, which is drawn whole and has no microphone. */
  screen: boolean;
  micOn: boolean;
  speaking: boolean;
  mirror: boolean;
  /** The other person whose picture it is, for the menu of the person in charge; null for this person's own picture and for the shared screen. */
  person: CallPerson | null;
}

/**
 * The page of a video call in a chat (the plan is
 * forclaude/video-chat-plan-1.md), at /call/<the chat's id>. A call is
 * one session of video chat in a chat with one person or in a group chat.
 *
 * It opens as the page before the call: the person's own picture, a
 * switch for the microphone, a switch for the camera, and one button,
 * "Start call", or "Join call" when the chat list shows a call running in
 * that chat. Until that button is tapped nothing is sent to the masterpod
 * or to the media server, and nobody is told. A phone that gave neither
 * camera nor microphone gets the sentence that the person can join and
 * only watch and listen.
 *
 * In the call the page has the whole screen of the phone, as an anoTool
 * has: the shell shows neither its top bar nor its menu. A page of the
 * screen holds 6 people on a phone and 16 on a wider screen, and a swipe
 * shows the next. A person keeps their place; one who starts to speak
 * and is not on the first page takes the place of the person there who
 * spoke longest ago. A person whose camera is off is shown as their
 * selfie with their username, and the tile of the person who is speaking
 * has a coloured border. Everybody is heard all the time. At the lower
 * edge are the microphone, the camera, on a device with more than one
 * camera the switch between the front and the back camera, and the red
 * button that leaves the call and goes back to the chat. While the
 * connection is cut the screen says "Reconnecting…"; when it does not
 * come back, "The call was lost", with "Join again".
 *
 * The call's screen has four things more (the plan is
 * forclaude/call-and-live-additions-plan-1.md). A person at a computer
 * shares a screen with the button "Share screen", and stops with the
 * same button. While a screen
 * is shared, every device shows it large and whole, with the people's
 * pictures small in a row under it on a screen that is higher than wide,
 * and in a column beside it on one that is wider than high. A tap on a
 * person's picture shows that person large and the shared screen small
 * among the pictures; a tap on the small shared screen, or on the large
 * person, shows the shared screen large again. With no shared screen a
 * tap on a person shows that person large in the same way, and a tap on
 * the large picture brings the pictures of equal size back. The person
 * in charge of the call, who started it, has a button with three dots on
 * each other person's picture, whose menu takes that person out of the
 * call or turns their microphone off, and a choice behind the red
 * button: leave, or end the call for everybody. A chat with one person
 * has neither. The button "Chat" opens the chat panel
 * (components/call-chat.component.ts): the chat's newest messages and a
 * box for a text, in the lower half of a screen that is higher than
 * wide and in a column at the right of one that is wider than high.
 * While it is open the screen ends where a phone's keyboard begins. A
 * person who was taken out reads on the page before the call that they
 * were.
 *
 * In an event room, the chat room of the people who are coming to an
 * event (the plan is forclaude/events-plan-1.md), the page before the
 * call is the event's. Only the event's creator has the button that
 * starts a call there, which reads "Begin the event", and "Begin again"
 * once the event is over; everybody else has "Join call" while the call
 * runs, and reads who can begin the event while it does not. A person
 * who joins has the microphone switched off on that page, with one line
 * that says so, and joins that way; the creator joins with it on. The
 * creator is the person in charge of the call, with the menu on each
 * other person and the choice behind the red button, as in a group
 * chat.
 *
 * Leaving the page leaves the call: the red button, the browser's Back,
 * closing the wallet or loading it again, and the end of the session.
 * The page does not stay in the browser's history behind the chat: the
 * red button and the arrow step back to the chat that the page was
 * opened from, or put the chat in this page's place, so that a Back in
 * the chat never opens this page and turns the camera on.
 */
@Component({
  selector: 'app-call-page',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, CallTileComponent, CallChatComponent],
  template: `
    @if (onStage()) {
      <div class="stage" [class.chat]="call.chatOpen()" [class.typing]="typing()" [style.top.px]="box()?.top" [style.height.px]="box()?.height" [style.bottom]="box() ? 'auto' : null">
        <div class="scene">
          @if (call.phase() === 'lost') {
            <div class="middle">
              <p class="big">{{ t().call.lost }}</p>
              <button mat-flat-button type="button" (click)="enter()">{{ t().call.joinAgain }}</button>
              <button mat-button type="button" class="light" (click)="toChat()">{{ t().call.back }}</button>
            </div>
          } @else {
            @if (large(); as big) {
              <div class="show">
                <app-call-tile class="main" [class.tappable]="!big.screen" [track]="big.track" [anopodId]="big.anopodId" [username]="big.username" [label]="big.label" [micOn]="big.micOn" [speaking]="big.speaking" [mirror]="big.mirror" [whole]="big.screen" [faceSize]="128" (click)="tapLarge(big)">
                  @if (big.person; as person) {
                    @if (charge()) {
                      <button mat-icon-button type="button" class="more" [matMenuTriggerFor]="personMenu" [matMenuTriggerData]="{ person: person }" (click)="$event.stopPropagation()" [attr.aria-label]="t().call.personMenu(nameOf(person))"><mat-icon>more_vert</mat-icon></button>
                    }
                  }
                </app-call-tile>
                <div class="strip">
                  @for (item of small(); track item.key) {
                    <app-call-tile class="mini" [class.screen]="item.screen" [class.tappable]="item.key !== 'me'" [track]="item.track" [anopodId]="item.anopodId" [username]="item.username" [label]="item.label" [micOn]="item.micOn" [speaking]="item.speaking" [mirror]="item.mirror" [whole]="item.screen" [faceSize]="40" (click)="pin(item.key)">
                      @if (item.person; as person) {
                        @if (charge()) {
                          <button mat-icon-button type="button" class="more" [matMenuTriggerFor]="personMenu" [matMenuTriggerData]="{ person: person }" (click)="$event.stopPropagation()" [attr.aria-label]="t().call.personMenu(nameOf(person))"><mat-icon>more_vert</mat-icon></button>
                        }
                      }
                    </app-call-tile>
                  }
                </div>
              </div>
            } @else if (call.people().length === 0) {
              <div class="alone">
                <app-call-tile class="solo" [track]="call.ownVideo()" [anopodId]="me()" [label]="t().call.you" [micOn]="call.micOn()" [speaking]="call.speaking()" [mirror]="call.front()" [faceSize]="128" />
                <p class="waiting">{{ call.phase() === 'entering' ? t().call.entering : t().call.waiting }}</p>
              </div>
            } @else {
              <div class="pages">
                @for (page of pages(); track $index) {
                  <div class="page" [style.--columns]="columns(page.length)">
                    @for (person of page; track person.anopodId) {
                      <app-call-tile class="tappable" [track]="person.video" [anopodId]="person.anopodId" [username]="person.username" [micOn]="person.micOn" [speaking]="person.speaking" (click)="pin(person.anopodId)">
                        @if (charge()) {
                          <button mat-icon-button type="button" class="more" [matMenuTriggerFor]="personMenu" [matMenuTriggerData]="{ person: person }" (click)="$event.stopPropagation()" [attr.aria-label]="t().call.personMenu(nameOf(person))"><mat-icon>more_vert</mat-icon></button>
                        }
                      </app-call-tile>
                    }
                  </div>
                }
              </div>
              <app-call-tile class="own" [track]="call.ownVideo()" [anopodId]="me()" [label]="t().call.you" [micOn]="call.micOn()" [speaking]="call.speaking()" [mirror]="call.front()" [faceSize]="48" />
            }
            @if (call.phase() === 'reconnecting') {
              <p class="banner">{{ t().call.reconnecting }}</p>
            }
            @if (noticeLine(); as line) {
              <p class="notice" role="status">{{ line }}</p>
            }
            <div class="bar" [class.tight]="tight()" [style.--n]="buttons()">
              @if (call.hasMic()) {
                <button mat-fab type="button" class="round" [class.off]="!call.micOn()" (click)="call.setMic(!call.micOn())" [attr.aria-label]="call.micOn() ? t().call.micOff : t().call.micOn">
                  <mat-icon>{{ call.micOn() ? 'mic' : 'mic_off' }}</mat-icon>
                </button>
              }
              @if (call.hasCamera()) {
                <button mat-fab type="button" class="round" [class.off]="!call.cameraOn()" (click)="call.setCamera(!call.cameraOn())" [attr.aria-label]="call.cameraOn() ? t().call.cameraOff : t().call.cameraOn">
                  <mat-icon>{{ call.cameraOn() ? 'videocam' : 'videocam_off' }}</mat-icon>
                </button>
                @if (call.twoCameras()) {
                  <button mat-fab type="button" class="round" (click)="call.switchCamera()" [disabled]="!call.cameraOn()" [attr.aria-label]="t().call.switchCamera">
                    <mat-icon>cameraswitch</mat-icon>
                  </button>
                }
              }
              @if (call.canShare) {
                <button mat-fab type="button" class="round" [class.off]="call.sharing()" (click)="share()" [disabled]="shareOff()" disabledInteractive [attr.aria-label]="shareLabel()" [attr.title]="shareLabel()">
                  <mat-icon>{{ call.sharing() ? 'stop_screen_share' : 'screen_share' }}</mat-icon>
                </button>
              }
              <button mat-fab type="button" class="round" [class.off]="call.chatOpen()" (click)="toggleChat()" [disabled]="call.phase() === 'entering'" [attr.aria-label]="call.chatOpen() ? t().call.chatClose : unread() ? t().call.chatUnread : t().call.chat" [attr.aria-expanded]="call.chatOpen()">
                <mat-icon>chat</mat-icon>
                @if (unread() && !call.chatOpen()) {
                  <span class="dot" aria-hidden="true"></span>
                }
              </button>
              @if (charge()) {
                <button mat-fab type="button" class="round leave" [matMenuTriggerFor]="leaveMenu" [attr.aria-label]="t().call.leave">
                  <mat-icon>call_end</mat-icon>
                </button>
              } @else {
                <button mat-fab type="button" class="round leave" (click)="leave()" [attr.aria-label]="t().call.leave">
                  <mat-icon>call_end</mat-icon>
                </button>
              }
            </div>
          }
        </div>
        @if (call.chatOpen()) {
          <app-call-chat class="panel" [chatRoomId]="chatRoomId()" (closed)="call.chatOpen.set(false)" />
        }
      </div>
      <mat-menu #personMenu="matMenu">
        <ng-template matMenuContent let-person="person">
          <button mat-menu-item type="button" (click)="takeOut(person)"><mat-icon>person_remove</mat-icon><span>{{ t().call.takeOut }}</span></button>
          <button mat-menu-item type="button" (click)="turnOff(person)" [disabled]="!person.micOn"><mat-icon>mic_off</mat-icon><span>{{ t().call.turnMicOff }}</span></button>
        </ng-template>
      </mat-menu>
      <mat-menu #leaveMenu="matMenu">
        <button mat-menu-item type="button" (click)="leave()"><mat-icon>call_end</mat-icon><span>{{ t().call.leave }}</span></button>
        <button mat-menu-item type="button" (click)="endForAll()"><mat-icon>cancel</mat-icon><span>{{ t().call.endForAll }}</span></button>
      </mat-menu>
    } @else {
      <section class="before">
        <header class="head">
          <button mat-icon-button type="button" (click)="toChat()" [attr.aria-label]="t().call.back"><mat-icon>arrow_back</mat-icon></button>
          <div class="texts">
            <h1>{{ t().call.title }}</h1>
            <div class="with">{{ title() }}</div>
          </div>
        </header>
        <app-call-tile class="preview" [track]="call.ownVideo()" [anopodId]="me()" [label]="t().call.you" [micOn]="call.micOn() || !call.hasMic()" [mirror]="call.front()" [faceSize]="128" />
        @if (call.asking()) {
          <p class="muted">{{ t().call.asking }}</p>
        }
        @if (call.refused()) {
          <p>{{ t().call.refused }}</p>
          <p class="muted">{{ t().call.refusedHow }}</p>
        }
        <div class="switches">
          @if (call.hasMic()) {
            <button mat-stroked-button type="button" (click)="call.setMic(!call.micOn())" [attr.aria-label]="call.micOn() ? t().call.micOff : t().call.micOn">
              <mat-icon>{{ call.micOn() ? 'mic' : 'mic_off' }}</mat-icon>
            </button>
          }
          @if (call.hasCamera()) {
            <button mat-stroked-button type="button" (click)="call.setCamera(!call.cameraOn())" [attr.aria-label]="call.cameraOn() ? t().call.cameraOff : t().call.cameraOn">
              <mat-icon>{{ call.cameraOn() ? 'videocam' : 'videocam_off' }}</mat-icon>
            </button>
          }
        </div>
        @if (said(); as text) {
          <p class="said">{{ text }}</p>
        }
        @if (quiet() && call.hasMic()) {
          <p class="muted">{{ t().events.micStartsOff }}</p>
        }
        @if (canGo()) {
          <button mat-flat-button type="button" class="go" (click)="enter()" [disabled]="call.asking()">{{ go() }}</button>
        } @else {
          <p class="said">{{ whoBegins() }}</p>
        }
      </section>
    }
  `,
  styles: `
    :host { display: block; }
    .before { max-width: 480px; margin: 0 auto; padding: 8px 16px 24px; display: flex; flex-direction: column; gap: 12px; }
    .head { display: flex; align-items: center; gap: 8px; }
    .head h1 { margin: 0; font-size: 1.25rem; font-weight: 500; line-height: 1.3; }
    .with { color: var(--mat-sys-on-surface-variant); overflow-wrap: anywhere; }
    .preview { width: 100%; aspect-ratio: 3 / 4; max-height: 50vh; }
    .switches { display: flex; justify-content: center; gap: 16px; }
    p { margin: 0; line-height: 1.4; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .said { font-weight: 500; text-align: center; }
    .go { align-self: stretch; }
    .stage { position: fixed; inset: 0; z-index: 5; display: flex; flex-direction: column; background: #111318; color: #fff; padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
    /* The pictures with the buttons under them: the whole screen, and with the chat panel open the upper half, or what is left beside the panel. */
    .scene { flex: 1 1 0; min-width: 0; min-height: 0; position: relative; display: flex; flex-direction: column; container-type: inline-size; }
    .panel { flex: 1 1 0; }
    /* While the keyboard is up the pictures keep a third of what is in sight, and the buttons under them are away. */
    .stage.typing .scene { flex-grow: 0.5; }
    .stage.typing .bar, .stage.typing .strip { display: none; }
    /* On a short phone that is held upright the open chat panel leaves the pictures little room: the small pictures give theirs to the large one. */
    @media (orientation: portrait) and (max-height: 700px) {
      .stage.chat .strip { display: none; }
    }
    @media (orientation: landscape) {
      .stage.chat { flex-direction: row; }
      .stage.chat .panel { flex: 0 0 min(360px, 45%); border-left: 1px solid #2d3038; }
      .stage.typing .scene { flex-grow: 1; }
      .stage.typing .bar, .stage.typing .strip { display: flex; }
    }
    /* One picture large, the others small: in a row under it, and in a column beside it on a screen that is wider than high. */
    .show { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 6px; padding: 8px; }
    .main { flex: 1; min-width: 0; min-height: 0; }
    .strip { flex: none; height: 96px; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; }
    .mini { flex: 0 0 72px; }
    .mini.screen { flex-basis: 128px; }
    @media (orientation: landscape) {
      .show { flex-direction: row; }
      .strip { flex-direction: column; width: clamp(96px, 18%, 200px); height: auto; overflow-x: hidden; overflow-y: auto; }
      .mini { flex: 0 0 auto; aspect-ratio: 4 / 3; }
    }
    .tappable { cursor: pointer; }
    /* At the left, where this person's own picture, which lies over the upper right corner of the screen, never covers it. */
    .more { position: absolute; top: 2px; left: 2px; color: #fff; background: rgba(0, 0, 0, 0.45); --mdc-icon-button-state-layer-size: 32px; --mat-icon-button-state-layer-size: 32px; width: 32px; height: 32px; padding: 4px; }
    .notice { position: absolute; left: 16px; right: 16px; bottom: 96px; width: fit-content; margin: 0 auto; padding: 6px 14px; border-radius: 16px; background: rgba(0, 0, 0, 0.8); text-align: center; }
    .bar.tight { --gap: 8px; }
    /* The buttons stand side by side, 56 pixels wide, and narrower where the screen is too narrow for that many. */
    .bar .round { width: min(56px, calc((100cqw - 16px - (var(--n) - 1) * var(--gap)) / var(--n))); height: min(56px, calc((100cqw - 16px - (var(--n) - 1) * var(--gap)) / var(--n))); }
    .round { position: relative; }
    .dot { position: absolute; top: 6px; right: 6px; width: 10px; height: 10px; border-radius: 50%; background: #f28b82; }
    .alone { flex: 1; min-height: 0; position: relative; display: flex; padding: 8px; }
    .solo { flex: 1; }
    .waiting { position: absolute; left: 0; right: 0; top: 24px; text-align: center; font-size: 1.1rem; text-shadow: 0 1px 3px #000; }
    .pages { flex: 1; min-height: 0; display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
    .page { flex: 0 0 100%; min-width: 0; scroll-snap-align: start; display: grid; grid-template-columns: repeat(var(--columns), 1fr); grid-auto-rows: 1fr; gap: 6px; padding: 8px; box-sizing: border-box; }
    .own { position: absolute; top: calc(env(safe-area-inset-top) + 12px); right: calc(env(safe-area-inset-right) + 12px); width: 26%; max-width: 132px; aspect-ratio: 3 / 4; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); }
    .banner { position: absolute; left: 50%; top: calc(env(safe-area-inset-top) + 12px); transform: translateX(-50%); padding: 6px 14px; border-radius: 16px; background: rgba(0, 0, 0, 0.7); }
    .bar { --gap: 16px; flex: none; display: flex; justify-content: center; gap: var(--gap); padding: 12px 8px 16px; }
    .round { --mat-fab-container-color: #3a3d45; --mat-fab-foreground-color: #fff; --mat-fab-disabled-state-container-color: #24262b; --mat-fab-disabled-state-foreground-color: #6f737c; box-shadow: none; }
    .round.off { --mat-fab-container-color: #fff; --mat-fab-foreground-color: #111318; }
    .round.leave { --mat-fab-container-color: #d93025; }
    .middle { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 24px; text-align: center; }
    .big { font-size: 1.25rem; }
    .light { color: #fff; }
  `,
})
export class CallPage {
  /** The chat, from the address: its id. */
  readonly chatRoomId = input.required<string>();

  protected readonly call = inject(CallService);
  private readonly chats = inject(ChatService);
  private readonly dialog = inject(MatDialog);
  private readonly opening = inject(AnoToolOpeningService);
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  protected readonly t = inject(LanguageService).words;

  /** True on a narrow screen: a page of the call's screen then holds fewer people. */
  private readonly handset = toSignal(
    inject(BreakpointObserver).observe([Breakpoints.Handset]).pipe(map((state) => state.matches)),
    { initialValue: false },
  );
  private readonly perPage = computed(() => (this.handset() ? PEOPLE_ON_A_PHONE : PEOPLE_ON_A_WIDE_SCREEN));

  protected readonly me = computed(() => this.session.anopodId() ?? '');

  /** The chat as the chat list has it; null when the list does not have it. */
  private readonly room = computed(() => this.session.chatRooms()?.rooms.find((room) => room.chatRoomId === this.chatRoomId()) ?? null);
  protected readonly title = computed(() => {
    const room = this.room();
    return room === null ? '' : this.chats.title(room);
  });

  /** True for a group chat, in which the person in charge of a call has the menu on each other person and the choice behind the red button. A chat with one person has neither: each of the two can leave. */
  private readonly group = computed(() => {
    const room = this.room();
    return room !== null && this.chats.kind(room) === 'group';
  });
  /** This person is in charge of the call that the page is in, in a group chat. */
  protected readonly charge = computed(() => this.group() && this.call.inCharge());

  /** The picture that a tap made large: a person's pod id, or SCREEN; null when no tap did. */
  private readonly pinned = signal<string | null>(null);
  /** Whether a screen was shared when the page last looked: a shared screen that begins, and one that ends, lets a tapped picture go. */
  private sharedBefore = false;

  /** The screen that is shared in the call, as a picture: this person's own, or another person's; null while nobody shares. */
  private readonly shared = computed<Picture | null>(() => {
    const words = this.t().call;
    const base = { key: SCREEN, username: null, screen: true, micOn: true, speaking: false, mirror: false, person: null };
    const own = this.call.ownScreen();
    if (own !== null) return { ...base, anopodId: this.me(), label: words.yourScreen, track: own };
    const sharer = this.call.people().find((person) => person.sharing);
    return sharer === undefined ? null : { ...base, anopodId: sharer.anopodId, label: words.screenOf(this.nameOf(sharer)), track: sharer.screen };
  });

  /** A person of the call as a picture. */
  private pictureOf(person: CallPerson): Picture {
    return { key: person.anopodId, anopodId: person.anopodId, username: person.username, label: null, track: person.video, screen: false, micOn: person.micOn, speaking: person.speaking, mirror: false, person };
  }

  /** The picture that the screen shows large, or null while all pictures have the same size: the one that a tap made large while it is still there; otherwise the shared screen while a screen is shared. */
  protected readonly large = computed<Picture | null>(() => {
    const pinned = this.pinned();
    const shared = this.shared();
    const person = pinned === null || pinned === SCREEN ? undefined : this.call.people().find((one) => one.anopodId === pinned);
    return person !== undefined ? this.pictureOf(person) : shared;
  });

  /** The pictures beside the large one: this person's own first, then the shared screen when it is not the large one, then the other people. */
  protected readonly small = computed<Picture[]>(() => {
    const large = this.large();
    if (large === null) return [];
    const shared = this.shared();
    const own: Picture = { key: 'me', anopodId: this.me(), username: null, label: this.t().call.you, track: this.call.ownVideo(), screen: false, micOn: this.call.micOn(), speaking: this.call.speaking(), mirror: this.call.front(), person: null };
    return [own, ...(shared !== null && large.key !== SCREEN ? [shared] : []), ...this.call.people().filter((person) => person.anopodId !== large.key).map((person) => this.pictureOf(person))];
  });

  /** The chat of the call has a message that this pod has not read: the button "Chat" carries a dot. */
  protected readonly unread = computed(() => this.session.unreadRooms().some((room) => room.chatRoomId === this.chatRoomId()));

  /** What of the page a phone shows, while the chat panel is open: the screen then ends where the keyboard begins. Null otherwise: the screen fills the phone's. */
  private readonly seen = seenBox(inject(DestroyRef));
  protected readonly box = computed(() => (this.call.chatOpen() ? this.seen() : null));
  /** A phone's keyboard is up while the chat panel is open. */
  protected readonly typing = computed(() => keyboardUp(this.box()));

  /** How many buttons stand at the lower edge: the microphone, the camera, the switch between two cameras and the button for sharing a screen where the device has them, the chat and the red button. */
  protected readonly buttons = computed(() => (this.call.hasMic() ? 1 : 0) + (this.call.hasCamera() ? (this.call.twoCameras() ? 2 : 1) : 0) + (this.call.canShare ? 1 : 0) + 2);
  /** Six buttons on a phone: they stand closer together, so that they fit side by side. */
  protected readonly tight = computed(() => this.handset() && this.buttons() > 5);

  /** The button for sharing a screen is switched off: until the person is in the call, while the browser asks what to share, and while another person shares. It stays within reach of the pointer then, so that its words can be read, and a tap on it does nothing. */
  protected readonly shareOff = computed(() => this.call.phase() !== 'in' || this.call.askingScreen() || (!this.call.sharing() && this.call.sharer() !== null));

  /** What the button for sharing a screen does or says, in words: it stops this person's own shared screen; it is off while another person shares, and says who; it shares a screen. */
  protected readonly shareLabel = computed(() => {
    const words = this.t().call;
    if (this.call.sharing()) return words.stopSharing;
    const sharer = this.call.people().find((person) => person.sharing);
    return sharer === undefined ? words.shareScreen : words.isSharing(this.nameOf(sharer));
  });

  /** The one line that the call's screen says for some seconds, or null. */
  protected readonly noticeLine = computed(() => {
    const notice = this.call.notice();
    const words = this.t().call;
    if (notice === null) return null;
    switch (notice.kind) {
      case 'micOffBy':
        return notice.who === null ? words.micOffBySomeone : words.micOffBy(notice.who);
      case 'notRemoved':
        return words.notRemoved(notice.who ?? words.someone);
      case 'notMuted':
        return words.notMuted(notice.who ?? words.someone);
      case 'notEnded':
        return words.notEnded;
      default:
        return words.notShared;
    }
  });

  /** The call has the whole screen: from the tap on the button until the person is back on the page before the call. */
  protected readonly onStage = computed(() => {
    const phase = this.call.phase();
    return phase === 'entering' || phase === 'in' || phase === 'reconnecting' || phase === 'lost';
  });

  /** The other people, a page of the screen at a time. */
  protected readonly pages = computed(() => {
    const people = this.call.people();
    const size = this.perPage();
    const pages: CallPerson[][] = [];
    for (let at = 0; at < people.length; at += size) pages.push(people.slice(at, at + size));
    return pages;
  });

  /** What the page before the call says above its button after a start or a join that did not go through. */
  protected readonly said = computed(() => {
    const words = this.t().call;
    switch (this.call.phase()) {
      case 'ended':
        return words.ended;
      case 'full':
        return words.full;
      case 'unavailable':
        return words.unavailable;
      case 'removed':
        return words.removed;
      case 'failed':
        return words.failed;
      default:
        return null;
    }
  });

  /** The words on the page's one button: "Join call" while the chat list shows a call, "Start a new call" after a call that this page found over, and "Start call". In an event room the creator's button reads "Begin the event", and "Begin again" once the event is over. */
  protected readonly go = computed(() => {
    const words = this.t().call;
    const room = this.room();
    if (this.call.running(room) !== null) return words.joinCall;
    if (room !== null && this.chats.isEventRoom(room)) return this.call.phase() === 'ended' || room.event?.overAt ? this.t().events.beginAgain : this.t().events.begin;
    return this.call.phase() === 'ended' ? words.startNew : words.start;
  });

  /** The page has its button: a call is running in the chat, which every member joins, or this pod can begin one. In an event room only the event's creator begins. */
  protected readonly canGo = computed(() => {
    const room = this.room();
    return room !== null && (this.call.running(room) !== null || this.chats.canBegin(room));
  });

  /** What a person reads in the place of the button, in an event room whose call is not running: who can begin the event, by the username of the event's creator. */
  protected readonly whoBegins = computed(() => {
    const room = this.room();
    const creator = room?.members.find((member) => member.anopodId === room.creatorAnopodId);
    return creator ? this.t().events.onlyTheyBegin(creator.username) : this.t().events.onlyCreatorBegins;
  });

  /** This person joins the call of this page with the microphone off: in an event room, everybody but the event's creator (call.service's joinsQuiet, worked out here from the chat list, which is a signal). */
  protected readonly quiet = computed(() => {
    const room = this.room();
    return room !== null && this.chats.isEventRoom(room) && room.creatorAnopodId !== this.me();
  });

  constructor() {
    // The chat of the address: a chat that the list does not have, or one that takes no call, leads back to the chats.
    effect(() => {
      const id = this.chatRoomId();
      untracked(() => {
        const room = this.room();
        if (room === null || !this.chats.hasCalls(room)) {
          void this.router.navigateByUrl('/chat');
          return;
        }
        void this.call.prepare(id);
      });
    });
    effect(() => {
      this.call.firstPage = this.perPage();
    });
    effect(() => {
      this.opening.whole.set(this.onStage());
    });
    // A shared screen has begun or ended, or the call is left: a picture that a tap made large is let go. So a shared screen that begins is large on every device, and when it ends the pictures have the same size again.
    effect(() => {
      const shared = this.shared() !== null;
      const inCall = this.call.inCall();
      untracked(() => {
        if (shared !== this.sharedBefore || !inCall) this.pinned.set(null);
        this.sharedBefore = shared;
      });
    });
    // Back on the screen during a call: a phone lets the screen go dark again once the wallet was away, so it is asked anew.
    const front = () => {
      if (document.visibilityState === 'visible' && this.call.inCall()) void this.call.keepScreenOn();
    };
    document.addEventListener('visibilitychange', front);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', front);
      this.opening.whole.set(false);
      void this.call.close();
    });
  }

  /** How many columns a page of the screen has for this many people: on a phone one column up to two people and two beyond; on a wider screen as many columns as rows. */
  protected columns(people: number): number {
    if (this.handset()) return people <= 2 ? 1 : 2;
    return Math.ceil(Math.sqrt(people));
  }

  protected enter(): void {
    void this.call.enter();
  }

  /** A person's name on the call's screen: the username from the chat's list of members, or the word for somebody who is no longer in it. */
  protected nameOf(person: CallPerson): string {
    return person.username ?? this.t().call.someone;
  }

  /** A tap on a small picture, or on a picture of the pages of equal size: that person is shown large; a tap on the small shared screen shows it large again. This person's own picture is not made large. */
  protected pin(key: string): void {
    if (key !== 'me') this.pinned.set(key === SCREEN ? null : key);
  }

  /** A tap on the large picture. On a person: while a screen is shared, the shared screen is large again; otherwise the pictures of equal size come back. On the shared screen: nothing. */
  protected tapLarge(big: Picture): void {
    if (!big.screen) this.pinned.set(null);
  }

  /** The button for sharing a screen: it shares one, or stops this person's own. */
  protected share(): void {
    if (this.shareOff()) return;
    void (this.call.sharing() ? this.call.stopSharing() : this.call.shareScreen());
  }

  /** The button "Chat": the chat panel opens, or closes. */
  protected toggleChat(): void {
    this.call.chatOpen.update((open) => !open);
  }

  /** "Take out of the call" in the menu on a person's picture, for the person in charge: the confirmation box first, then the masterpod is asked. */
  protected async takeOut(person: CallPerson): Promise<void> {
    const words = this.t().call;
    const yes = await askConfirm(this.dialog, { title: words.takeOutTitle(this.nameOf(person)), lines: [], notes: [words.takeOutText], confirmLabel: words.takeOut, danger: true });
    if (yes) await this.call.takeOut(person.anopodId);
  }

  /** "Turn off microphone" in the menu on a person's picture, for the person in charge. */
  protected turnOff(person: CallPerson): void {
    void this.call.turnOff(person.anopodId);
  }

  /** "End the call for everybody" behind the red button, for the person in charge: the confirmation box first, then the masterpod is asked. The page before the call then says that the call has ended. */
  protected async endForAll(): Promise<void> {
    const words = this.t().call;
    const yes = await askConfirm(this.dialog, { title: words.endForAllTitle, lines: [], notes: [words.endForAllText], confirmLabel: words.endForAll, danger: true });
    if (yes) await this.call.endForAll();
  }

  /** The red button: out of the call and back to the chat. */
  protected async leave(): Promise<void> {
    await this.call.leave();
    this.toChat();
  }

  /** Back to the chat: the step back when this page was opened from that chat, or the chat in this page's place when it was reached another way. Either way this page is not left behind the chat in the browser's history. */
  protected toChat(): void {
    if ((this.location.getState() as { fromChat?: unknown } | null)?.fromChat === true) this.location.back();
    else void this.router.navigate(['/chat', this.chatRoomId()], { replaceUrl: true });
  }
}
