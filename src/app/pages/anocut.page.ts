import { TextFieldModule } from '@angular/cdk/text-field';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { askConfirm } from '../components/confirm-dialog.component';
import { VideoPlayerComponent } from '../components/video-player.component';
import { AnoCutRow, AnoCutService } from '../services/anocut.service';
import { LanguageService } from '../services/language.service';
import { AnoCutFaceEffect } from '../services/masterpod-api.service';
import { videoLength } from '../video-file';

/** Where a video of the edit stands when its row is written in red: it cannot be used as it is, and the member takes it out. */
const UNUSABLE = new Set<AnoCutRow['state']>(['stopped', 'notAVideo', 'tooLong', 'failed']);

/** Where a video of the edit stands while its file is on its way, or waits to be sent. */
const ON_ITS_WAY = new Set<AnoCutRow['state']>(['queued', 'uploading', 'waiting', 'full']);

/**
 * anoCut, the wallet's video editor, at /joy/anocut. It is reached by the
 * icon anoCut of the Joy screen (joy-home.page), and by the two
 * notifications that a video is ready and that a video could not be
 * made. A member picks up to five videos, taps what should be done with
 * them, may write one sentence to Joy for anything else, and gets one
 * edited video back. Everything that the page shows is held by
 * anocut.service, which lives longer than the page: an upload goes on
 * while the member looks at another page of the wallet, and what was
 * tapped and written is still there on the way back.
 *
 * When the page opens it reads /get-anocut: the page's numbers, the
 * categories of the library, whether a sentence can be written, and the
 * pod's edit when it has one. A read that fails shows its reason with
 * Retry. What the page shows then follows where the edit stands.
 *
 * NO EDIT, OR ONE THAT WAS NOT STARTED. Pick videos opens the phone's
 * own picker for videos. The page lists the picked videos in the order
 * in which they are joined, each with its length and where it stands:
 * waiting for its turn, the percent that has arrived, being prepared,
 * ready, or why it cannot be used; and each with a cross that takes it
 * out. A video that would make the videos together too long, a video
 * beyond the number that an edit takes and a file that is too large are
 * left out, and the page says so. Under the videos stand the five
 * things to tap: three tick boxes, for cutting the pauses, removing the
 * background noise and captions of what is said; the music categories
 * in their two groups, mood and style, as chips, of which a member taps
 * as many as the masterpod names; and the categories of the face
 * effects as chips. A tap on one of those shows twelve of its face
 * effects as small pictures with their names, Show others brings twelve
 * others in their place, a tap on an effect chooses it, and a tap on the
 * chosen one takes it away again. The chosen effect stands above the
 * categories with a cross of its own. While the masterpod can have a
 * sentence read, a box for one sentence to Joy follows, under a line
 * that says what such a sentence can ask for. The page's one button
 * starts the edit, and it is off until every video is ready.
 *
 * AN EDIT THAT IS BEING MADE. The page says where it stands: waiting,
 * with how many edits are in front of it, reading the videos, Joy
 * reading the sentence, or making the video; and that the member can
 * leave the wallet and gets a notification. Nothing can be changed.
 *
 * AN EDIT THAT IS READY. The finished video stands in the wallet's
 * player (components/video-player), with one button under it,
 * Download, which reads the whole video, shows how far that is, and
 * hands the file over: through the share sheet on an iPhone or an iPad,
 * with the sentence that Download is to be tapped again when the phone
 * would not open its sheet, and as a plain download everywhere else.
 * Under it stands what Joy did: the AI model's two sentences as they
 * came, and the editing program's facts in the page's own words: how
 * many pauses were cut, what was cut because of the sentence, what
 * became of the music, and each thing that was left out, with why. The
 * videos and
 * what was tapped stand under that, the videos with no cross: the
 * member changes what is tapped or the sentence and makes the video
 * again from the same videos, or starts over with new ones, which
 * deletes the edit after a box that asks.
 *
 * AN EDIT THAT FAILED reads the same without a video, and one whose
 * files are no longer there has Start over alone.
 */
@Component({
  selector: 'app-anocut-page',
  imports: [FormsModule, TextFieldModule, MatButtonModule, MatCardModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, VideoPlayerComponent],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().anocut.title }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        @if (anocut.opened(); as now) {
          @switch (view()) {
            @case ('working') {
              <p class="status" role="status">{{ stepText() }}</p>
              <mat-progress-bar mode="indeterminate" />
              <p>{{ t().anocut.leave }}</p>
            }
            @case ('ready') {
              <p class="status" role="status">{{ t().anocut.ready }}</p>
              @if (anocut.edit()?.video; as video) {
                <app-video-player [milliseconds]="video.seconds * 1000" [ratio]="video.width + ' / ' + video.height" [label]="t().anocut.ready" [start]="anocut.startPlay" address="/anocut-play/" [end]="anocut.endPlay" [held]="anocut.downloading() !== null" />
              }
              <div class="buttons">
                <button mat-flat-button type="button" (click)="anocut.download()" [disabled]="anocut.downloading() !== null"><mat-icon>download</mat-icon>{{ t().anocut.download }}</button>
              </div>
              @if (anocut.downloading(); as down) {
                <p class="notice" role="status">{{ t().anocut.downloading(share(down.read, down.of)) }}</p>
                <mat-progress-bar mode="determinate" [value]="share(down.read, down.of)" />
              }
              @if (anocut.sheetRefused()) {
                <p class="notice" role="status">{{ t().anocut.downloadReady }}</p>
              }
              @if (anocut.downloadFailed()) {
                <p class="error">{{ t().anocut.downloadFailed }}</p>
              }
              @if (doneLines().length > 0) {
                <h2>{{ t().anocut.whatJoyDid }}</h2>
                @for (line of doneLines(); track $index) {
                  <p class="done">{{ line }}</p>
                }
              }
            }
            @case ('failed') {
              <p class="error status" role="status">{{ t().anocut.failed }}</p>
            }
            @case ('gone') {
              <p class="error status" role="status">{{ t().anocut.gone }}</p>
              <div class="buttons">
                <button mat-flat-button type="button" (click)="anocut.startOver()" [disabled]="anocut.busy()">{{ t().anocut.startOver }}</button>
              </div>
            }
            @default {
              <p>{{ t().anocut.what(now.limits.videos, minutes(now.limits.maxSeconds)) }}</p>
            }
          }
          @if (view() !== 'working' && view() !== 'gone') {
            @if (anocut.videos().length > 0) {
              <h2>{{ t().anocut.videos }}</h2>
              @for (row of anocut.videos(); track row.place; let i = $index) {
                <div class="video">
                  <span class="number">{{ i + 1 }}</span>
                  <span class="texts">
                    <span class="name">{{ t().anocut.video(i + 1, row.seconds === null ? '' : length(row.seconds)) }}</span>
                    <span class="where" [class.error]="unusable(row)" role="status">{{ rowText(row) }}</span>
                    @if (row.state === 'uploading' || row.state === 'waiting' || row.state === 'full') {
                      <mat-progress-bar mode="determinate" [value]="share(row.sent, row.bytes)" />
                    } @else if (row.state === 'preparing' || row.state === 'removing') {
                      <mat-progress-bar mode="indeterminate" />
                    }
                  </span>
                  @if (view() === 'editor' && row.state !== 'removing') {
                    <button mat-icon-button type="button" (click)="anocut.takeOut(row.place)" [attr.aria-label]="t().anocut.takeOut(i + 1)"><mat-icon>close</mat-icon></button>
                  }
                </div>
              }
              @if (anocut.videos().length > 1) {
                <p class="muted">{{ t().anocut.joined }}</p>
              }
            }
            @if (view() === 'editor') {
              @if (anocut.videos().length < now.limits.videos) {
                <div class="buttons">
                  <input #file type="file" name="videos" accept="video/*" multiple hidden (change)="picked($event)" />
                  <button mat-stroked-button type="button" (click)="file.click()" [disabled]="anocut.reading()"><mat-icon>video_library</mat-icon>{{ t().anocut.pick }}</button>
                </div>
              }
              @if (anocut.reading()) {
                <mat-progress-bar mode="indeterminate" />
              }
              @if (onTheirWay()) {
                <p class="notice">{{ t().anocut.keepOpen }}</p>
              }
              @if (anocut.leftOut(); as out) {
                @if (out.many) {
                  <p class="error">{{ t().anocut.leftOutMany(now.limits.videos) }}</p>
                }
                @if (out.long) {
                  <p class="error">{{ t().anocut.leftOutLong(minutes(now.limits.maxSeconds)) }}</p>
                }
                @if (out.large) {
                  <p class="error">{{ t().anocut.leftOutLarge(gigabytes(now.limits.maxFileBytes)) }}</p>
                }
              }
            }
            <h2>{{ t().anocut.clicksTitle }}</h2>
            <mat-checkbox [checked]="anocut.clicks().pauses" (change)="anocut.setClick('pauses', $event.checked)" [disabled]="anocut.busy()">{{ t().anocut.pauses }}</mat-checkbox>
            <mat-checkbox [checked]="anocut.clicks().noise" (change)="anocut.setClick('noise', $event.checked)" [disabled]="anocut.busy()">{{ t().anocut.noise }}</mat-checkbox>
            <mat-checkbox [checked]="anocut.clicks().captions" (change)="anocut.setClick('captions', $event.checked)" [disabled]="anocut.busy()">{{ t().anocut.captions }}</mat-checkbox>
            @if (now.mood.length > 0 || now.style.length > 0) {
              <h3>{{ t().anocut.music }}</h3>
              <p class="muted">{{ t().anocut.musicWhat(now.limits.musicCategories) }}</p>
              @for (group of [{ label: t().anocut.mood, list: now.mood }, { label: t().anocut.style, list: now.style }]; track $index) {
                @if (group.list.length > 0) {
                  <p class="group">{{ group.label }}</p>
                  <div class="chips">
                    @for (category of group.list; track category.id) {
                      <button type="button" class="chip" [class.on]="anocut.clicks().music.includes(category.id)" (click)="anocut.toggleMusic(category.id)" [disabled]="anocut.busy() || (anocut.clicks().music.length >= now.limits.musicCategories && !anocut.clicks().music.includes(category.id))" [attr.aria-pressed]="anocut.clicks().music.includes(category.id)">{{ named(category) }}</button>
                    }
                  </div>
                }
              }
            }
            @if (now.face.length > 0 || anocut.clicks().face !== null) {
              <h3>{{ t().anocut.face }}</h3>
              @if (anocut.clicks().face !== null) {
                <div class="chosen">
                  @if (anocut.face(); as effect) {
                    <img [src]="'data:image/webp;base64,' + effect.picture" alt="" />
                  }
                  <span>{{ t().anocut.faceChosen(chosenName()) }}</span>
                  <button mat-icon-button type="button" (click)="anocut.dropFace()" [disabled]="anocut.busy()" [attr.aria-label]="t().anocut.faceTakeAway"><mat-icon>close</mat-icon></button>
                </div>
              }
              @if (now.face.length > 0) {
                <p class="muted">{{ t().anocut.faceWhat }}</p>
                <div class="chips">
                  @for (category of now.face; track category.id) {
                    <button type="button" class="chip" [class.on]="faceCategory() === category.id" (click)="openFace(category.id)" [attr.aria-pressed]="faceCategory() === category.id">{{ named(category) }}</button>
                  }
                </div>
              }
              @if (faceCategory() !== null) {
                @if (faceLoading()) {
                  <mat-progress-bar mode="indeterminate" />
                }
                @if (faceFailed()) {
                  <p class="error">{{ t().anocut.faceFailed }}</p>
                }
                <div class="effects">
                  @for (effect of faceEffects(); track effect.id) {
                    <button type="button" class="effect" [class.on]="anocut.clicks().face === effect.id" (click)="anocut.toggleFace(effect)" [disabled]="anocut.busy()" [attr.aria-pressed]="anocut.clicks().face === effect.id">
                      <img [src]="'data:image/webp;base64,' + effect.picture" alt="" />
                      <span>{{ named(effect) }}</span>
                    </button>
                  }
                </div>
                @if (faceTotal() > faceEffects().length) {
                  <button mat-button type="button" (click)="showOthers()" [disabled]="faceLoading()">{{ t().anocut.showOthers }}</button>
                }
              }
            }
            @if (now.sentences) {
              <h3>{{ t().anocut.sentenceTitle }}</h3>
              <p class="muted">{{ t().anocut.sentenceWhat }}</p>
              <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
                <mat-label>{{ t().anocut.sentenceLabel }}</mat-label>
                <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="2" cdkAutosizeMaxRows="6" name="sentence" [maxlength]="now.limits.sentenceChars" [ngModel]="anocut.sentence()" (ngModelChange)="anocut.sentence.set($event)" [disabled]="anocut.busy()"></textarea>
              </mat-form-field>
              <p class="muted">{{ t().anocut.sentenceNotice }}</p>
            }
            <div class="buttons">
              <button mat-flat-button type="button" (click)="anocut.start()" [disabled]="!canStart()">{{ view() === 'editor' ? t().anocut.start : t().anocut.again }}</button>
              @if (view() !== 'editor') {
                <button mat-stroked-button type="button" (click)="startOver()" [disabled]="anocut.busy()">{{ t().anocut.startOver }}</button>
              }
            </div>
          }
          @if (anocut.busy()) {
            <mat-progress-bar mode="indeterminate" />
          }
          @if (anocut.error(); as text) {
            <p class="error">{{ text }}</p>
          }
          @if (view() !== 'gone') {
            <p class="muted kept">{{ t().anocut.kept }}</p>
          }
        } @else if (anocut.openFailed(); as text) {
          <p class="error">{{ text }}</p>
          <button mat-button type="button" (click)="anocut.open()">{{ t().common.retry }}</button>
        } @else {
          <mat-progress-bar mode="indeterminate" />
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    h2 { font-size: 1.1rem; font-weight: 500; margin: 20px 0 4px; }
    h3 { font-size: 0.95rem; font-weight: 500; margin: 16px 0 4px; }
    p { overflow-wrap: anywhere; }
    .status { font-weight: 500; margin: 12px 0 8px; }
    .notice { font-weight: 500; margin: 8px 0; }
    .done { margin: 0 0 8px; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 12px 0 4px; }
    .video { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-top: 1px solid var(--mat-sys-outline-variant); }
    .number { flex: none; width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 14px; background: var(--mat-sys-secondary-container); color: var(--mat-sys-on-secondary-container); }
    .texts { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; overflow-wrap: anywhere; }
    .name { font-weight: 500; }
    .where { font-size: 14px; color: var(--mat-sys-on-surface-variant); }
    mat-checkbox { display: block; margin-left: -11px; }
    .group { margin: 8px 0 6px; font-size: 13px; color: var(--mat-sys-on-surface-variant); }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 8px; }
    .chip { font: inherit; font-size: 14px; padding: 6px 12px; border-radius: 16px; border: 1px solid var(--mat-sys-outline); background: transparent; color: var(--mat-sys-on-surface); cursor: pointer; max-width: 100%; overflow-wrap: anywhere; }
    .chip.on, .effect.on { background: var(--mat-sys-primary); color: var(--mat-sys-on-primary); border-color: var(--mat-sys-primary); }
    .chip:disabled, .effect:disabled { opacity: 0.5; cursor: default; }
    .chosen { display: flex; align-items: center; gap: 8px; min-width: 0; overflow-wrap: anywhere; }
    .chosen img { flex: none; width: 40px; height: 40px; object-fit: contain; }
    .chosen span { flex: 1; min-width: 0; }
    .effects { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 8px; margin: 8px 0; }
    .effect { display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 0; padding: 8px 4px; font: inherit; font-size: 12px; line-height: 1.3; border-radius: 12px; border: 1px solid var(--mat-sys-outline-variant); background: var(--mat-sys-surface-container); color: var(--mat-sys-on-surface); cursor: pointer; overflow-wrap: anywhere; }
    .effect img { width: 64px; height: 64px; object-fit: contain; }
    .wide { width: 100%; }
    .kept { margin: 16px 0 0; font-size: 13px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error, .where.error { color: var(--mat-sys-error); }
  `,
})
export class AnoCutPage {
  protected readonly anocut = inject(AnoCutService);
  private readonly dialog = inject(MatDialog);
  private readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  /** The category of face effects that is open; null while none is. */
  protected readonly faceCategory = signal<string | null>(null);
  /** The face effects of the open category that are on the screen: twelve at the most. */
  protected readonly faceEffects = signal<AnoCutFaceEffect[]>([]);
  /** How many face effects the open category holds, as the masterpod said it last. */
  protected readonly faceTotal = signal(0);
  /** Face effects are being read. */
  protected readonly faceLoading = signal(false);
  /** The last read of face effects did not come. */
  protected readonly faceFailed = signal(false);
  /** The ids of the face effects of the open category that the page has shown: the masterpod is told them, so that Show others brings others. */
  private faceSeen: string[] = [];
  /** The reads of face effects counted, so an answer for a category that is no longer open, or that comes after the page was left, is dropped. */
  private faceReads = 0;

  /** What the page shows, by where the edit stands: the editor for a pod with no edit and for an edit that was not started; an edit that is being made; one that is ready; one that failed; and one whose files are no longer there. */
  protected readonly view = computed<'editor' | 'working' | 'ready' | 'failed' | 'gone'>(() => {
    const edit = this.anocut.edit();
    if (edit === null || edit.state === 'uploading') return 'editor';
    if (edit.state === 'failed') return edit.why === 'gone' ? 'gone' : 'failed';
    return edit.state;
  });

  /** True while a video's file is on its way, or waits to be sent: the page asks the member to keep the wallet open. */
  protected readonly onTheirWay = computed(() => this.anocut.videos().some((row) => ON_ITS_WAY.has(row.state)));

  /** True when the edit can be started: it has a video, every video is ready, and no request of the page's button is on its way. */
  protected readonly canStart = computed(() => {
    const rows = this.anocut.videos();
    return !this.anocut.busy() && rows.length > 0 && rows.every((row) => row.state === 'done');
  });

  /**
   * What stands under the finished video: the AI model's two sentences,
   * as they came; and the editing program's facts in the page's own
   * words: the pauses that were cut, the stretches that were cut
   * because of the sentence, with their times in the joined videos,
   * what became of the
   * music, and each thing that was left out, with why. A thing or a
   * reason that the dictionary does not know is worded without its
   * name: the page shows no word of the editing program's own.
   */
  protected readonly doneLines = computed(() => {
    const edit = this.anocut.edit();
    const words = this.t().anocut;
    const lines: string[] = [];
    if (edit === null || edit.state !== 'ready') return lines;
    if (edit.joy?.did) lines.push(edit.joy.did);
    if (edit.joy?.couldNot) lines.push(edit.joy.couldNot);
    const made = edit.made;
    if (made === null) return lines;
    if (made.pauses !== null && made.pauses.count > 0) lines.push(words.pausesCut(made.pauses.count, made.pauses.seconds.toLocaleString(this.lang.tag(), { maximumFractionDigits: 1 })));
    else if (made.pauses !== null && edit.clicks?.pauses === true) lines.push(words.noPauses);
    if (made.cuts.length > 0) lines.push(words.cutForSentence(made.cuts.map((cut) => words.span(this.length(cut.from), this.length(cut.to))).join(', ')));
    if (made.music !== null) lines.push(!made.music.found ? words.musicNone : made.music.missing.length === 0 ? words.musicAdded : words.musicPartly(made.music.missing.map((id) => this.musicName(id)).join(', ')));
    for (const one of made.leftOut) lines.push(words.leftOut(Object.hasOwn(words.kinds, one.kind) ? words.kinds[one.kind] : words.kindUnknown, Object.hasOwn(words.whys, one.why) ? words.whys[one.why] : words.whyUnknown));
    return lines;
  });

  constructor() {
    void this.anocut.open();
    inject(DestroyRef).onDestroy(() => {
      this.faceReads += 1;
      this.anocut.leave();
    });
  }

  /** The phone's picker handed videos over: they go to anocut.service, which reads each one's length and takes the ones that fit. The picker is emptied, so that the same video can be picked again. */
  protected picked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    void this.anocut.pick(files);
  }

  /** A tap on a category of face effects: twelve of its effects are read and shown. A tap on the open category closes it. */
  protected async openFace(category: string): Promise<void> {
    this.faceReads += 1;
    this.faceEffects.set([]);
    this.faceTotal.set(0);
    this.faceSeen = [];
    this.faceLoading.set(false);
    this.faceFailed.set(false);
    if (this.faceCategory() === category) {
      this.faceCategory.set(null);
      return;
    }
    this.faceCategory.set(category);
    await this.readFace();
  }

  /** Show others: twelve other face effects of the open category take the place of the ones on the screen. */
  protected showOthers(): Promise<void> {
    return this.readFace();
  }

  /** Reads twelve face effects of the open category that the page has not shown. Once every effect of the category was shown, the round begins anew: only the ones on the screen are named as shown then, so that the next twelve are others again. */
  private async readFace(): Promise<void> {
    const category = this.faceCategory();
    if (category === null) return;
    const read = ++this.faceReads;
    this.faceLoading.set(true);
    this.faceFailed.set(false);
    if (this.faceTotal() > 0 && this.faceSeen.length >= this.faceTotal()) this.faceSeen = this.faceEffects().map((effect) => effect.id);
    const found = await this.anocut.faceEffects(category, this.faceSeen);
    if (read !== this.faceReads) return;
    this.faceLoading.set(false);
    if (found === null) {
      this.faceFailed.set(true);
      return;
    }
    this.faceEffects.set(found.effects);
    this.faceTotal.set(found.total);
    this.faceSeen = [...new Set([...this.faceSeen, ...found.effects.map((effect) => effect.id)])];
  }

  /** Start over with new videos: a box asks first, since the videos, and the finished video when there is one, are deleted and cannot be brought back. */
  protected async startOver(): Promise<void> {
    const words = this.t().anocut;
    const notes = this.view() === 'ready' ? [words.startOverText, words.startOverFinished] : [words.startOverText];
    if (await askConfirm(this.dialog, { title: words.startOverTitle, lines: [], notes, confirmLabel: words.startOver, danger: true })) void this.anocut.startOver();
  }

  /** The name of a category or of a face effect in the language on the screen. */
  protected named(thing: { en: string; th: string }): string {
    return this.lang.language() === 'th' ? thing.th : thing.en;
  }

  /** The name of the chosen face effect, or nothing when the edit names it by its id alone. */
  protected chosenName(): string {
    const effect = this.anocut.face();
    return effect === null ? '' : this.named(effect);
  }

  /** The name of a music category by its id, in the language on the screen; the id itself for a category that the library no longer lists. */
  private musicName(id: string): string {
    const now = this.anocut.opened();
    const category = now === null ? undefined : [...now.mood, ...now.style].find((one) => one.id === id);
    return category === undefined ? id : this.named(category);
  }

  /** Where one video stands, as its row says it. */
  protected rowText(row: AnoCutRow): string {
    const words = this.t().anocut;
    switch (row.state) {
      case 'queued':
        return words.queued;
      case 'uploading':
        return row.minutesLeft === null ? words.uploading(this.share(row.sent, row.bytes)) : words.uploadingLeft(this.share(row.sent, row.bytes), row.minutesLeft);
      case 'waiting':
        return words.waitingConnection;
      case 'full':
        return words.full;
      case 'preparing':
        return words.preparing;
      case 'done':
        return words.videoReady;
      case 'stopped':
        return words.stopped;
      case 'notAVideo':
        return words.notAVideo;
      case 'tooLong':
        return words.videoTooLong;
      case 'removing':
        return words.takingOut;
      default:
        return words.videoFailed;
    }
  }

  /** True for a video that cannot be used as it is: its row is written in red. */
  protected unusable(row: AnoCutRow): boolean {
    return UNUSABLE.has(row.state);
  }

  /** Where an edit that is being made stands, as the page says it. */
  protected stepText(): string {
    const edit = this.anocut.edit();
    const words = this.t().anocut;
    if (edit?.step === 'waiting') return edit.before !== null && edit.before > 0 ? words.stepBehind(edit.before) : words.stepWaiting;
    if (edit?.step === 'reading') return words.stepReading;
    if (edit?.step === 'asking') return words.stepAsking;
    if (edit?.step === 'making') return words.stepMaking;
    return words.stepUnknown;
  }

  /** How much of something has arrived, in whole percent. */
  protected share(part: number, of: number): number {
    return of > 0 ? Math.min(100, Math.floor((part / of) * 100)) : 0;
  }

  /** A length in seconds as a player shows it: 2:26. */
  protected length(seconds: number): string {
    return videoLength(seconds * 1000);
  }

  /** Seconds as the whole minutes that a sentence names. */
  protected minutes(seconds: number): number {
    return Math.floor(seconds / 60);
  }

  /** Bytes as the whole gigabytes of 1,073,741,824 bytes that a sentence names. */
  protected gigabytes(bytes: number): number {
    return Math.floor(bytes / 1_073_741_824);
  }
}
