import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { AvatarComponent } from '../components/avatar.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { RoomPictureComponent } from '../components/room-picture.component';
import { EVENTS_READ_MS } from '../constants';
import { AlertsService } from '../services/alerts.service';
import { ChatService } from '../services/chat.service';
import { EventsService } from '../services/events.service';
import { LanguageService } from '../services/language.service';
import { ApiResponse, reasonOf } from '../services/log.service';
import { EventDetail, MasterpodApiService } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';

/**
 * The page of an event, at /events/<the event's id> (the plan is
 * forclaude/events-plan-1.md): the event's picture, its name, its day
 * and time in the time zone of this device with how far away it is, the
 * creator's avatar and username, how many people are coming, and the
 * creator's description.
 *
 * Under them the buttons, by where the event stands and who looks. A
 * member who is not coming yet has "I'm coming": one tap puts them into
 * the event room, the chat room of the people who are coming
 * (events.service's come), and nobody approves it. A member who is
 * coming has "Open the event room" and "I'm not coming", which takes
 * them out of the room. The event's creator has "Open the event room"
 * and, until the event has begun, "Edit" and "Cancel the event". While
 * the event's video call is running, every member has "Join": it leads
 * to the page before the call, and puts a member who is not coming yet
 * into the event room first. An event that is over or cancelled says so,
 * and keeps "Open the event room" for the people who are in it.
 *
 * A member who is coming and has no phone on the list of the page
 * "Security alerts" reads one line that their phone is not told when the
 * event begins, with a link to that page.
 *
 * The page reads the event when it opens (/get-event), again every
 * EVENTS_READ_MS while it is on the screen, quietly, and each time the
 * chat list in memory, which the shell reads every 5 seconds, says
 * something new of the event room: so a member who is coming sees the
 * begin of the event within seconds.
 */
@Component({
  selector: 'app-event-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, AvatarComponent, RoomPictureComponent],
  template: `
    <header class="head">
      <a mat-icon-button routerLink="/events" [attr.aria-label]="t().events.backToEvents"><mat-icon>arrow_back</mat-icon></a>
      <h1>{{ t().events.eventTitle }}</h1>
    </header>
    @if (event(); as e) {
      <section class="event">
        <app-room-picture [chatRoomId]="e.chatRoomId" [pictureAt]="e.pictureAt" icon="event" [size]="96" />
        <h2 class="name">{{ e.name }}</h2>
        <p class="line" [class.now]="e.running">{{ line() }}</p>
        <p class="who">
          <app-avatar [anopodId]="e.creator.anopodId" [username]="e.creator.username" [size]="28" />
          <span class="username">{{ e.creator.username }}</span>
          <span class="muted">{{ t().events.comingCount(e.coming) }}</span>
        </p>
        <p class="description">{{ e.description }}</p>
        @if (said(); as text) {
          <p class="error">{{ text }}</p>
        }
        <div class="actions">
          @if (e.running && (inRoom() || e.open)) {
            <button mat-flat-button type="button" (click)="join()" [disabled]="busy()">{{ t().call.join }}</button>
          }
          @if (inRoom()) {
            <a mat-stroked-button [routerLink]="['/chat', e.chatRoomId]">{{ t().events.openRoom }}</a>
          } @else if (e.open && !e.running) {
            <button mat-flat-button type="button" (click)="come()" [disabled]="busy()">{{ t().events.imComing }}</button>
          }
          @if (inRoom() && !e.yours && e.open) {
            <button mat-button type="button" (click)="notComing()" [disabled]="busy()">{{ t().events.notComing }}</button>
          }
          @if (e.yours && !e.cancelled && !e.over && !e.running) {
            <a mat-stroked-button [routerLink]="['/events', e.eventId, 'edit']">{{ t().events.edit }}</a>
            <button mat-button type="button" class="danger" (click)="cancel()" [disabled]="busy()">{{ t().events.cancel }}</button>
          }
        </div>
        @if (noPhone()) {
          <p class="muted hint">{{ t().events.noPhone }} <a routerLink="/account/alerts">{{ t().accountAlerts.title }}</a></p>
        }
      </section>
    } @else if (missing()) {
      <p class="muted">{{ t().events.notFound }}</p>
    } @else if (said(); as text) {
      <p class="error">{{ text }}</p>
    } @else {
      <p class="muted">{{ t().common.loading }}</p>
    }
  `,
  styles: `
    :host { display: block; max-width: 640px; margin: 0 auto; }
    .head { display: flex; align-items: center; gap: 8px; }
    .head h1 { margin: 0; font-size: 1.25rem; font-weight: 500; }
    .event { display: flex; flex-direction: column; gap: 10px; padding: 8px 4px 24px; }
    .name { margin: 4px 0 0; font-size: 1.5rem; font-weight: 700; line-height: 1.3; overflow-wrap: anywhere; }
    p { margin: 0; line-height: 1.45; }
    .line.now { font-weight: 700; color: var(--mat-sys-primary); }
    .who { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .username { font-weight: 500; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .description { white-space: pre-wrap; overflow-wrap: anywhere; margin-top: 6px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .hint { font-size: 13px; }
    .muted { color: var(--mat-sys-on-surface-variant); flex: none; }
    .error { color: var(--mat-sys-error); }
  `,
})
export class EventPage {
  /** The event, from the address: its id. */
  readonly eventId = input.required<string>();

  private readonly api = inject(MasterpodApiService);
  private readonly alerts = inject(AlertsService);
  private readonly chat = inject(ChatService);
  private readonly dialog = inject(MatDialog);
  private readonly events = inject(EventsService);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  protected readonly t = inject(LanguageService).words;

  protected readonly event = signal<EventDetail | null>(null);
  /** The masterpod knows no event with this id. */
  protected readonly missing = signal(false);
  /** What the page says in red: the refusal of its last request. */
  protected readonly said = signal<string | null>(null);
  protected readonly busy = signal(false);
  /** The reads counted, so an answer that a later read overtook is dropped. */
  private reads = 0;

  /** The event room as the chat list in memory has it; null while this pod is not in it. */
  private readonly room = computed(() => {
    const event = this.event();
    return event === null ? null : (this.session.chatRooms()?.rooms.find((room) => room.chatRoomId === event.chatRoomId) ?? null);
  });
  /** This pod is in the event room: it made the event or is coming, and has not left the room. */
  protected readonly inRoom = computed(() => this.room() !== null);
  /** What the chat list says of the event room that this page shows: how many are in it, the event, its picture and its video call. A new message in the room changes none of it. */
  private readonly roomSays = computed(() => {
    const room = this.room();
    return room === null ? '' : JSON.stringify([room.members.length, room.event ?? null, room.pictureAt ?? null, room.call?.callId ?? null]);
  });

  /** The line under the name. It reads the clock's minute (session.minute), so "in 40 minutes" is worded again each minute. */
  protected readonly line = computed(() => {
    this.session.minute();
    const event = this.event();
    return event === null ? '' : this.events.line(event);
  });

  /** True for a member who is coming and has no phone on the list of the page "Security alerts" that is not being taken off: their phone is not told when the event begins. */
  protected readonly noPhone = computed(() => {
    const event = this.event();
    const settings = this.alerts.settings();
    return event !== null && event.youAreComing && event.open && settings !== null && !settings.phones.some((phone) => phone.removesAt === null);
  });

  constructor() {
    // The event of the address is read when the page opens and when the address names another event.
    effect(() => {
      this.eventId();
      untracked(() => {
        this.event.set(null);
        this.missing.set(false);
        this.said.set(null);
        void this.read(false);
      });
    });
    // The chat list says something new of the event room: a person came or went, the event was changed, its picture was set, its video call began or ended. The event is read again, quietly. A new message in the room is no such thing.
    effect(() => {
      this.roomSays();
      untracked(() => {
        if (this.event() !== null) void this.read(true);
      });
    });
    void this.alerts.ensureLoaded();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void this.read(true);
    }, EVENTS_READ_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /** /get-event. A quiet read that fails changes nothing; the first read's refusal is said. */
  private async read(quiet: boolean): Promise<void> {
    const read = ++this.reads;
    const res = await this.api.getEvent(this.eventId(), quiet);
    if (read !== this.reads) return;
    if (res.ok) {
      this.event.set(res.body.event);
      this.missing.set(false);
    } else if (res.status === 404) {
      this.event.set(null);
      this.missing.set(true);
    } else if (!quiet) {
      this.said.set(`/get-event: ${reasonOf(res)}`);
    }
  }

  /** One request of a button: the buttons are off while it runs, a refusal is said under the description with the request's path, and the event is read again after it. */
  private async run(path: string, ask: () => Promise<ApiResponse<unknown>>): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    this.said.set(null);
    try {
      const res = await ask();
      if (!res.ok) this.said.set(`${path}: ${reasonOf(res)}`);
      await this.read(true);
      return res.ok;
    } catch (err) {
      this.said.set(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  /** "I'm coming": into the event room with one tap. */
  protected async come(): Promise<void> {
    const event = this.event();
    if (event !== null) await this.run('/join-event', () => this.events.come(event.eventId));
  }

  /** "I'm not coming": out of the event room. */
  protected async notComing(): Promise<void> {
    const event = this.event();
    if (event !== null) await this.run('/leave-chat-room', () => this.events.notComing(event.chatRoomId));
  }

  /** "Join", while the event's video call is running: a member who is not in the event room yet comes first, and then the page before the call opens. */
  protected async join(): Promise<void> {
    const event = this.event();
    if (event === null) return;
    if (!this.inRoom() && !(await this.run('/join-event', () => this.events.come(event.eventId)))) return;
    await this.router.navigate(['/call', event.chatRoomId]);
  }

  /** "Cancel the event", for its creator: the confirmation box first, then /cancel-event, and the chat list is read, so that the event room shows the event as cancelled in this tab at once. */
  protected async cancel(): Promise<void> {
    const event = this.event();
    if (event === null) return;
    const words = this.t().events;
    const yes = await askConfirm(this.dialog, { title: words.cancelTitle, lines: [], notes: [words.cancelText], confirmLabel: words.cancel, cancelLabel: this.t().common.back, danger: true });
    if (!yes) return;
    await this.run('/cancel-event', async () => {
      const res = await this.api.cancelEvent(event.eventId);
      if (res.ok) await this.chat.refreshNews();
      return res;
    });
  }
}
