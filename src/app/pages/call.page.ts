import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Location } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, input, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router } from '@angular/router';
import { map } from 'rxjs';
import { CallTileComponent } from '../components/call-tile.component';
import { AnoToolOpeningService } from '../services/anotool-opening.service';
import { CallPerson, CallService } from '../services/call.service';
import { ChatService } from '../services/chat.service';
import { LanguageService } from '../services/language.service';
import { SessionService } from '../services/session.service';

/** How many people one page of the call's screen shows: on a phone, and on a wider screen. */
const PEOPLE_ON_A_PHONE = 6;
const PEOPLE_ON_A_WIDE_SCREEN = 16;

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
 * Leaving the page leaves the call: the red button, the browser's Back,
 * closing the wallet or loading it again, and the end of the session.
 * The page does not stay in the browser's history behind the chat: the
 * red button and the arrow step back to the chat that the page was
 * opened from, or put the chat in this page's place, so that a Back in
 * the chat never opens this page and turns the camera on.
 */
@Component({
  selector: 'app-call-page',
  imports: [MatButtonModule, MatIconModule, CallTileComponent],
  template: `
    @if (onStage()) {
      <div class="stage">
        @if (call.phase() === 'lost') {
          <div class="middle">
            <p class="big">{{ t().call.lost }}</p>
            <button mat-flat-button type="button" (click)="enter()">{{ t().call.joinAgain }}</button>
            <button mat-button type="button" class="light" (click)="toChat()">{{ t().call.back }}</button>
          </div>
        } @else {
          @if (call.people().length === 0) {
            <div class="alone">
              <app-call-tile class="solo" [track]="call.ownVideo()" [anopodId]="me()" [label]="t().call.you" [micOn]="call.micOn()" [speaking]="call.speaking()" [mirror]="call.front()" [faceSize]="128" />
              <p class="waiting">{{ call.phase() === 'entering' ? t().call.entering : t().call.waiting }}</p>
            </div>
          } @else {
            <div class="pages">
              @for (page of pages(); track $index) {
                <div class="page" [style.--columns]="columns(page.length)">
                  @for (person of page; track person.anopodId) {
                    <app-call-tile [track]="person.video" [anopodId]="person.anopodId" [username]="person.username" [micOn]="person.micOn" [speaking]="person.speaking" />
                  }
                </div>
              }
            </div>
            <app-call-tile class="own" [track]="call.ownVideo()" [anopodId]="me()" [label]="t().call.you" [micOn]="call.micOn()" [speaking]="call.speaking()" [mirror]="call.front()" [faceSize]="48" />
          }
          @if (call.phase() === 'reconnecting') {
            <p class="banner">{{ t().call.reconnecting }}</p>
          }
          <div class="bar">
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
            <button mat-fab type="button" class="round leave" (click)="leave()" [attr.aria-label]="t().call.leave">
              <mat-icon>call_end</mat-icon>
            </button>
          </div>
        }
      </div>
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
        <button mat-flat-button type="button" class="go" (click)="enter()" [disabled]="call.asking()">{{ go() }}</button>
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
    .alone { flex: 1; min-height: 0; position: relative; display: flex; padding: 8px; }
    .solo { flex: 1; }
    .waiting { position: absolute; left: 0; right: 0; top: 24px; text-align: center; font-size: 1.1rem; text-shadow: 0 1px 3px #000; }
    .pages { flex: 1; min-height: 0; display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
    .page { flex: 0 0 100%; min-width: 0; scroll-snap-align: start; display: grid; grid-template-columns: repeat(var(--columns), 1fr); grid-auto-rows: 1fr; gap: 6px; padding: 8px; box-sizing: border-box; }
    .own { position: absolute; top: calc(env(safe-area-inset-top) + 12px); right: calc(env(safe-area-inset-right) + 12px); width: 26%; max-width: 132px; aspect-ratio: 3 / 4; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5); }
    .banner { position: absolute; left: 50%; top: calc(env(safe-area-inset-top) + 12px); transform: translateX(-50%); padding: 6px 14px; border-radius: 16px; background: rgba(0, 0, 0, 0.7); }
    .bar { flex: none; display: flex; justify-content: center; gap: 16px; padding: 12px 8px 16px; }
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
      case 'failed':
        return words.failed;
      default:
        return null;
    }
  });

  /** The words on the page's one button: "Join call" while the chat list shows a call, "Start a new call" after a call that this page found over, and "Start call". */
  protected readonly go = computed(() => {
    const words = this.t().call;
    if (this.call.running(this.room()) !== null) return words.joinCall;
    return this.call.phase() === 'ended' ? words.startNew : words.start;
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
