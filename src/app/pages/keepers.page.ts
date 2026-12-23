import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { Keeper, KeepersService, keeperDay } from '../services/keepers.service';
import { LanguageService } from '../services/language.service';
import { videoLength } from '../video-file';

/** A search's sentence has at most this many characters: the masterpod's limit. The box takes no more. */
const SENTENCE_MAX_CHARS = 1000;

/**
 * The Your keepers page, at /anopod/keepers: a person's keepers as small
 * pictures, and the search. It is reached from the anoPod page's button,
 * from See your keepers at the end of an upload, and from the link back
 * on the page of one keeper.
 *
 * Under the title stands the search box, and under it the keepers, the
 * newest first by the day each photo was taken, with how many there are
 * in all. Everything the page shows is held by keepers.service, so the
 * way back from one keeper shows the small pictures at once, at the
 * place where the person left them. The list is read 30 keepers at a
 * time (/list-keepers): a mark stands under the small pictures, and the
 * next 30 are asked for when the mark comes near the screen, within 800
 * pixels of the box that the wallet's pages scroll in. A read that fails
 * shows one sentence with Retry. A keeper whose small picture the
 * masterpod could not hand out, or that this wallet could not open, has
 * a grey square in its place and opens like every other. A video keeper
 * shows the video's still picture with a play mark and the video's
 * length on it.
 *
 * Search sends the sentence in the box (/search-keepers) and shows the
 * keepers that the masterpod answers in the place of the list: for a
 * sentence with words to search by, ten at a time, the ones that fit
 * the words best first, and none of the keepers that the masterpod
 * looked through left out. Show more stands under them while keepers
 * are left, and Show all keepers ends the search. A search that has no
 * keeper to show says so, and one that failed says that the search is
 * not answering.
 *
 * A tap on a small picture opens that keeper on a page of its own
 * (keeper.page).
 */
@Component({
  selector: 'app-keepers-page',
  imports: [RouterLink, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().keepers.yoursTitle }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        <form class="search" (ngSubmit)="keepers.search()">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <input matInput name="sentence" [maxlength]="sentenceMaxChars" [placeholder]="t().keepers.searchHint" [attr.aria-label]="t().keepers.searchHint" [ngModel]="keepers.sentence()" (ngModelChange)="keepers.sentence.set($event)" autocomplete="off" enterkeyhint="search" />
          </mat-form-field>
          <button mat-flat-button type="submit" [disabled]="keepers.searching() || !keepers.sentence().trim()">{{ t().common.search }}</button>
        </form>

        @if (keepers.searchOn()) {
          <div class="grid">
            @for (keeper of keepers.found(); track keeper.keeperId) {
              <a class="tile" [routerLink]="['/anopod/keepers', keeper.keeperId]" [attr.aria-label]="label(keeper)" (click)="leaving()">
                @if (keeper.picture; as address) {
                  <img [src]="address" [alt]="label(keeper)" />
                } @else {
                  <mat-icon>image_not_supported</mat-icon>
                }
                @if (keeper.videoMs !== null) {
                  <mat-icon class="play" aria-hidden="true">play_circle</mat-icon>
                  <span class="length" aria-hidden="true">{{ length(keeper.videoMs) }}</span>
                }
              </a>
            }
          </div>
          @if (keepers.searching()) {
            <p class="muted" role="status">{{ t().keepers.searching }}</p>
          } @else if (keepers.searchFailed()) {
            <p class="error">{{ t().keepers.searchFailed }}</p>
          } @else if (keepers.answered() && keepers.found().length === 0) {
            <p class="muted">{{ t().keepers.noneFit }}</p>
          }
          <div class="buttons">
            @if (keepers.foundMore() && !keepers.searching()) {
              <button mat-stroked-button type="button" (click)="keepers.showMore()">{{ t().keepers.showMore }}</button>
            }
            <button mat-button type="button" (click)="keepers.endSearch()">{{ t().keepers.showAll }}</button>
          </div>
        } @else {
          @if (keepers.total() === 0) {
            <p class="muted">{{ t().keepers.none }}</p>
          } @else if (keepers.total(); as total) {
            <p class="count">{{ t().keepers.count(total) }}</p>
          }
          <div class="grid">
            @for (keeper of keepers.keepers(); track keeper.keeperId) {
              <a class="tile" [routerLink]="['/anopod/keepers', keeper.keeperId]" [attr.aria-label]="label(keeper)" (click)="leaving()">
                @if (keeper.picture; as address) {
                  <img [src]="address" [alt]="label(keeper)" />
                } @else {
                  <mat-icon>image_not_supported</mat-icon>
                }
                @if (keeper.videoMs !== null) {
                  <mat-icon class="play" aria-hidden="true">play_circle</mat-icon>
                  <span class="length" aria-hidden="true">{{ length(keeper.videoMs) }}</span>
                }
              </a>
            }
          </div>
          @if (keepers.failed()) {
            <p class="error">{{ t().keepers.listFailed }}</p>
            <button mat-button type="button" (click)="keepers.read()">{{ t().common.retry }}</button>
          } @else if (keepers.reading()) {
            <mat-progress-bar mode="indeterminate" />
          }
          <span #mark class="mark"></span>
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .search { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 8px 0 12px; }
    .search mat-form-field { flex: 1; min-width: 260px; }
    .search input::placeholder { font-size: 14px; }
    .count { margin: 0 0 8px; color: var(--mat-sys-on-surface-variant); }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 4px; }
    .tile { position: relative; aspect-ratio: 1; display: flex; align-items: center; justify-content: center; overflow: hidden; border-radius: 4px; background: var(--mat-sys-surface-container); color: var(--mat-sys-on-surface-variant); text-decoration: none; }
    .tile img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .tile .play { position: absolute; left: 4px; bottom: 4px; width: 20px; height: 20px; font-size: 20px; color: #fff; text-shadow: 0 0 3px rgba(0, 0, 0, 0.8); }
    .tile .length { position: absolute; right: 4px; bottom: 4px; padding: 0 4px; border-radius: 3px; font-size: 12px; line-height: 18px; color: #fff; background: rgba(0, 0, 0, 0.6); }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 12px 0 4px; }
    .mark { display: block; height: 1px; }
    mat-progress-bar { margin-top: 12px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class KeepersPage {
  protected readonly keepers = inject(KeepersService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  protected readonly sentenceMaxChars = SENTENCE_MAX_CHARS;

  /** The mark under the small pictures of the list; it is not on the page while a search is. */
  private readonly mark = viewChild<ElementRef<HTMLElement>>('mark');
  /** What watches the mark's place. */
  private watcher: IntersectionObserver | null = null;

  constructor() {
    // A list that is of before a keeper was saved is forgotten first, so that the mark below has it read anew from the newest keepers.
    this.keepers.opening();
    // A read of the list that failed while the page stood open before is made again now: after a failure the mark below asks nothing by itself.
    if (this.keepers.failed() && !this.keepers.searchOn()) void this.keepers.read();
    // The mark is looked at when it comes onto the page, and anew each time a read has begun or ended: the next 30 are asked for whenever it is near the screen. So the first read is made when the page opens, a tall screen is filled by one read after the other, and nothing is read while a search is on the page.
    effect(() => {
      const mark = this.mark()?.nativeElement;
      this.keepers.reading();
      untracked(() => this.watch(mark));
    });
    // The way back from one keeper: the box that the wallet's pages scroll in is put where the person left it. The small pictures are on the page by then, each a square of a fixed size.
    afterNextRender(() => {
      const place = this.keepers.takePlace();
      const box = this.host.nativeElement.closest('mat-sidenav-content');
      if (place !== null && box !== null) box.scrollTop = place;
    });
    inject(DestroyRef).onDestroy(() => this.watcher?.disconnect());
  }

  /**
   * Watches the mark's place until the next look: when it is near the
   * screen, the list is read on. The wallet's pages scroll inside the
   * shell's own box and not in the window, and a margin around the window
   * does not reach through such a box: so the box is named as the root,
   * and the margin goes around it. After a read that failed nothing is
   * read by itself: Retry reads.
   */
  private watch(mark: HTMLElement | undefined): void {
    this.watcher?.disconnect();
    this.watcher = null;
    if (mark === undefined) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !this.keepers.failed()) void this.keepers.read();
      },
      { root: mark.closest('mat-sidenav-content'), rootMargin: '800px' },
    );
    watcher.observe(mark);
    this.watcher = watcher;
  }

  /** A tap on a small picture: the place of the box that the pages scroll in is kept, for the way back. */
  protected leaving(): void {
    const box = this.host.nativeElement.closest('mat-sidenav-content');
    if (box !== null) this.keepers.keepPlace(box.scrollTop);
  }

  /** What a keeper's small picture is called for a reader who does not see it: its day in words, and for a video keeper also that it is a video and how long it is. */
  protected label(keeper: Keeper): string {
    return keeper.videoMs === null ? this.day(keeper) : this.t().keepers.videoTile(this.day(keeper), videoLength(keeper.videoMs));
  }

  /** A video keeper's length as it stands on its small picture: 3:00. */
  protected length(milliseconds: number): string {
    return videoLength(milliseconds);
  }

  /** A keeper's day in words, for a reader who does not see its small picture: "Taken on" and the day that the photo's file named, or "Uploaded on" and the day of the upload for a file that named none. */
  protected day(keeper: Keeper): string {
    const day = keeperDay(keeper.takenAt, this.lang.tag());
    return keeper.takenKnown ? this.t().keepers.takenOn(day) : this.t().keepers.uploadedOn(day);
  }
}
