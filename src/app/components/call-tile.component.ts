import { Component, ElementRef, computed, effect, inject, input, viewChild } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { Track } from 'livekit-client';
import { LanguageService } from '../services/language.service';
import { ProfileCacheService } from '../services/profile-cache.service';
import { AvatarComponent } from './avatar.component';

/**
 * One person on the screen of a video call (pages/call.page.ts): the
 * picture of their camera, or their selfie while the camera is off, with
 * their username under it. The tile of the person who is speaking has a
 * coloured border, and a crossed-out microphone stands beside the name
 * of a person whose microphone is off. The picture is shown without
 * sound: every person's sound plays by itself, whichever tiles are on
 * the screen (services/call.service.ts). A tile also draws a shared
 * screen, whole, with nothing cut off (`whole`). What the page puts
 * inside the tile stands on top of the picture: the button of the menu
 * that the person in charge of a call has on each other person.
 */
@Component({
  selector: 'app-call-tile',
  imports: [MatIconModule, AvatarComponent],
  template: `
    <video #screen playsinline [muted]="true" [class.mirror]="mirror()" [class.whole]="whole()" [class.away]="track() === null"></video>
    @if (track() === null) {
      <span class="face"><app-avatar [anopodId]="anopodId()" [username]="username() ?? ''" [size]="faceSize()" /></span>
    }
    <span class="name">
      @if (!micOn()) {
        <mat-icon>mic_off</mat-icon>
      }
      {{ name() }}
    </span>
    <ng-content />
  `,
  styles: `
    :host { position: relative; display: block; overflow: hidden; min-width: 0; min-height: 0; border-radius: 12px; background: #24262b; border: 3px solid transparent; box-sizing: border-box; }
    :host(.speaking) { border-color: #58d68d; }
    video { width: 100%; height: 100%; object-fit: cover; display: block; }
    video.mirror { transform: scaleX(-1); }
    /* A shared screen: whole, and the element is as large as the picture is drawn, and not as high as the tile. The media server hands a phone the size that fits the element, so an upright phone, which draws a wide shared screen small, is handed the smaller size. */
    video.whole { position: absolute; left: 0; top: 50%; transform: translateY(-50%); height: auto; max-height: 100%; object-fit: contain; }
    video.away { display: none; }
    .face { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
    .name { position: absolute; left: 6px; bottom: 6px; max-width: calc(100% - 12px); display: inline-flex; align-items: center; gap: 2px; padding: 2px 8px; border-radius: 10px; background: rgba(0, 0, 0, 0.55); color: #fff; font-size: 13px; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .name mat-icon { font-size: 16px; width: 16px; height: 16px; flex: none; }
  `,
  host: { '[class.speaking]': 'speaking()' },
})
export class CallTileComponent {
  /** The picture of the person's camera, or null while it is off. */
  readonly track = input<Track | null>(null);
  readonly anopodId = input.required<string>();
  /** The person's username, when the call's page knows it; else the tile asks the profile for it. */
  readonly username = input<string | null>(null);
  /** The words in the place of the username: "You" on this person's own tile. */
  readonly label = input<string | null>(null);
  readonly micOn = input(true);
  readonly speaking = input(false);
  /** The picture of a front camera is shown as a mirror shows a face. */
  readonly mirror = input(false);
  /** The picture is drawn whole, with nothing cut off: a shared screen. A camera's picture fills the tile and is cut at its edges. */
  readonly whole = input(false);
  /** The selfie's width and height in pixels. */
  readonly faceSize = input(96);

  private readonly screen = viewChild<ElementRef<HTMLVideoElement>>('screen');
  private readonly profiles = inject(ProfileCacheService);
  private readonly t = inject(LanguageService).words;
  protected readonly name = computed(() => this.label() ?? this.username() ?? this.profiles.profile(this.anopodId())()?.username ?? this.t().call.someone);

  constructor() {
    effect((onCleanup) => {
      const track = this.track();
      const screen = this.screen()?.nativeElement;
      if (!track || !screen) return;
      track.attach(screen);
      onCleanup(() => {
        track.detach(screen);
      });
    });
  }
}
