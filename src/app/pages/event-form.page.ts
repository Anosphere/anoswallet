import { TextFieldModule } from '@angular/cdk/text-field';
import { Location } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { EVENT_DESCRIPTION_CHARS, EVENT_NAME_CHARS, ROOM_PICTURE_JPEG, ROOM_PICTURE_SIDE } from '../constants';
import { redrawSquare } from '../images';
import { ChatService } from '../services/chat.service';
import { CryptoService } from '../services/crypto.service';
import { EventsService } from '../services/events.service';
import { LanguageService } from '../services/language.service';
import { ApiError, ApiResponse, reasonOf } from '../services/log.service';
import { EventFields, MasterpodApiService } from '../services/masterpod-api.service';
import { RoomPictureCacheService } from '../services/room-picture-cache.service';
import { pictureCheckSentence } from './chat-room.page';

/** A moment as the phone's own picker for a date and a time takes it: the day and the time by this device's clock, to the minute. */
function pickerValue(moment: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${moment.getFullYear()}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}T${two(moment.getHours())}:${two(moment.getMinutes())}`;
}

/**
 * The form of an event (the plan is forclaude/events-plan-1.md), at
 * /events/new for a new event and at /events/<the event's id>/edit for
 * the creator's change of one that has not begun. Four things: a name of
 * 1 to EVENT_NAME_CHARS characters; what the event is about, up to
 * EVENT_DESCRIPTION_CHARS characters; the date and the time, picked in
 * the phone's own picker, in the time zone of this device, which has to
 * lie ahead and goes to the masterpod as a moment in UTC; and a picture,
 * when the creator wants one: the middle of the picked photo as a square
 * of at most ROOM_PICTURE_SIDE pixels, as a public room's picture.
 *
 * "Create event" makes the event with its event room (events.service's
 * create) and then, when a picture was picked, sets it as the room's
 * picture, which is the event's (/set-chat-room-picture): the masterpod
 * has the picture check judge it first. The page of the new event opens
 * then. When the event was made and its picture was not taken, this page
 * opens for that event with the reason, so that the creator can pick
 * another picture or leave it. "Save" sends the three texts
 * (/update-event) and a newly picked picture, and leads back to the page
 * of the event; everybody who is coming is told of another time by the
 * masterpod.
 */
@Component({
  selector: 'app-event-form-page',
  imports: [FormsModule, RouterLink, TextFieldModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule],
  template: `
    <header class="head">
      <a mat-icon-button [routerLink]="eventId() ? ['/events', eventId()] : '/events'" [attr.aria-label]="t().common.back"><mat-icon>arrow_back</mat-icon></a>
      <h2>{{ eventId() ? t().events.editEvent : t().events.newEvent }}</h2>
    </header>
    @if (!eventId()) {
      <p class="muted">{{ t().events.newIntro }}</p>
    }
    @if (ready()) {
      <mat-form-field appearance="outline" class="wide">
        <mat-label>{{ t().common.name }}</mat-label>
        <input matInput [attr.maxlength]="nameChars" [ngModel]="name()" (ngModelChange)="name.set($event)" />
      </mat-form-field>
      <mat-form-field appearance="outline" class="wide">
        <mat-label>{{ t().events.about }}</mat-label>
        <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="4" cdkAutosizeMaxRows="14" [attr.maxlength]="descriptionChars" [ngModel]="description()" (ngModelChange)="description.set($event)"></textarea>
        <mat-hint align="end">{{ descriptionLength() }} / {{ descriptionChars }}</mat-hint>
      </mat-form-field>
      <mat-form-field appearance="outline" class="wide">
        <mat-label>{{ t().events.dateAndTime }}</mat-label>
        <input matInput type="datetime-local" [attr.min]="earliest" [ngModel]="at()" (ngModelChange)="at.set($event)" />
        <mat-hint>{{ t().events.timeHint }}</mat-hint>
      </mat-form-field>
      <div class="picture">
        @if (preview(); as url) {
          <img [src]="url" alt="" />
        } @else {
          <span class="disc"><mat-icon>event</mat-icon></span>
        }
        <span class="picture-texts">
          <span class="muted">{{ t().events.pictureWhat }}</span>
          <input type="file" accept="image/*" (change)="pictureChosen($event)" [disabled]="busy()" />
        </span>
      </div>
      <p class="muted">{{ t().events.everyoneSees }}</p>
      @if (error(); as text) {
        <p class="error">{{ text }}</p>
      }
      <button mat-flat-button type="button" class="big" (click)="save()" [disabled]="busy() || !canSave()">{{ eventId() ? t().common.save : t().events.create }}</button>
    } @else if (error(); as text) {
      <p class="error">{{ text }}</p>
    } @else {
      <p class="muted">{{ t().common.loading }}</p>
    }
  `,
  styles: `
    :host { display: block; max-width: 560px; margin: 0 auto; }
    .head { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; }
    h2 { font-size: 1.25rem; font-weight: 500; margin: 0; }
    p { margin: 0 0 12px; line-height: 1.45; }
    .wide { width: 100%; margin-bottom: 8px; }
    .picture { display: flex; align-items: center; gap: 12px; margin: 4px 0 16px; }
    .picture img, .disc { width: 72px; height: 72px; border-radius: 50%; flex: none; object-fit: cover; }
    .disc { display: inline-flex; align-items: center; justify-content: center; background: var(--mat-sys-surface-container-high); color: var(--mat-sys-on-surface-variant); }
    .picture-texts { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .picture-texts input { max-width: 100%; }
    .big { width: 100%; height: 48px; font-size: 1rem; margin-top: 8px; }
    .muted { color: var(--mat-sys-on-surface-variant); font-size: 14px; }
    .error { color: var(--mat-sys-error); }
  `,
})
export class EventFormPage {
  /** The event that is changed, from the address: its id. Absent on the page of a new event. */
  readonly eventId = input<string>();

  private readonly api = inject(MasterpodApiService);
  private readonly chat = inject(ChatService);
  private readonly crypto = inject(CryptoService);
  private readonly events = inject(EventsService);
  private readonly pictures = inject(RoomPictureCacheService);
  private readonly router = inject(Router);
  protected readonly t = inject(LanguageService).words;

  protected readonly nameChars = EVENT_NAME_CHARS;
  protected readonly descriptionChars = EVENT_DESCRIPTION_CHARS;
  /** The earliest moment that the picker offers: now, when the page opened. */
  protected readonly earliest = pickerValue(new Date());

  protected readonly name = signal('');
  protected readonly description = signal('');
  /** The picked day and time, as the picker hands them: by this device's clock. */
  protected readonly at = signal('');
  /** The picture that was picked on this page and is not sent yet, as the square that is sent; null when none was picked. */
  private readonly picked = signal<Blob | null>(null);
  /** What the page shows as the event's picture: the picked one, else the one that the event has. */
  protected readonly preview = signal<string | null>(null);
  /** The form can be filled: at once for a new event, and once the event was read for a change. */
  protected readonly ready = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The event room of the event that is changed: where its picture goes. */
  private chatRoomId: string | null = null;
  /** The address of the picked picture's preview, which the page gives back to the browser when it is left. */
  private previewUrl: string | null = null;

  /** How many characters the description has, as the masterpod counts them. */
  protected readonly descriptionLength = computed(() => Array.from(this.description().trim()).length);
  /** The three texts are there, and none is too long. */
  protected readonly canSave = computed(() => {
    const name = Array.from(this.name().trim()).length;
    const description = this.descriptionLength();
    return name >= 1 && name <= EVENT_NAME_CHARS && description >= 1 && description <= EVENT_DESCRIPTION_CHARS && this.at() !== '';
  });

  constructor() {
    // What the page that led here said: an event was made and its picture was not taken.
    const told = (inject(Location).getState() as { said?: unknown } | null)?.said;
    effect(() => {
      const eventId = this.eventId();
      untracked(() => {
        this.error.set(typeof told === 'string' ? told : null);
        if (eventId) void this.open(eventId);
        else this.ready.set(true);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.previewUrl !== null) URL.revokeObjectURL(this.previewUrl);
    });
  }

  /** The event that is changed is read, and the form is filled with it. Only its creator changes it, and only until it has begun: for everybody else, and for an event that is cancelled, running or over, the page of the event opens in this page's place. */
  private async open(eventId: string): Promise<void> {
    const res = await this.api.getEvent(eventId);
    if (!res.ok) {
      this.error.set(`/get-event: ${reasonOf(res)}`);
      return;
    }
    const event = res.body.event;
    if (!event.yours || event.cancelled || event.over || event.running) {
      await this.router.navigate(['/events', eventId], { replaceUrl: true });
      return;
    }
    this.chatRoomId = event.chatRoomId;
    this.name.set(event.name);
    this.description.set(event.description);
    this.at.set(pickerValue(new Date(event.startsAt)));
    if (event.pictureAt !== null) {
      const picture = await this.api.getChatRoomPicture(event.chatRoomId);
      if (picture.ok && this.picked() === null) this.preview.set(`data:${picture.body.picture.contentType};base64,${picture.body.picture.image}`);
    }
    this.ready.set(true);
  }

  /** A photo picked for the event: the middle of it as a square of at most ROOM_PICTURE_SIDE pixels, a fresh JPEG (redrawSquare in ../images), kept on the page until the event is made or saved. A file the browser cannot read as a picture is refused. */
  protected async pictureChosen(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const square = await redrawSquare(file, ROOM_PICTURE_SIDE, ROOM_PICTURE_JPEG);
    if (!square) {
      this.error.set(this.t().camera.unreadable);
      return;
    }
    this.error.set(null);
    this.picked.set(square);
    if (this.previewUrl !== null) URL.revokeObjectURL(this.previewUrl);
    this.previewUrl = URL.createObjectURL(square);
    this.preview.set(this.previewUrl);
  }

  /** The three texts as they are sent: the name and the description without blanks at their ends, and the picked day and time as a moment in UTC. Throws when no day and time is picked, or one that does not lie ahead. */
  private fields(): EventFields {
    const moment = new Date(this.at());
    if (Number.isNaN(moment.getTime())) throw new Error(this.t().events.pickTime);
    if (moment.getTime() <= Date.now()) throw new Error(this.t().events.timeAhead);
    return { name: this.name().trim(), description: this.description().trim(), startsAt: moment.toISOString() };
  }

  /** The picked picture is sent as the picture of the event room. Null when it was taken, or when none was picked; else what the page says: the picture check's own sentence, or the masterpod's refusal. */
  private async sendPicture(chatRoomId: string): Promise<string | null> {
    const square = this.picked();
    if (square === null) return null;
    const picture = { contentType: 'image/jpeg', image: this.crypto.toBase64(new Uint8Array(await square.arrayBuffer())) };
    const res = await this.api.setChatRoomPicture(chatRoomId, picture);
    if (res.ok) {
      this.pictures.put(chatRoomId, res.body.pictureAt, picture);
      this.picked.set(null);
      return null;
    }
    return pictureCheckSentence(res, this.t().chatRoom) ?? `/set-chat-room-picture: ${reasonOf(res)}`;
  }

  /** "Create event" and "Save". */
  protected async save(): Promise<void> {
    if (this.busy() || !this.canSave()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const fields = this.fields();
      const eventId = this.eventId();
      if (eventId) {
        const res = await this.api.updateEvent(eventId, fields);
        if (!res.ok) throw new Error(this.refusal(res, '/update-event'));
        const said = this.chatRoomId === null ? null : await this.sendPicture(this.chatRoomId);
        await this.chat.refreshNews();
        if (said !== null) throw new Error(said);
        await this.router.navigate(['/events', eventId]);
        return;
      }
      const created = await this.events.create(fields);
      if (!created.ok) throw new Error(this.refusal(created, '/create-event'));
      const said = await this.sendPicture(created.body.chatRoomId);
      if (said === null) await this.router.navigate(['/events', created.body.eventId], { replaceUrl: true });
      else await this.router.navigate(['/events', created.body.eventId, 'edit'], { replaceUrl: true, state: { said: this.t().events.madeNoPicture(said) } });
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** What the page says after a refusal: a sentence for the limit of ten events, and for every other refusal the request's path and the masterpod's reason. */
  private refusal(res: ApiResponse<unknown>, path: string): string {
    const reason = (res.body as Partial<ApiError> | null)?.error;
    return res.status === 403 && reason === 'event limit reached' ? this.t().events.limit : `${path}: ${reasonOf(res)}`;
  }
}
