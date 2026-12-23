import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { VideoPlayerComponent } from '../components/video-player.component';
import { KeeperVideosService } from '../services/keeper-videos.service';
import { KeepersService, OpenedKeeper, keeperDay } from '../services/keepers.service';
import { LanguageService } from '../services/language.service';

/**
 * The page of one keeper, at /anopod/keepers/<the keeper's id>: the photo
 * at 720 pixels, the day it was taken, the person's own tags, and
 * Download; or, for a video keeper, the video (below). It is reached by a tap on a small picture of the Your keepers
 * page (keepers.page), and its link at the top leads back there.
 *
 * The picture comes from keepers.service, which asks the masterpod for
 * the keeper's 720-pixel size (/get-keeper), opens it with the pod's chat
 * keys and holds it, so a second look at the same keeper shows it at
 * once. Under the picture stands "Taken on" with the day that the photo's
 * file named, or "Uploaded on" with the day of the upload for a file that
 * named none; then the tags. A keeper that did not come, or did not open,
 * has one sentence with Retry in its place. An address that names no
 * keeper of this pod reads the same.
 *
 * Download fetches the original and hands it over as a file, as Joy's
 * Download does: on an iPhone or an iPad through the phone's own share
 * sheet, whose "Save Image" puts the photo into Photos, and everywhere
 * else as a plain download. The button is off while the original is on
 * its way. An original that did not come, or did not open, has the
 * page's sentence under the button, and a new tap asks again. A share
 * sheet opens only for a tap that is a few seconds old: when the
 * original took longer than that to come, the phone opens no sheet, and
 * the page says under the button that the photo is ready and that
 * Download is to be tapped again. That tap hands the held file over at
 * once, and the sentence goes.
 *
 * A VIDEO KEEPER shows the video's still picture with a play button and
 * the video's length in the photo's place, and has no Download. The
 * still picture, the play button and the player are video-player's
 * (components/video-player.component). This page hands it the keeper's
 * 720-pixel picture and the way to start a play of this keeper's video
 * (keeper-videos.service), in which the wallet hands the masterpod the
 * video's key for that one play.
 */
@Component({
  selector: 'app-keeper-page',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule, VideoPlayerComponent],
  template: `
    <mat-card appearance="outlined">
      <mat-card-content>
        <a class="back" routerLink="/anopod/keepers"><mat-icon>arrow_back</mat-icon> {{ t().keepers.back }}</a>
        @if (keeper(); as k) {
          @if (k.videoMs === null) {
            <img class="picture" [src]="k.picture" [alt]="day(k)" />
          } @else {
            <app-video-player [poster]="k.picture" [milliseconds]="k.videoMs" [label]="day(k)" [start]="startPlay" />
          }
          <p class="day">{{ day(k) }}</p>
          @if (k.tags.length > 0) {
            <div class="tags">
              @for (tag of k.tags; track tag) {
                <span class="tag">{{ tag }}</span>
              }
            </div>
          }
          @if (k.videoMs === null) {
            <div class="buttons">
              <button mat-flat-button type="button" (click)="download(k)" [disabled]="downloading()"><mat-icon>download</mat-icon>{{ t().keepers.download }}</button>
            </div>
            @if (downloading()) {
              <mat-progress-bar mode="indeterminate" />
            }
            @if (ready()) {
              <p class="notice" role="status">{{ t().keepers.downloadReady }}</p>
            }
            @if (downloadFailed()) {
              <p class="error">{{ t().keepers.photoNotLoaded }}</p>
            }
          }
        } @else if (failed()) {
          <p class="error">{{ t().keepers.photoNotLoaded }}</p>
          <button mat-button type="button" (click)="load()">{{ t().common.retry }}</button>
        } @else {
          <mat-progress-bar mode="indeterminate" />
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; max-width: 760px; margin: 0 auto; }
    .back { display: inline-flex; align-items: center; gap: 4px; color: var(--mat-sys-on-surface-variant); text-decoration: none; font-size: 14px; margin: 12px 0; }
    .picture { display: block; max-width: 100%; height: auto; max-height: 80vh; margin: 0 auto; border-radius: 8px; background: var(--mat-sys-surface-container); }
    .day { margin: 12px 0 8px; color: var(--mat-sys-on-surface-variant); }
    .tags { display: flex; flex-wrap: wrap; gap: 8px; }
    .tag { font-size: 14px; padding: 4px 12px; border-radius: 16px; background: var(--mat-sys-secondary-container); color: var(--mat-sys-on-secondary-container); max-width: 100%; overflow-wrap: anywhere; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 16px 0 4px; }
    .notice { margin: 8px 0 0; font-weight: 500; }
    .error { color: var(--mat-sys-error); }
  `,
})
export class KeeperPage {
  /** The keeper, from the address: its id, 64 hex characters. */
  readonly keeperId = input.required<string>();

  private readonly keepers = inject(KeepersService);
  private readonly videos = inject(KeeperVideosService);
  private readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  /** The opened keeper; null until it is there. */
  protected readonly keeper = signal<OpenedKeeper | null>(null);
  /** The keeper did not come, or this wallet could not open it. */
  protected readonly failed = signal(false);
  /** The original is on its way: Download is off. */
  protected readonly downloading = signal(false);
  /** The original did not come, or did not open. */
  protected readonly downloadFailed = signal(false);
  /** The original of this keeper is held and the phone would not open its share sheet for it: the page says that the photo is ready and that Download is to be tapped again. */
  protected readonly ready = computed(() => this.keepers.sheetRefused() === this.keeperId());
  /** The loads counted, so an answer for a keeper that this page no longer shows, or that comes after the page was left, is dropped. */
  private loads = 0;
  /** How a play of this keeper's video is started: what the page hands to video-player. */
  protected readonly startPlay = (): Promise<string | null> => this.videos.startPlay(this.keeperId());

  constructor() {
    // The keeper is opened when the page opens, and again when the address names another one.
    effect(() => {
      this.keeperId();
      untracked(() => void this.load());
    });
    inject(DestroyRef).onDestroy(() => {
      this.loads += 1;
    });
  }

  /** Opens the keeper that the address names: when the page opens, and at Retry. */
  protected async load(): Promise<void> {
    const load = ++this.loads;
    this.keeper.set(null);
    this.failed.set(false);
    this.downloading.set(false);
    this.downloadFailed.set(false);
    const keeper = await this.keepers.open(this.keeperId());
    if (load !== this.loads) return;
    this.keeper.set(keeper);
    this.failed.set(keeper === null);
  }

  /** Download: the original is fetched, opened and handed over as a file by keepers.service. An original that it holds from the tap before is handed over inside this tap. */
  protected async download(keeper: OpenedKeeper): Promise<void> {
    if (this.downloading()) return;
    const load = this.loads;
    this.downloading.set(true);
    this.downloadFailed.set(false);
    const done = await this.keepers.download(keeper);
    if (load !== this.loads) return;
    this.downloading.set(false);
    this.downloadFailed.set(!done);
  }

  /** The keeper's day in words: "Taken on" and the day that the photo's file named, or "Uploaded on" and the day of the upload for a file that named none. */
  protected day(keeper: OpenedKeeper): string {
    const day = keeperDay(keeper.takenAt, this.lang.tag());
    return keeper.takenKnown ? this.t().keepers.takenOn(day) : this.t().keepers.uploadedOn(day);
  }
}
