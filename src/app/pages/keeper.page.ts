import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { askShareKeeper } from '../components/share-keeper-dialog.component';
import { VideoPlayerComponent } from '../components/video-player.component';
import { AnoShareService } from '../services/anoshare.service';
import { KeeperVideosService } from '../services/keeper-videos.service';
import { KeepersService, OpenedKeeper, keeperDay } from '../services/keepers.service';
import { LanguageService } from '../services/language.service';
import { KeeperCircles } from '../services/masterpod-api.service';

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
 *
 * SHARE. The button Share, beside Download for a photo and alone for a
 * video, shares the keeper with the person's own anoCircles
 * (anoshare.service). It opens the Share dialog
 * (share-keeper-dialog.component): the list of the circles, a checkbox
 * beside each, and Save. A photo that is shared with its first circle
 * goes through the picture check: the page says "Checking the photo…",
 * and then that it is shared, or that the check stopped it, with the
 * reason for three of the four rules, or that it could not be shared
 * right now. A video is checked by pictures from inside it, which takes
 * longer: the page says that the video is being checked and will be
 * shared when that is done, and Share is off until then. Under the day
 * and the tags stands "Shared with:" and the circles that the keeper is
 * shared with; a tap on a circle leads to the page of the keeper in that
 * circle (shared-keeper.page), where its likes and comments are. The
 * page asks the masterpod which circles those are when it opens
 * (/list-keeper-circles), and again by itself when the pod's number of
 * anoShare is another one, which is the case when the check of a video
 * has ended. While the masterpod does not answer that question, the
 * page has no Share.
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
          @if (circles(); as now) {
            @if (now.shared.length > 0) {
              <p class="shared">
                {{ t().anoshare.sharedWith }}
                @for (one of now.shared; track one.sharedId; let last = $last) {
                  <a [routerLink]="['/anopod/share/keepers', one.sharedId]">{{ circleName(one.circleId) }}</a
                  >@if (!last) {
                    <span>, </span>
                  }
                }
              </p>
            }
            @if (now.checking !== null) {
              <p class="notice" role="status">{{ t().anoshare.videoChecking }}</p>
            }
          }
          <div class="buttons">
            @if (k.videoMs === null) {
              <button mat-flat-button type="button" (click)="download(k)" [disabled]="downloading()"><mat-icon>download</mat-icon>{{ t().keepers.download }}</button>
            }
            @if (circles(); as now) {
              <button mat-stroked-button type="button" (click)="shareKeeper(k)" [disabled]="sharing() || now.checking !== null"><mat-icon>group</mat-icon>{{ t().anoshare.share }}</button>
            }
          </div>
          @if (sharing()) {
            @if (checkingPhoto()) {
              <p class="notice" role="status">{{ t().anoshare.checkingPhoto }}</p>
            }
            <mat-progress-bar mode="indeterminate" />
          }
          @if (shareSaid(); as text) {
            <p role="status" [class.error]="text.failed" [class.notice]="!text.failed">{{ text.text }}</p>
          }
          @if (k.videoMs === null) {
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
    .shared { margin: 12px 0 0; overflow-wrap: anywhere; }
    .shared a { color: var(--mat-sys-primary); }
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
  private readonly share = inject(AnoShareService);
  private readonly dialog = inject(MatDialog);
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
  /** The circles that the keeper is shared with, and whether the masterpod is checking its video, as the masterpod answered last; null until it did, and the page has no Share until then. */
  protected readonly circles = signal<KeeperCircles | null>(null);
  /** A Save of the Share dialog is on its way: Share is off. */
  protected readonly sharing = signal(false);
  /** That Save puts a photo through the picture check: the page says so while it waits. */
  protected readonly checkingPhoto = signal(false);
  /** What became of the last Save of the Share dialog; null while there is nothing to say. */
  protected readonly shareSaid = signal<{ text: string; failed: boolean } | null>(null);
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
    // The pod's number of anoShare is another one, as when the check of this keeper's video has ended: the page asks again which circles the keeper is shared with.
    let number = this.share.number();
    effect(() => {
      const now = this.share.number();
      if (now !== number) untracked(() => void this.readCircles());
      number = now;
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
    this.circles.set(null);
    this.sharing.set(false);
    this.shareSaid.set(null);
    void this.readCircles();
    const keeper = await this.keepers.open(this.keeperId());
    if (load !== this.loads) return;
    this.keeper.set(keeper);
    this.failed.set(keeper === null);
  }

  /** Asks the masterpod which circles the keeper is shared with, and whether its video is being checked. For a keeper that is shared, or is being checked, the pod's circles are read too, when the wallet has not read them yet: the line "Shared with:" names them. An answer that does not come leaves the page as it stands. */
  private async readCircles(): Promise<void> {
    const load = this.loads;
    const res = await this.share.circlesOf(this.keeperId(), true);
    if (load !== this.loads || !res.ok || !Array.isArray(res.body?.shared)) return;
    if ((res.body.shared.length > 0 || res.body.checking !== null) && this.share.now() === null) await this.share.read(true);
    if (load !== this.loads) return;
    this.circles.set(res.body);
  }

  /** The name of a circle of this pod's own, for the line "Shared with:". */
  protected circleName(circleId: string): string {
    return this.share.now()?.circles.find((one) => one.circleId === circleId)?.name ?? this.t().anoshare.circleNoName;
  }

  /**
   * Share: the pod's circles and the circles that the keeper is shared
   * with are read anew, the Share dialog opens with them, and its Save
   * is carried out by anoshare.service. Then the page says what became
   * of it: that the keeper is shared, with the circles that it was
   * newly shared with; that the picture check stopped it, with the
   * reason for three of the four rules; or that it could not be shared
   * right now. A video that goes to its first circle is checked first:
   * the page then says so in the line that stands while the check runs.
   */
  protected async shareKeeper(keeper: OpenedKeeper): Promise<void> {
    if (this.sharing()) return;
    const load = this.loads;
    const words = this.t().anoshare;
    this.shareSaid.set(null);
    this.sharing.set(true);
    this.checkingPhoto.set(false);
    const [now, shared] = await Promise.all([this.share.read(true), this.share.circlesOf(keeper.keeperId)]);
    if (load !== this.loads) return;
    this.sharing.set(false);
    if (now === null || !shared.ok || !Array.isArray(shared.body?.shared)) {
      this.shareSaid.set({ text: words.failed, failed: true });
      return;
    }
    this.circles.set(shared.body);
    // The video is being checked: its line stands, and Share is off.
    if (shared.body.checking !== null) return;
    const before = shared.body.shared.map((one) => one.circleId);
    const answer = await askShareKeeper(this.dialog, { circles: now.circles, shared: before });
    if (answer === null || load !== this.loads) return;
    const video = keeper.videoMs !== null;
    const first = before.length === 0;
    this.sharing.set(true);
    this.checkingPhoto.set(!video && first && answer.add.length > 0);
    const outcome = await this.share.share(keeper.keeperId, video, answer.add, answer.remove, first);
    if (load !== this.loads) return;
    await this.readCircles();
    if (load !== this.loads) return;
    this.sharing.set(false);
    this.checkingPhoto.set(false);
    if (outcome.kind === 'shared') {
      const names = answer.add.map((circleId) => this.circleName(circleId));
      this.shareSaid.set(names.length === 0 ? null : { text: words.sharedNow(names.join(', ')), failed: false });
    } else if (outcome.kind === 'stopped') {
      // Three of the four rules have a sentence that says why; the fourth has the sentence with no reason.
      const rule = outcome.rule;
      const ofVideo = rule === 'sexual' ? words.videoStoppedSexual : rule === 'violence' ? words.videoStoppedViolence : rule === 'hate' ? words.videoStoppedHate : words.videoStopped;
      const ofPhoto = rule === 'sexual' ? words.photoStoppedSexual : rule === 'violence' ? words.photoStoppedViolence : rule === 'hate' ? words.photoStoppedHate : words.photoStopped;
      this.shareSaid.set({ text: video ? ofVideo : ofPhoto, failed: true });
    } else if (outcome.kind === 'busy') {
      this.shareSaid.set({ text: video ? words.videoNotNow : words.photoNotNow, failed: true });
    } else if (outcome.kind === 'failed') {
      this.shareSaid.set({ text: words.failed, failed: true });
    }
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
