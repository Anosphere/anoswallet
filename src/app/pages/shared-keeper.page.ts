import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { SharedKeeperFeedbackComponent } from '../components/shared-keeper-feedback.component';
import { VideoPlayerComponent } from '../components/video-player.component';
import { AnoShareService, OpenedSharedKeeper, sharedDay } from '../services/anoshare.service';
import { LanguageService } from '../services/language.service';

/**
 * The page of one shared keeper, at /anopod/share/keepers/<the id under
 * which the keeper is shared with one anoCircle>: the photo at 720
 * pixels, or the video's still picture with a play button; who shares it
 * and since when; the likes and the comments; and, for a photo,
 * Download.
 *
 * Two people reach it. A person in the circle reaches it by a tap on a
 * small picture of the page of what that member shares
 * (shared-keepers.page), and its link at the top leads back there. The
 * keeper's owner reaches it from the page of their own keeper
 * (keeper.page), by a tap on a circle in the line "Shared with:", and
 * reads there the likes and the comments that the keeper has in that
 * circle; the owner's link at the top leads back to the keeper. A tap on
 * the notification of new comments leads here too.
 *
 * The picture comes from anoshare.service, which asks the masterpod for
 * the keeper's 720-pixel size as it lies in its owner's file
 * (/get-shared-keeper) and decrypts it with the keeper's keys, which the
 * owner's wallet encrypted for the circle. Under the picture stands
 * "Shared by" with the owner's username and the day, and for the owner
 * "Shared with" and the circle's name. Then the likes and the comments
 * (shared-keeper-feedback.component), which update by themselves.
 *
 * Download fetches the original and hands it over as a file, as the
 * page of a person's own keeper does. A shared video has no Download.
 * Its player is video-player's: this page hands it the way to start a
 * play (anoshare.service), in which the wallet hands the masterpod the
 * video's key for that one play.
 *
 * A keeper that is no longer shared with this pod, because its owner
 * took it out of the circle, took this person out, or deleted the
 * circle, has one sentence in its place. An address that names no
 * shared keeper that this pod is handed reads the same.
 */
@Component({
  selector: 'app-shared-keeper-page',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule, VideoPlayerComponent, SharedKeeperFeedbackComponent],
  template: `
    <mat-card appearance="outlined">
      <mat-card-content>
        @if (keeper(); as k) {
          @if (k.mine) {
            <a class="back" [routerLink]="['/anopod/keepers', k.keeperId]"><mat-icon>arrow_back</mat-icon> {{ t().anoshare.backToKeeper }}</a>
          } @else {
            <a class="back" [routerLink]="['/anopod/share/people', k.owner.anopodId]"><mat-icon>arrow_back</mat-icon> {{ t().anoshare.backToShared(k.owner.username) }}</a>
          }
          @if (k.videoMs === null) {
            <img class="picture" [src]="k.picture" [alt]="line(k)" />
          } @else {
            <app-video-player [poster]="k.picture" [milliseconds]="k.videoMs" [label]="line(k)" [start]="startPlay" />
          }
          <p class="by">{{ line(k) }}</p>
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
          <app-shared-keeper-feedback [sharedId]="k.sharedId" [circleId]="k.circleId" [owner]="k.owner" [mine]="k.mine" [likesAt]="k.likes" [commentsAt]="k.comments" [likedAt]="k.liked" (gone)="notShared()" />
        } @else if (gone()) {
          <a class="back" routerLink="/anopod/share"><mat-icon>arrow_back</mat-icon> {{ t().anoshare.backToShare }}</a>
          <p class="muted">{{ t().anoshare.notSharedNow }}</p>
        } @else if (failed()) {
          <a class="back" routerLink="/anopod/share"><mat-icon>arrow_back</mat-icon> {{ t().anoshare.backToShare }}</a>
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
    .by { margin: 12px 0 4px; color: var(--mat-sys-on-surface-variant); overflow-wrap: anywhere; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 12px 0 4px; }
    .notice { margin: 8px 0 0; font-weight: 500; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class SharedKeeperPage {
  /** The shared keeper, from the address: the id under which the keeper is shared with one circle, 64 hex characters. */
  readonly sharedId = input.required<string>();

  private readonly share = inject(AnoShareService);
  private readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  /** The opened keeper; null until it is there. */
  protected readonly keeper = signal<OpenedSharedKeeper | null>(null);
  /** The keeper did not come, or this wallet could not decrypt it. */
  protected readonly failed = signal(false);
  /** The keeper is not shared with this pod, or no longer. */
  protected readonly gone = signal(false);
  /** The original is on its way: Download is off. */
  protected readonly downloading = signal(false);
  /** The original did not come, or did not decrypt. */
  protected readonly downloadFailed = signal(false);
  /** The original of this keeper is held and the phone would not open its share sheet for it: the page says that the photo is ready and that Download is to be tapped again. */
  protected readonly ready = computed(() => this.share.sheetRefused() === this.sharedId());
  /** The loads counted, so an answer for a keeper that this page no longer shows, or that comes after the page was left, is dropped. */
  private loads = 0;
  /** How a play of this keeper's video is started: what the page hands to video-player. */
  protected readonly startPlay = (): Promise<string | null> => this.share.startPlay(this.sharedId());

  constructor() {
    // The keeper is opened when the page opens, and again when the address names another one.
    effect(() => {
      this.sharedId();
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
    this.gone.set(false);
    this.downloading.set(false);
    this.downloadFailed.set(false);
    // The owner's page of this keeper names the circle: the pod's circles are read when the wallet has not read them yet.
    const [keeper] = await Promise.all([this.share.open(this.sharedId()), this.share.now() === null ? this.share.read(true) : Promise.resolve(null)]);
    if (load !== this.loads) return;
    if (keeper === 'gone') {
      this.gone.set(true);
      return;
    }
    this.keeper.set(keeper);
    this.failed.set(keeper === null);
  }

  /** The likes and comments under the picture were answered that the keeper is no longer shared with this pod: what the wallet holds of it is forgotten, and the page says so. */
  protected notShared(): void {
    this.share.forget(this.sharedId());
    this.loads += 1;
    this.keeper.set(null);
    this.failed.set(false);
    this.gone.set(true);
  }

  /** Download: the original is fetched, decrypted and handed over as a file by anoshare.service. An original that it holds from the tap before is handed over inside this tap. */
  protected async download(keeper: OpenedSharedKeeper): Promise<void> {
    if (this.downloading()) return;
    const load = this.loads;
    this.downloading.set(true);
    this.downloadFailed.set(false);
    const done = await this.share.download(keeper);
    if (load !== this.loads) return;
    this.downloading.set(false);
    this.downloadFailed.set(!done);
  }

  /** The line under the picture: for a person in the circle, who shares the keeper and since which day; for the keeper's owner, with which circle it is shared and since which day. */
  protected line(keeper: OpenedSharedKeeper): string {
    const words = this.t().anoshare;
    const day = sharedDay(keeper.sharedAt, this.lang.tag());
    if (!keeper.mine) return words.sharedByOn(keeper.owner.username, day);
    const circle = this.share.now()?.circles.find((one) => one.circleId === keeper.circleId)?.name ?? words.circleNoName;
    return words.sharedWithOn(circle, day);
  }
}
