import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { LanguageService } from '../services/language.service';
import { PostVideoUpload, SiteVideosService } from '../services/site-videos.service';

/** How the masterpod names a video that the picture check stopped: the rule's name is the first group. */
const STOPPED = /^picture stopped: ([a-z]{2,20})$/;

/**
 * The upload of a post's video, over the box "New post" of this pod's
 * own site: where the one upload stands that site-videos.service holds.
 * While parts are on their way, a bar with the percent that the
 * masterpod has and, once it can be told, about how many minutes are
 * left, and a line more while a part waits to be sent again. At 100
 * percent the sentence that the video is uploaded and is being converted
 * and checked, and that the wallet can be closed. At the end that the
 * video is posted, or why it was not: the picture check's reason has a
 * sentence for nudity, for violence and for a hate sign, and a general
 * one for any other rule, as a stopped picture of a post has. OK puts an
 * outcome away. With no upload held it draws nothing.
 */
@Component({
  selector: 'app-post-video-upload',
  imports: [MatButtonModule, MatProgressBarModule],
  template: `
    @if (videos.upload(); as up) {
      <div class="upload">
        @if (up.state === 'uploading' || up.state === 'waiting') {
          <p class="status" role="status">{{ uploadingText(up) }}</p>
          <mat-progress-bar mode="determinate" [value]="percent(up)" />
          @if (up.state === 'waiting') {
            <p class="notice">{{ t().keepers.videoWaiting }}</p>
          }
        } @else if (up.state === 'converting') {
          <p class="status" role="status">{{ t().site.videoUploaded }}</p>
          <mat-progress-bar mode="indeterminate" />
        } @else {
          @if (up.state === 'saved') {
            <p class="status" role="status">{{ t().site.videoPosted }}</p>
          } @else {
            <p class="error" role="status">{{ why(up) }}</p>
          }
          <button mat-stroked-button type="button" (click)="videos.clear()">{{ t().shell.ok }}</button>
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .upload { margin: 8px 0 16px; padding: 12px; border-radius: 8px; background: var(--mat-sys-surface-container); }
    .status { margin: 0 0 8px; }
    .notice { margin: 8px 0 0; color: var(--mat-sys-on-surface-variant); }
    .error { margin: 0 0 8px; color: var(--mat-sys-error); }
  `,
})
export class PostVideoUploadComponent {
  protected readonly videos = inject(SiteVideosService);
  protected readonly t = inject(LanguageService).words;

  /** How much of the file the masterpod has, in whole percent; 99 at the most while a part is still on its way. */
  protected percent(up: PostVideoUpload): number {
    return up.bytes <= 0 ? 0 : Math.min(99, Math.floor((up.sent / up.bytes) * 100));
  }

  /** The line over the bar: the percent and, once it can be told, about how many minutes are left. */
  protected uploadingText(up: PostVideoUpload): string {
    const words = this.t().keepers;
    return up.minutesLeft === null ? words.videoUploading(this.percent(up)) : words.videoUploadingLeft(this.percent(up), up.minutesLeft);
  }

  /** Why a video was not posted. */
  protected why(up: PostVideoUpload): string {
    const words = this.t().site;
    const keepers = this.t().keepers;
    if (up.state === 'refused') {
      if (up.reason === 'not a video') return words.videoNotAVideo;
      if (up.reason === 'too long') return words.videoRefusedTooLong(Math.floor(up.maxSeconds / 60));
      const stopped = STOPPED.exec(up.reason ?? '');
      if (stopped === null) return words.videoRefusedFailed;
      if (stopped[1] === 'sexual') return words.videoStoppedSexual;
      if (stopped[1] === 'violence') return words.videoStoppedViolence;
      if (stopped[1] === 'hate') return words.videoStoppedHate;
      return words.videoStopped;
    }
    if (up.state === 'ended') return keepers.videoEnded;
    if (up.state === 'tooLarge') return keepers.videoTooLarge(Math.floor(up.maxFileBytes / 1_073_741_824));
    if (up.state === 'limit') {
      const reached = words.videoLimitReached(up.perDay);
      const left = up.nextAt === null ? Number.NaN : Date.parse(up.nextAt) - Date.now();
      if (Number.isNaN(left)) return reached;
      const minutes = Math.max(1, Math.ceil(left / 60_000));
      return `${reached} ${minutes < 60 ? words.videoMoreInMinutes(minutes) : words.videoMoreInHours(Math.round(minutes / 60))}`;
    }
    if (up.reason === 'license not paid') return words.licenseNotPaid;
    if (up.reason === 'too many posts today') return words.tooManyPosts;
    return keepers.videoFailed;
  }
}
