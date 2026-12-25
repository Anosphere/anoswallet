import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, input, untracked, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { AnoShareService, SharedKeeper, sharedDay } from '../services/anoshare.service';
import { LanguageService } from '../services/language.service';
import { videoLength } from '../video-file';

/**
 * The page of what one member shares with this person, at
 * /anopod/share/people/<that member's anoPod id>: the keepers as small
 * pictures, the one that was shared last first. It is reached by a tap
 * on the member's line on the anoShare page (anoshare.page), by a tap on
 * the notification that the member shared new keepers, and by the link
 * back on the page of one shared keeper. Its arrow leads to the anoShare
 * page.
 *
 * The keepers are those of every circle of that member that this person
 * is in. Nothing on the page names a circle, and a keeper that the
 * member shared with two of those circles stands twice, each with the
 * likes and the comments of one circle.
 *
 * Everything the page shows is held by anoshare.service, so the way back
 * from one keeper shows the small pictures at once, at the place where
 * the person left them. The list is read 30 keepers at a time
 * (/list-shared-keepers): a mark stands under the small pictures, and
 * the next 30 are asked for when the mark comes near the screen, within
 * 800 pixels of the box that the wallet's pages scroll in. A read that
 * fails shows one sentence with Retry. A keeper whose small picture the
 * masterpod could not hand out, or that this wallet could not decrypt,
 * has a grey square in its place and opens like every other. A video
 * shows its still picture with a play mark and the video's length on it.
 *
 * The page updates by itself. When the pod's number of anoShare is
 * another one, the newest 30 are read again without their small
 * pictures, which the wallet has: a keeper that was shared meanwhile
 * comes onto the page, and one that is no longer shared goes
 * (anoshare.service's rereadList).
 *
 * A tap on a small picture opens that keeper on a page of its own
 * (shared-keeper.page).
 */
@Component({
  selector: 'app-shared-keepers-page',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule],
  template: `
    <mat-card appearance="outlined">
      <div class="top">
        <a mat-icon-button routerLink="/anopod/share" [attr.aria-label]="t().anoshare.backToShare"><mat-icon>arrow_back</mat-icon></a>
        <h1>{{ title() }}</h1>
      </div>
      <mat-card-content>
        @if (share.sharedFailed() === 'gone') {
          <p class="muted">{{ t().anoshare.sharesNothing }}</p>
        } @else {
          @if (share.sharedTotal() === 0) {
            <p class="muted">{{ t().anoshare.noneShared }}</p>
          } @else if (share.sharedTotal(); as total) {
            <p class="count">{{ t().keepers.count(total) }}</p>
          }
          <div class="grid">
            @for (keeper of share.shared(); track keeper.sharedId) {
              <a class="tile" [routerLink]="['/anopod/share/keepers', keeper.sharedId]" [attr.aria-label]="label(keeper)" (click)="leaving()">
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
          @if (share.sharedFailed() === 'failed') {
            <p class="error">{{ t().anoshare.listFailed }}</p>
            <button mat-button type="button" (click)="share.readList()">{{ t().common.retry }}</button>
          } @else if (share.sharedReading()) {
            <mat-progress-bar mode="indeterminate" />
          }
          <span #mark class="mark"></span>
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .top { display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 4px 12px 4px 4px; }
    h1 { margin: 0; font-size: 1.125rem; font-weight: 500; line-height: 1.3; overflow-wrap: anywhere; }
    .count { margin: 0 0 8px; color: var(--mat-sys-on-surface-variant); }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 4px; }
    .tile { position: relative; aspect-ratio: 1; display: flex; align-items: center; justify-content: center; overflow: hidden; border-radius: 4px; background: var(--mat-sys-surface-container); color: var(--mat-sys-on-surface-variant); text-decoration: none; }
    .tile img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .tile .play { position: absolute; left: 4px; bottom: 4px; width: 20px; height: 20px; font-size: 20px; color: #fff; text-shadow: 0 0 3px rgba(0, 0, 0, 0.8); }
    .tile .length { position: absolute; right: 4px; bottom: 4px; padding: 0 4px; border-radius: 3px; font-size: 12px; line-height: 18px; color: #fff; background: rgba(0, 0, 0, 0.6); }
    .mark { display: block; height: 1px; }
    mat-progress-bar { margin-top: 12px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class SharedKeepersPage {
  /** The member who shares, from the address: their anoPod id. */
  readonly anopodId = input.required<string>();

  protected readonly share = inject(AnoShareService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  /** The mark under the small pictures. */
  private readonly mark = viewChild<ElementRef<HTMLElement>>('mark');
  /** What watches the mark's place. */
  private watcher: IntersectionObserver | null = null;

  constructor() {
    // The list is the one of the member whom the address names: a list of another member is forgotten, and this member's list stays as it was read.
    effect(() => {
      const owner = this.anopodId();
      untracked(() => {
        this.share.openList(owner);
        // A read of the list that failed while the page stood open before is made again now: after a failure the mark below asks nothing by itself.
        if (this.share.sharedFailed() === 'failed') void this.share.readList();
        // A list that is held from before is read again from its top, without small pictures, when something of anoShare has changed since.
        void this.share.rereadList();
      });
    });
    // The pod's number of anoShare is another one: the top of the list is read again, without small pictures.
    let number = this.share.number();
    effect(() => {
      const now = this.share.number();
      if (now !== number) untracked(() => void this.share.rereadList());
      number = now;
    });
    // The mark is looked at when it comes onto the page, and anew each time a read has begun or ended: the next 30 are asked for whenever it is near the screen.
    effect(() => {
      const mark = this.mark()?.nativeElement;
      this.share.sharedReading();
      untracked(() => this.watch(mark));
    });
    // The way back from one keeper: the box that the wallet's pages scroll in is put where the person left it.
    afterNextRender(() => {
      const place = this.share.takePlace();
      const box = this.host.nativeElement.closest('mat-sidenav-content');
      if (place !== null && box !== null) box.scrollTop = place;
    });
    inject(DestroyRef).onDestroy(() => this.watcher?.disconnect());
  }

  /** Watches the mark's place until the next look: when it is near the screen, the list is read on. The wallet's pages scroll inside the shell's own box, so that box is named as the root. After a read that failed nothing is read by itself: Retry reads. */
  private watch(mark: HTMLElement | undefined): void {
    this.watcher?.disconnect();
    this.watcher = null;
    if (mark === undefined) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && this.share.sharedFailed() === null) void this.share.readList();
      },
      { root: mark.closest('mat-sidenav-content'), rootMargin: '800px' },
    );
    watcher.observe(mark);
    this.watcher = watcher;
  }

  /** The page's heading: the member's name, once the masterpod has answered it. */
  protected title(): string {
    const owner = this.share.listOwner();
    return owner === null ? this.t().anoshare.title : this.t().anoshare.sharedBy(`${owner.firstName} ${owner.lastName}`.trim() || owner.username);
  }

  /** A tap on a small picture: the place of the box that the pages scroll in is kept, for the way back. */
  protected leaving(): void {
    const box = this.host.nativeElement.closest('mat-sidenav-content');
    if (box !== null) this.share.keepPlace(box.scrollTop);
  }

  /** What a keeper's small picture is called for a reader who does not see it: the day it was shared, and for a video also that it is a video and how long it is. */
  protected label(keeper: SharedKeeper): string {
    const day = this.t().anoshare.sharedOn(sharedDay(keeper.sharedAt, this.lang.tag()));
    return keeper.videoMs === null ? day : this.t().keepers.videoTile(day, videoLength(keeper.videoMs));
  }

  /** A video's length as it stands on its small picture: 3:00. */
  protected length(milliseconds: number): string {
    return videoLength(milliseconds);
  }
}
