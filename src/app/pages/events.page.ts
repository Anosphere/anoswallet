import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatChipListboxChange, MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { EventCardComponent } from '../components/event-card.component';
import { EVENTS_PAGE, EVENTS_READ_MS, EVENT_LATE_MS } from '../constants';
import { LanguageService } from '../services/language.service';
import { reasonOf } from '../services/log.service';
import { EventItem, EventOrder, MasterpodApiService } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';

/**
 * The list of events, at /events (the plan is
 * forclaude/events-plan-1.md), built as the Marketplace page is: one row
 * of chips, All and Yours, and Sort, a menu with Starting soonest, Newest
 * and Most people coming; then the events as cards (event-card.component)
 * in a grid, one column on a phone. The page opens with All and Starting
 * soonest. Yours keeps the events that this pod made or is coming to. In
 * each order an event whose video call is running stands first. Under the
 * cards Show more, while the last read came back full: it reads the next
 * EVENTS_PAGE events and adds them. A round + to /events/new at the
 * bottom right on a phone, a New event button in the chip row on a
 * desktop.
 *
 * The events come from /list-events, which hands out the events that are
 * not over. While the page is on the screen it reads them again every
 * EVENTS_READ_MS, quietly, and when the wallet comes back to the front:
 * so a new event, a changed time, the number of people coming and
 * "Happening now" show by themselves, and the card of an event that is
 * over goes. An event that its creator never began is over EVENT_LATE_MS
 * after its moment, for which the masterpod writes nothing: the page
 * takes such a card off by this device's own clock, between two reads.
 */
@Component({
  selector: 'app-events-page',
  imports: [RouterLink, MatButtonModule, MatChipsModule, MatIconModule, MatMenuModule, EventCardComponent],
  template: `
    <div class="chips">
      <mat-chip-listbox [attr.aria-label]="t().events.which" [value]="mine() ? 'yours' : 'all'" (change)="whichChanged($event)">
        <mat-chip-option value="all">{{ t().common.all }}</mat-chip-option>
        <mat-chip-option value="yours">{{ t().events.yours }}</mat-chip-option>
      </mat-chip-listbox>
      <mat-chip role="button" tabindex="0" [matMenuTriggerFor]="sortMenu">{{ t().events.sorts[order()] }}<mat-icon matChipTrailingIcon>arrow_drop_down</mat-icon></mat-chip>
      <mat-menu #sortMenu="matMenu">
        <button mat-menu-item type="button" (click)="setOrder('soonest')">{{ t().events.sorts.soonest }}</button>
        <button mat-menu-item type="button" (click)="setOrder('newest')">{{ t().events.sorts.newest }}</button>
        <button mat-menu-item type="button" (click)="setOrder('people')">{{ t().events.sorts.people }}</button>
      </mat-menu>
      <span class="spacer"></span>
      <a mat-flat-button class="new" routerLink="/events/new"><mat-icon>add</mat-icon> {{ t().events.newEvent }}</a>
    </div>

    @if (error(); as text) {
      <p class="error">{{ text }}</p>
    }
    @if (loaded() && shown().length === 0 && !error()) {
      <p class="muted">{{ mine() ? t().events.noneYours : t().events.none }}</p>
    }
    <div class="grid">
      @for (event of shown(); track event.eventId) {
        <app-event-card [event]="event" />
      }
    </div>
    @if (moreError(); as text) {
      <p class="error">{{ text }}</p>
    }
    @if (more()) {
      <button mat-button type="button" class="more" (click)="loadMore()" [disabled]="busy()">{{ t().common.showMore }}</button>
    }

    <a mat-fab class="fab" routerLink="/events/new" [attr.aria-label]="t().events.newEvent"><mat-icon>add</mat-icon></a>
  `,
  styles: `
    :host { display: block; padding-bottom: 80px; }
    .chips { display: flex; align-items: center; gap: 8px; overflow-x: auto; padding: 4px 0 8px; scrollbar-width: none; }
    .chips > * { flex: none; }
    .chips > .spacer { flex: 1; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
    .more { margin-top: 8px; }
    .fab { display: none; position: fixed; right: 16px; bottom: 16px; z-index: 1; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
    @media (max-width: 839px) {
      .fab { display: inline-flex; }
      .new { display: none; }
    }
  `,
})
export class EventsPage {
  private readonly api = inject(MasterpodApiService);
  private readonly session = inject(SessionService);
  protected readonly t = inject(LanguageService).words;

  /** Yours: only the events that this pod made or is coming to. */
  protected readonly mine = signal(false);
  protected readonly order = signal<EventOrder>('soonest');
  private readonly events = signal<EventItem[]>([]);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The last read came back full, so more events may be on the list: Show more stands under the cards. */
  protected readonly more = signal(false);
  /** A Show more read is running. */
  protected readonly busy = signal(false);
  /** A refused Show more, said beside its button. */
  protected readonly moreError = signal<string | null>(null);
  /** The reads counted, so an answer that a later read overtook is dropped. */
  private reads = 0;
  /** How many reads of EVENTS_PAGE events the cards on the page came from: the read of every minute reads as many again. */
  private pages = 1;

  /** The events as the page draws them: without an event that was never begun and whose moment is EVENT_LATE_MS back. It reads the clock's minute (session.minute), so such a card goes between two reads. */
  protected readonly shown = computed(() => {
    this.session.minute();
    const now = Date.now();
    return this.events().filter((event) => event.running || Date.parse(event.startsAt) + EVENT_LATE_MS > now);
  });

  constructor() {
    void this.load();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void this.readAgain();
    }, EVENTS_READ_MS);
    const front = () => {
      if (document.visibilityState === 'visible') void this.readAgain();
    };
    document.addEventListener('visibilitychange', front);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', front);
    });
  }

  /** /list-events for the chips as they are: the first EVENTS_PAGE, in place of the events shown. Show more is away while it runs, and an answer that a later read overtook is dropped. */
  private async load(): Promise<void> {
    const read = ++this.reads;
    this.more.set(false);
    this.moreError.set(null);
    this.pages = 1;
    const res = await this.api.listEvents({ order: this.order(), mine: this.mine(), limit: EVENTS_PAGE, offset: 0 });
    if (read !== this.reads) return;
    if (res.ok) {
      this.events.set(res.body.events);
      this.more.set(res.body.events.length >= EVENTS_PAGE);
      this.error.set(null);
    } else {
      this.error.set(`/list-events: ${reasonOf(res)}`);
    }
    this.loaded.set(true);
  }

  /** The read of every minute: as many events as the page holds are read again, quietly, and take the place of the events shown. A read that fails changes nothing, and neither does one that a tap on a chip or on Show more overtook. */
  private async readAgain(): Promise<void> {
    if (!this.loaded() || this.busy()) return;
    const read = ++this.reads;
    const events: EventItem[] = [];
    let full = true;
    for (let page = 0; page < this.pages && full; page += 1) {
      const res = await this.api.listEvents({ order: this.order(), mine: this.mine(), limit: EVENTS_PAGE, offset: page * EVENTS_PAGE }, true);
      if (read !== this.reads || !res.ok) return;
      const seen = new Set(events.map((event) => event.eventId));
      events.push(...res.body.events.filter((event) => !seen.has(event.eventId)));
      full = res.body.events.length >= EVENTS_PAGE;
    }
    this.events.set(events);
    this.more.set(full);
    this.error.set(null);
  }

  /** Show more: the next EVENTS_PAGE events for the same chips, added under the events shown. An event already shown is left out. The answer is dropped when the chips changed meanwhile; a refusal shows beside the button, which stays. */
  protected async loadMore(): Promise<void> {
    if (this.busy()) return;
    const read = ++this.reads;
    this.busy.set(true);
    this.moreError.set(null);
    try {
      const res = await this.api.listEvents({ order: this.order(), mine: this.mine(), limit: EVENTS_PAGE, offset: this.pages * EVENTS_PAGE });
      if (read !== this.reads) return;
      if (res.ok) {
        const shown = new Set(this.events().map((event) => event.eventId));
        this.events.update((list) => [...list, ...res.body.events.filter((event) => !shown.has(event.eventId))]);
        this.pages += 1;
        this.more.set(res.body.events.length >= EVENTS_PAGE);
      } else {
        this.moreError.set(`/list-events: ${reasonOf(res)}`);
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected whichChanged(event: MatChipListboxChange): void {
    this.mine.set(event.value === 'yours');
    void this.load();
  }

  protected setOrder(order: EventOrder): void {
    this.order.set(order);
    void this.load();
  }
}
