import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { KeeperVideosService, VideoUpload } from '../services/keeper-videos.service';
import { KeepersService, UploadPhoto, whole } from '../services/keepers.service';
import { LanguageService } from '../services/language.service';
import { reasonOf } from '../services/log.service';
import { KeeperTags, MasterpodApiService, VideoLimits } from '../services/masterpod-api.service';
import { videoFacts, videoLength } from '../video-file';

/** A keeper takes at most this many tags of the member's own, each of at most this many characters: the masterpod's limits. The box takes no more letters, and at this many tags it is switched off. */
const TAGS_MAX = 10;
const TAG_MAX_CHARS = 40;

/** Where a photo of the upload stands when it was not saved and has a line of its own that says why. */
const NOT_SAVED_WITH_A_LINE = new Set<UploadPhoto['state']>(['failed', 'wrongKind', 'tooLarge', 'unreadable']);

/** What no tag holds: a control character, or a line break of any kind. */
const NOT_IN_A_TAG = /[\p{Cc}\p{Zl}\p{Zp}]/gu;

/**
 * The Upload keepers page, at /anopod/upload: a person saves photos, or
 * one video, as keepers. A keeper is a photo or a video that a person
 * keeps on their anoPod for a long time. The page is reached from the
 * anoPod page's button.
 *
 * When it opens with no upload under way, it reads /list-keeper-tags:
 * the person's own tags, the most used first; how many photos one upload
 * takes and how many keepers a pod saves in 24 hours; how many the pod
 * can still save now; and when the next one becomes free. A read that
 * fails shows its reason with Retry. The page says what happens to a
 * photo and names the two limits. A pod that can save none now reads
 * when it can save more, and has no button. A pod that can save fewer
 * than one upload takes reads how many.
 *
 * Pick photos opens the phone's own photo picker. A pick of more photos
 * than one upload takes, or of more than the pod can save now, is not
 * taken, and the page says why. A pick that is taken shows how many
 * photos it is and the part Tags: the person's own tags as chips, a box
 * for a new tag and Add. A tap on a chip puts its tag on every picked
 * photo, and a second tap takes it off. A new tag has TAG_MAX_CHARS
 * characters at the most, and TAGS_MAX tags go on a photo at the most:
 * with that many chosen, the box, Add and the chips that are not chosen
 * are off. Save hands the files and the tags to keepers.service, which
 * sends them two at a time, each as the picked file itself.
 *
 * From then on the page shows the upload as that service holds it, also
 * when the person left the page meanwhile and came back: which photo is
 * on its way, each saved photo small with a tick, and for each photo that
 * was not saved one line with why and, where sending it again can help,
 * Try again. The small picture is the picked file itself, which the
 * browser scales down; a file that the browser cannot show has none. A
 * file that is no JPEG, PNG or WebP, a file that is too large, and a file
 * that could not be read as a picture each have a sentence of their own
 * and no Try again. When the masterpod says that
 * the pod has saved its keepers of 24 hours, the upload stops and the
 * page says when the pod can save more; a photo that was stopped so has
 * no line of its own, and is counted among the ones that were not saved.
 * At the end the page says how many were saved and how many were not,
 * with See your keepers, which also ends a search that stood on that
 * page, so that the list is what shows there, and Upload more, which
 * puts the upload away and reads /list-keeper-tags again.
 *
 * A VIDEO. While the masterpod has videos on (/list-keeper-tags hands
 * `video`), the page names the longest video and has a second button,
 * Pick a video, which opens the phone's own picker for one video. The
 * page reads the picked video's length with a player of its own, before
 * a byte is sent: a video that is a second or more longer than the
 * longest, and a file of more bytes than the masterpod takes, is not
 * taken, and the page says why. A length that the browser cannot read
 * does not stop the pick: the converting server says what the file is.
 * A pick of a video takes the place of picked photos, and the other way
 * round. The tags are chosen as for photos, and Save hands the file and
 * the tags to keeper-videos.service.
 *
 * From then on the page shows the video's upload as that service holds
 * it, in front of everything else: a bar with the percent that the
 * masterpod has and, once it can be told, about how many minutes are
 * left; a line more while a part waits to be sent again; at 100 percent
 * the sentence that the video is uploaded and is being converted, and
 * that the wallet can be closed; and at the end that the video is saved,
 * or why it was not. See your keepers and Upload more stand under it
 * once no part is on its way. A pod that has its video keepers of 24
 * hours reads when it can save more, and has no button for a video.
 *
 * The notification that a video was not saved leads here with the
 * video's id in the address (`video`): the page then asks where that
 * video stands and shows why it was not saved.
 */
@Component({
  selector: 'app-keepers-upload-page',
  imports: [RouterLink, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().keepers.uploadTitle }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        @if (videos.upload(); as up) {
          @if (up.state === 'uploading' || up.state === 'waiting') {
            <p class="status" role="status">{{ uploadingText(up) }}</p>
            <mat-progress-bar mode="determinate" [value]="percent(up)" />
            @if (up.state === 'waiting') {
              <p class="notice">{{ t().keepers.videoWaiting }}</p>
            }
          } @else if (up.state === 'converting') {
            <p class="status" role="status">{{ t().keepers.videoUploaded }}</p>
            <mat-progress-bar mode="indeterminate" />
          } @else if (up.state === 'saved') {
            <p class="status" role="status">{{ t().keepers.videoSaved }}</p>
          } @else {
            <p class="error" role="status">{{ videoWhy(up) }}</p>
          }
          @if (up.state !== 'uploading' && up.state !== 'waiting') {
            <div class="buttons">
              <a mat-flat-button routerLink="/anopod/keepers" (click)="keepers.endSearch()">{{ t().keepers.seeYours }}</a>
              <button mat-stroked-button type="button" (click)="uploadMore()">{{ t().keepers.uploadMore }}</button>
            </div>
          }
        } @else if (keepers.photos().length > 0) {
          @if (keepers.saving()) {
            <p class="status" role="status">{{ t().keepers.saving(position(), keepers.photos().length) }}</p>
            <mat-progress-bar mode="indeterminate" />
          } @else {
            <p class="status" role="status">{{ notSaved() === 0 ? t().keepers.saved(saved().length) : t().keepers.savedSome(saved().length, notSaved()) }}</p>
          }
          @if (keepers.stopped()) {
            <p class="notice">{{ limitText(keepers.perDay(), keepers.nextAt()) }}</p>
          }
          @if (saved().length > 0) {
            <div class="saved">
              @for (photo of saved(); track photo.keeperId) {
                <span class="small">
                  @if (photo.picture; as address) {
                    <img [src]="address" alt="" (error)="keepers.noPicture(photo.keeperId)" />
                  }
                  <mat-icon class="tick">check_circle</mat-icon>
                </span>
              }
            </div>
          }
          @for (photo of failed(); track photo.keeperId) {
            <div class="failed">
              @if (photo.picture; as address) {
                <span class="small"><img [src]="address" alt="" (error)="keepers.noPicture(photo.keeperId)" /></span>
              }
              <span class="why">{{ why(photo) }}</span>
              @if (photo.state === 'failed') {
                <button mat-stroked-button type="button" (click)="keepers.tryAgain(photo.keeperId)">{{ t().keepers.tryAgain }}</button>
              }
            </div>
          }
          @if (!keepers.saving()) {
            <div class="buttons">
              <a mat-flat-button routerLink="/anopod/keepers" (click)="keepers.endSearch()">{{ t().keepers.seeYours }}</a>
              <button mat-stroked-button type="button" (click)="uploadMore()">{{ t().keepers.uploadMore }}</button>
            </div>
          }
        } @else if (limits(); as limit) {
          <p>{{ t().keepers.uploadWhat }}</p>
          <p>{{ t().keepers.limits(limit.perUpload, limit.perDay) }}</p>
          @if (limit.left <= 0) {
            <p class="notice">{{ limitText(limit.perDay, limit.nextAt) }}</p>
          } @else if (limit.left < limit.perUpload) {
            <p>{{ t().keepers.left(limit.left) }}</p>
          }
          @if (limit.video; as video) {
            <p>{{ t().keepers.videoWhat(minutes(video.maxSeconds)) }}</p>
            @if (video.left <= 0) {
              <p class="notice">{{ videoLimitText(video.perDay, video.nextAt) }}</p>
            }
          }
          @if (limit.left > 0 || canPickVideo(limit)) {
            <div class="buttons">
              @if (limit.left > 0) {
                <input #file type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple hidden (change)="picked($event)" />
                <button mat-stroked-button type="button" (click)="file.click()"><mat-icon>add_photo_alternate</mat-icon>{{ t().keepers.pick }}</button>
              }
              @if (limit.video; as video) {
                @if (video.left > 0) {
                  <input #videoFile type="file" name="video" accept="video/*" hidden (change)="pickedVideo($event, video)" />
                  <button mat-stroked-button type="button" (click)="videoFile.click()" [disabled]="readingVideo()"><mat-icon>videocam</mat-icon>{{ t().keepers.pickVideo }}</button>
                }
              }
            </div>
            @if (readingVideo()) {
              <mat-progress-bar mode="indeterminate" />
            }
            @if (pickError(); as text) {
              <p class="error">{{ text }}</p>
            }
            @if (files().length > 0 || videoPick()) {
              @if (videoPick(); as one) {
                <p class="status">{{ t().keepers.videoPicked(one.milliseconds === null ? '' : length(one.milliseconds)) }}</p>
              } @else {
                <p class="status">{{ t().keepers.picked(files().length) }}</p>
              }
              <h2>{{ t().keepers.tags }}</h2>
              <p>{{ videoPick() ? t().keepers.videoTagsWhat : t().keepers.tagsWhat }}</p>
              <div class="new-tag">
                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-label>{{ t().keepers.newTag }}</mat-label>
                  <input matInput name="tag" [maxlength]="tagMaxChars" [ngModel]="newTag()" (ngModelChange)="newTag.set($event)" (keydown.enter)="addTag()" [disabled]="chosen().length >= tagsMax" autocomplete="off" />
                </mat-form-field>
                <button mat-stroked-button type="button" (click)="addTag()" [disabled]="chosen().length >= tagsMax || !newTag().trim()">{{ t().keepers.addTag }}</button>
              </div>
              @if (tags().length > 0) {
                <h3>{{ t().keepers.yourTags }}</h3>
                <div class="chips">
                  @for (tag of tags(); track tag) {
                    <button type="button" class="chip" [class.on]="chosen().includes(tag)" [attr.aria-pressed]="chosen().includes(tag)" (click)="toggle(tag)" [disabled]="!chosen().includes(tag) && chosen().length >= tagsMax">{{ tag }}</button>
                  }
                </div>
              }
              <div class="buttons">
                <button mat-flat-button type="button" (click)="save(limit)">{{ videoPick() ? t().keepers.saveVideo : t().keepers.save(files().length) }}</button>
              </div>
            }
          }
        } @else if (readError(); as text) {
          <p class="error">{{ text }}</p>
          <button mat-button type="button" (click)="readLimits()">{{ t().common.retry }}</button>
        } @else {
          <mat-progress-bar mode="indeterminate" />
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    h2 { font-size: 1.1rem; font-weight: 500; margin: 20px 0 4px; }
    h3 { font-size: 0.95rem; font-weight: 500; margin: 16px 0 6px; }
    .status { font-weight: 500; margin: 12px 0 8px; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 12px 0 4px; }
    .new-tag { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .new-tag mat-form-field { flex: 1; min-width: 160px; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .chip { font: inherit; font-size: 14px; padding: 6px 12px; border-radius: 16px; border: 1px solid var(--mat-sys-outline); background: transparent; color: var(--mat-sys-on-surface); cursor: pointer; max-width: 100%; overflow-wrap: anywhere; text-align: left; }
    .chip.on { background: var(--mat-sys-secondary-container); color: var(--mat-sys-on-secondary-container); border-color: var(--mat-sys-secondary-container); }
    .chip:disabled { opacity: 0.5; cursor: default; }
    .saved { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
    .small { position: relative; display: block; flex: none; width: 72px; height: 72px; border-radius: 6px; overflow: hidden; background: var(--mat-sys-surface-container); }
    .small img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .tick { position: absolute; right: 2px; bottom: 2px; font-size: 20px; width: 20px; height: 20px; color: var(--mat-sys-primary); background: var(--mat-sys-surface); border-radius: 50%; }
    .failed { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 12px 0; }
    .why { flex: 1; min-width: 160px; color: var(--mat-sys-error); }
    .notice { font-weight: 500; }
    .error { color: var(--mat-sys-error); }
  `,
})
export class KeepersUploadPage {
  /** From the address, when a notification led here: the id of a video whose outcome the page shows. */
  readonly video = input<string>();

  protected readonly keepers = inject(KeepersService);
  protected readonly videos = inject(KeeperVideosService);
  private readonly api = inject(MasterpodApiService);
  protected readonly t = inject(LanguageService).words;

  protected readonly tagsMax = TAGS_MAX;
  protected readonly tagMaxChars = TAG_MAX_CHARS;

  /** What /list-keeper-tags answered; null until it has, and while it is read again. */
  protected readonly limits = signal<KeeperTags | null>(null);
  /** The reason of a read of /list-keeper-tags that failed. */
  protected readonly readError = signal<string | null>(null);
  /** The picked files, in the picker's order; empty until a pick was taken. */
  protected readonly files = signal<File[]>([]);
  /** Why the last pick was not taken. */
  protected readonly pickError = signal<string | null>(null);
  /** The picked video, with its length when the browser's player could read it; null until a video was picked and taken. */
  protected readonly videoPick = signal<{ file: File; milliseconds: number | null } | null>(null);
  /** The length of a picked video is being read: Pick a video is off. */
  protected readonly readingVideo = signal(false);
  /** What stands in the box New tag. */
  protected readonly newTag = signal('');
  /** The tags that the person added on this page, the newest first: they stand in front of the pod's own among the chips. */
  private readonly added = signal<string[]>([]);
  /** The tags that go on every picked photo, in the order in which they were chosen. */
  protected readonly chosen = signal<string[]>([]);
  /** The chips: the tags added on this page, then the pod's own, the most used first. */
  protected readonly tags = computed(() => [...this.added(), ...(this.limits()?.tags ?? []).filter((tag) => !this.added().includes(tag))]);

  /** The photos of the upload that are saved, and the ones that have a line of their own because they were not: a failed one and a file that is refused for what it is. */
  protected readonly saved = computed(() => this.keepers.photos().filter((photo) => photo.state === 'saved'));
  protected readonly failed = computed(() => this.keepers.photos().filter((photo) => NOT_SAVED_WITH_A_LINE.has(photo.state)));
  /** How many photos of the upload were not saved: the failed ones, the files that are refused, and the ones that the limit of 24 hours stopped. */
  protected readonly notSaved = computed(() => this.keepers.photos().filter((photo) => NOT_SAVED_WITH_A_LINE.has(photo.state) || photo.state === 'stopped').length);
  /** The number in "Saving X of N…": how many photos of the upload have had their turn, saved or not, and one more, never above N. Two photos are on their way at the same moment and the later one can be answered first, so the number goes by the photos that are done and not by the place of the one that travels: it moves on with every photo that gets its tick or its line. */
  protected readonly position = computed(() => {
    const photos = this.keepers.photos();
    const done = photos.filter((photo) => photo.state !== 'waiting' && photo.state !== 'saving').length;
    return Math.min(done + 1, photos.length);
  });

  /** The reads of /list-keeper-tags counted, so an answer that a later read overtook, or that comes after the page was left, is dropped. */
  private reads = 0;

  constructor() {
    if (this.keepers.photos().length === 0) void this.readLimits();
    // A notification led here for one video: where it stands is asked once, and shown as an upload that ended.
    effect(() => {
      const videoId = this.video();
      if (videoId !== undefined) untracked(() => void this.videos.look(videoId));
    });
    inject(DestroyRef).onDestroy(() => {
      this.reads += 1;
    });
  }

  /** Reads /list-keeper-tags: when the page opens with no upload under way, at Retry and at Upload more. */
  protected async readLimits(): Promise<void> {
    const read = ++this.reads;
    this.limits.set(null);
    this.readError.set(null);
    try {
      const res = await this.api.listKeeperTags();
      if (read !== this.reads) return;
      if (res.ok) this.limits.set(res.body);
      else this.readError.set(reasonOf(res));
    } catch (err) {
      if (read === this.reads) this.readError.set(err instanceof Error ? err.message : String(err));
    }
  }

  /** The phone's picker handed files over. More than one upload takes, or more than the pod can save now, and none is taken: the page says how many were picked and how many can be. A pick that is taken takes the place of the one before, and the chosen tags stay. */
  protected picked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    const limit = this.limits();
    if (limit === null || files.length === 0) return;
    this.pickError.set(null);
    if (files.length > limit.perUpload) {
      this.files.set([]);
      this.pickError.set(this.t().keepers.tooMany(files.length, limit.perUpload));
      return;
    }
    if (files.length > limit.left) {
      this.files.set([]);
      this.pickError.set(this.t().keepers.tooManyNow(files.length, limit.left));
      return;
    }
    this.videoPick.set(null);
    this.files.set(files);
  }

  /** The phone's picker handed a video over. A file of more bytes than the masterpod takes is not taken. Then the page's own player reads how long the video is: a video that is a second or more longer than the longest is not taken either. A pick that is taken takes the place of the one before, photos or a video, and the chosen tags stay. */
  protected async pickedVideo(event: Event, limit: VideoLimits): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file === undefined || this.readingVideo()) return;
    const read = this.reads;
    this.pickError.set(null);
    this.videoPick.set(null);
    this.files.set([]);
    if (file.size > limit.maxFileBytes) {
      this.pickError.set(this.t().keepers.videoTooLarge(Math.floor(limit.maxFileBytes / 1_073_741_824)));
      return;
    }
    this.readingVideo.set(true);
    const facts = await videoFacts(file);
    this.readingVideo.set(false);
    if (read !== this.reads) return;
    if (facts !== null && facts.seconds >= limit.maxSeconds + 1) {
      this.pickError.set(this.t().keepers.videoTooLong(this.minutes(limit.maxSeconds)));
      return;
    }
    this.videoPick.set({ file, milliseconds: facts === null ? null : Math.round(facts.seconds * 1000) });
  }

  /** Add, and the Enter key in the box: what the box holds becomes a tag, with the spaces around it cut off, and goes on the picked photos. A tag that stands among the chips already is chosen there and not added a second time. */
  protected addTag(): void {
    const tag = whole(this.newTag()).replace(NOT_IN_A_TAG, ' ').trim();
    if (tag === '' || Array.from(tag).length > TAG_MAX_CHARS || this.chosen().length >= TAGS_MAX) return;
    if (!this.tags().includes(tag)) this.added.update((list) => [tag, ...list]);
    if (!this.chosen().includes(tag)) this.chosen.update((list) => [...list, tag]);
    this.newTag.set('');
  }

  /** A tap on a chip: its tag goes on the picked photos, or comes off them. */
  protected toggle(tag: string): void {
    if (this.chosen().includes(tag)) this.chosen.update((list) => list.filter((one) => one !== tag));
    else if (this.chosen().length < TAGS_MAX) this.chosen.update((list) => [...list, tag]);
  }

  /** Save: the picked files and the chosen tags go to keepers.service, which sends them, or the picked video and the tags to keeper-videos.service, and the page shows the upload from then on. */
  protected save(limit: KeeperTags): void {
    const files = this.files();
    const video = this.videoPick();
    if (video !== null && limit.video) this.videos.start(video.file, this.chosen(), limit.video);
    else if (files.length > 0) this.keepers.startUpload(files, this.chosen(), limit.perDay, limit.maxPhotoBytes, limit.maxPhotoPixels);
    else return;
    this.videoPick.set(null);
    this.files.set([]);
    this.chosen.set([]);
    this.added.set([]);
    this.newTag.set('');
    this.pickError.set(null);
  }

  /** Why a photo was not saved, as its line says it: the sentence of a file that is no JPEG, PNG or WebP, of a file that is too large, with the masterpod's two limits in megabytes of 1,048,576 bytes and in megapixels, of a file that could not be read as a picture, and for every other photo that it could not be saved right now. */
  protected why(photo: UploadPhoto): string {
    const words = this.t().keepers;
    if (photo.state === 'wrongKind') return words.wrongKind;
    if (photo.state === 'tooLarge') return words.tooLarge(Math.floor(this.keepers.maxPhotoBytes() / 1_048_576), Math.floor(this.keepers.maxPhotoPixels() / 1_000_000));
    if (photo.state === 'unreadable') return words.unreadable;
    return words.photoFailed;
  }

  /** Upload more: the upload that ended is put away, and the page begins anew with a fresh read of the tags and of what the pod can still save. */
  protected uploadMore(): void {
    this.keepers.clearUpload();
    this.videos.clear();
    void this.readLimits();
  }

  /** True when the page has the button Pick a video: videos are on, and the pod can start one now. */
  protected canPickVideo(limit: KeeperTags): boolean {
    return limit.video !== undefined && limit.video !== null && limit.video.left > 0;
  }

  /** Seconds as the whole minutes that a sentence names. */
  protected minutes(seconds: number): number {
    return Math.floor(seconds / 60);
  }

  /** A picked video's length as it stands beside "1 video picked": 3:00. */
  protected length(milliseconds: number): string {
    return videoLength(milliseconds);
  }

  /** How much of the video's file the masterpod has, in whole percent. */
  protected percent(upload: VideoUpload): number {
    return upload.bytes > 0 ? Math.min(100, Math.floor((upload.sent / upload.bytes) * 100)) : 0;
  }

  /** The sentence over the bar: the percent and, once it can be told, about how many minutes are left. */
  protected uploadingText(upload: VideoUpload): string {
    const words = this.t().keepers;
    return upload.minutesLeft === null ? words.videoUploading(this.percent(upload)) : words.videoUploadingLeft(this.percent(upload), upload.minutesLeft);
  }

  /** Why a video was not saved, as the page says it: the masterpod's reason for a video that it refused, an upload that was stopped, the pod's video keepers of 24 hours, a file of too many bytes, or an upload that could not go on. */
  protected videoWhy(upload: VideoUpload): string {
    const words = this.t().keepers;
    if (upload.state === 'refused') return upload.reason === 'not a video' ? words.videoNotAVideo : upload.reason === 'too long' ? words.videoRefusedTooLong(this.minutes(upload.maxSeconds)) : words.videoRefusedFailed;
    if (upload.state === 'ended') return words.videoEnded;
    if (upload.state === 'limit') return this.videoLimitText(upload.perDay, upload.nextAt);
    if (upload.state === 'tooLarge') return words.videoTooLarge(Math.floor(upload.maxFileBytes / 1_073_741_824));
    return words.videoFailed;
  }

  /** The sentence of the videos' limit, as limitText says the photos'. */
  protected videoLimitText(perDay: number, nextAt: string | null): string {
    return this.withWhen(this.t().keepers.videoLimitReached(perDay), nextAt);
  }

  /** The sentence of the limit: that the pod has saved its keepers of 24 hours and, when the masterpod named the moment at which the next one becomes free, in about how long that is, in whole hours, or in minutes when it is under an hour. */
  protected limitText(perDay: number, nextAt: string | null): string {
    return this.withWhen(this.t().keepers.limitReached(perDay), nextAt);
  }

  /** A limit's sentence with, when the masterpod named the moment, in about how long the pod can save more. */
  private withWhen(reached: string, nextAt: string | null): string {
    const words = this.t().keepers;
    const left = nextAt === null ? Number.NaN : Date.parse(nextAt) - Date.now();
    if (Number.isNaN(left)) return reached;
    const minutes = Math.max(1, Math.ceil(left / 60_000));
    return `${reached} ${minutes < 60 ? words.moreInMinutes(minutes) : words.moreInHours(Math.round(minutes / 60))}`;
  }
}
