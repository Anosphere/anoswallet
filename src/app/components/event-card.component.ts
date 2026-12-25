import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EventsService } from '../services/events.service';
import { LanguageService } from '../services/language.service';
import { EventItem } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { AvatarComponent } from './avatar.component';
import { RoomPictureComponent } from './room-picture.component';

/**
 * The card of an event, on the list of events (the plan is
 * forclaude/events-plan-1.md): the event's picture, or the icon of an
 * event while it has none; its name, in bold; its day and time in the
 * time zone of this device, with how far away it is ("Sat, Jan 2, 7:00
 * PM · in 2 days"), and the day and time alone while its video call is
 * running, since the label then says "Happening now"; then the creator's
 * avatar and username and how many people are coming. Small labels when
 * so: Yours, You're coming, Happening now. The card is a link to the
 * page of the event. It reads the clock's minute (session.minute), so
 * "in 40 minutes" is worded again each minute.
 */
@Component({
  selector: 'app-event-card',
  imports: [RouterLink, AvatarComponent, RoomPictureComponent],
  template: `
    <a class="card" [routerLink]="['/events', event().eventId]">
      <app-room-picture [chatRoomId]="event().chatRoomId" [pictureAt]="event().pictureAt" icon="event" [size]="56" />
      <span class="texts">
        <span class="top">
          <span class="name">{{ event().name }}</span>
          <span class="labels">
            @for (label of labels(); track label) {
              <span class="label" [class.now]="label === t().events.happeningNow">{{ label }}</span>
            }
          </span>
        </span>
        <span class="line">{{ line() }}</span>
        <span class="who">
          <app-avatar [anopodId]="event().creator.anopodId" [username]="event().creator.username" [size]="24" />
          <span class="username">{{ event().creator.username }}</span>
          <span class="muted">{{ t().events.comingCount(event().coming) }}</span>
        </span>
      </span>
    </a>
  `,
  styles: `
    :host { display: block; }
    .card { display: flex; gap: 12px; height: 100%; box-sizing: border-box; padding: 12px 16px; border: 1px solid var(--mat-sys-outline-variant); border-radius: 12px; background: var(--mat-sys-surface); color: inherit; text-decoration: none; }
    .card:hover { background: var(--mat-sys-surface-container); }
    .texts { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
    .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
    .name { font-weight: 700; font-size: 1.05rem; line-height: 1.3; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .labels { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; flex: none; max-width: 45%; }
    .label { font-size: 11px; font-weight: 500; padding: 2px 8px; border-radius: 10px; background: var(--mat-sys-secondary-container); color: var(--mat-sys-on-secondary-container); white-space: nowrap; }
    .label.now { background: var(--mat-sys-primary); color: var(--mat-sys-on-primary); }
    .line { font-size: 14px; }
    .who { display: flex; align-items: center; gap: 6px; font-size: 13px; min-width: 0; }
    .username { font-weight: 500; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .muted { color: var(--mat-sys-on-surface-variant); white-space: nowrap; flex: none; }
  `,
})
export class EventCardComponent {
  readonly event = input.required<EventItem>();

  private readonly events = inject(EventsService);
  private readonly session = inject(SessionService);
  protected readonly t = inject(LanguageService).words;

  /** The line under the name: the day and the time with how far away it is; the day and the time alone while the event's video call is running, which the label says. */
  protected readonly line = computed(() => {
    this.session.minute();
    const event = this.event();
    return event.running ? this.events.when(event.startsAt) : this.events.line({ startsAt: event.startsAt, cancelled: false, over: false, running: false });
  });

  /** Yours, You're coming, Happening now. */
  protected readonly labels = computed(() => {
    const event = this.event();
    const words = this.t().events;
    const labels: string[] = [];
    if (event.yours) labels.push(words.yours);
    if (event.youAreComing) labels.push(words.youAreComing);
    if (event.running) labels.push(words.happeningNow);
    return labels;
  });
}
