import { Injectable, computed, inject } from '@angular/core';
import { EVENT_LATE_MS, EVENT_SOON_MS } from '../constants';
import { ChatService } from './chat.service';
import { CryptoService } from './crypto.service';
import { LanguageService } from './language.service';
import { ApiResponse } from './log.service';
import { EventFields, MasterpodApiService, RoomItem } from './masterpod-api.service';
import { SessionService } from './session.service';

/**
 * Where an event stands, for the words that a page writes about it:
 * `ahead`, its moment lies ahead; `due`, its moment has come and its
 * creator has not begun it; `running`, its video call is running; `over`,
 * its video call has ended, or its creator never began it and its moment
 * is EVENT_LATE_MS back; `cancelled`, its creator cancelled it.
 */
export type EventStanding = 'ahead' | 'due' | 'running' | 'over' | 'cancelled';

/** An event that is about to begin or is running, for the dot on the entry Events and for Home's line: the event room, and `minutes`, how many whole minutes are left until its moment, 0 once the moment has come, and null while its video call is running. */
export interface NearEvent {
  room: RoomItem;
  minutes: number | null;
}

/**
 * What the pages of the events share (the plan is
 * forclaude/events-plan-1.md). An event is a video call at a set time
 * that every member can find and join. Each event has an event room: a
 * chat room for the people who are coming, which is an ordinary private
 * room of the chat list that carries its event (RoomItem.event). Only
 * the event's creator begins the video call there.
 *
 * Coming to an event (come): the masterpod hands this wallet the event
 * room's key itself, the wallet wraps a copy of it for its own pod, as a
 * creator's wallet does for its own copy when it makes a room, and sends
 * the copy with /join-event. Nobody approves it. For that the masterpod
 * holds the key of every event room, which it holds for no other chat:
 * it can read what is written in an event room. Making an event
 * (create): the wallet makes the room's key, as for every room that a
 * pod makes, and sends the key itself with the event, beside its own
 * wrapped copy.
 *
 * The dot on the menu's entry Events and Home's line "… begins in 40
 * minutes" (near) need no request: an event room is one of this pod's
 * chats, and the chat list in memory, which the shell reads every 5
 * seconds, holds the event's name and moment. They are worked out from
 * that list by this device's own clock, from EVENT_SOON_MS before the
 * moment on, and they go when the event is over.
 *
 * Nothing of an event is written into the browser's storage.
 */
@Injectable({ providedIn: 'root' })
export class EventsService {
  private readonly api = inject(MasterpodApiService);
  private readonly chat = inject(ChatService);
  private readonly crypto = inject(CryptoService);
  private readonly lang = inject(LanguageService);
  private readonly session = inject(SessionService);

  /** The event rooms of this pod's chat list whose event is about to begin or is running, the one that begins first in front, a running one before the others. It reads the clock's minute (session.minute), which the shell moves, so it is worked out again each minute. */
  readonly near = computed<NearEvent[]>(() => {
    this.session.minute();
    const now = Date.now();
    const found: NearEvent[] = [];
    for (const room of this.session.chatRooms()?.rooms ?? []) {
      const event = room.event;
      if (!event || event.cancelledAt !== null) continue;
      // A video call that runs in an event room counts as the event, also one that the creator began again after the event was over.
      if (room.call) {
        found.push({ room, minutes: null });
        continue;
      }
      if (event.overAt !== null) continue;
      const left = Date.parse(event.startsAt) - now;
      if (left <= EVENT_SOON_MS && left > -EVENT_LATE_MS) found.push({ room, minutes: Math.max(Math.ceil(left / 60_000), 0) });
    }
    return found.sort((a, b) => (a.minutes === null ? -1 : b.minutes === null ? 1 : Date.parse(a.room.event!.startsAt) - Date.parse(b.room.event!.startsAt)));
  });

  /** The name of the event with this id, from the event room in this pod's chat list; null when the list holds no such room, which is so for a pod that is not in the event room. A notification about an event is worded with it. */
  nameOf(eventId: string): string | null {
    return (this.session.chatRooms()?.rooms ?? []).find((room) => room.event?.eventId === eventId)?.event?.name ?? null;
  }

  /** Where an event stands, by its moment, by what the masterpod said of it, and by this device's clock. `running` says that its video call is running. */
  standing(event: { startsAt: string; cancelled: boolean; over: boolean; running: boolean }): EventStanding {
    if (event.cancelled) return 'cancelled';
    if (event.over) return 'over';
    if (event.running) return 'running';
    const left = Date.parse(event.startsAt) - Date.now();
    return left > 0 ? 'ahead' : left > -EVENT_LATE_MS ? 'due' : 'over';
  }

  /** Where the event of an event room stands, from the chat list's entry of the room. */
  standingOf(room: RoomItem): EventStanding | null {
    const event = room.event;
    return event ? this.standing({ startsAt: event.startsAt, cancelled: event.cancelledAt !== null, over: event.overAt !== null, running: !!room.call }) : null;
  }

  /** An event's day and time in the time zone of this device, in the app's language: "Sat, Jan 2, 7:00 PM", with the year when it is another year. */
  when(startsAt: string): string {
    const date = new Date(startsAt);
    return date.toLocaleString(this.lang.tag(), { weekday: 'short', day: 'numeric', month: 'short', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  /** How far away an event's moment is, in the app's language: "in 2 days", "in 3 hours", "in 40 minutes", and for a moment that has passed "10 minutes ago". Whole days from 48 hours on, whole hours from 2 hours on, else minutes, one at the least. */
  away(startsAt: string): string {
    const words = this.lang.words().events;
    const left = Date.parse(startsAt) - Date.now();
    const minutes = Math.max(Math.round(Math.abs(left) / 60_000), 1);
    const hours = Math.round(minutes / 60);
    if (left >= 0) return minutes >= 2880 ? words.inDays(Math.round(minutes / 1440)) : minutes >= 120 ? words.inHours(hours) : words.inMinutes(minutes);
    return minutes >= 120 ? words.hoursAgo(hours) : words.minutesAgo(minutes);
  }

  /** The line under an event's name: its day and time with how far away it is, "Sat, Jan 2, 7:00 PM · in 2 days", or what has become of it: "Happening now", "This event is over", "This event was cancelled". */
  line(event: { startsAt: string; cancelled: boolean; over: boolean; running: boolean }): string {
    const words = this.lang.words().events;
    const standing = this.standing(event);
    if (standing === 'running') return words.happeningNow;
    if (standing === 'over') return words.isOver;
    if (standing === 'cancelled') return words.wasCancelled;
    return words.whenLine(this.when(event.startsAt), this.away(event.startsAt));
  }

  /**
   * Makes an event with its event room: a new room key, wrapped for this
   * pod, and /create-event with the key itself beside the wrapped copy.
   * The key is kept in this tab, as after every room that a pod makes,
   * and the chat list is read, so that the event room is in it. The
   * answer is the masterpod's.
   */
  async create(fields: EventFields): Promise<ApiResponse<{ eventId: string; chatRoomId: string }>> {
    const chat = this.session.getChatKeys();
    if (!chat) throw new Error(this.lang.words().common.noChatKeys);
    const roomKey = this.crypto.newRoomKey();
    const ownKey = await this.crypto.wrapRoomKey(roomKey, this.crypto.toHex(chat.p256Public), this.crypto.toHex(chat.kemPublic));
    const created = await this.api.createEvent(fields, this.crypto.toHex(roomKey), this.crypto.toHex(ownKey));
    if (created.ok) {
      this.session.roomKeys.set(created.body.chatRoomId, roomKey);
      await this.chat.refreshNews();
    }
    return created;
  }

  /**
   * "I'm coming": this pod gets into an event room. The masterpod hands
   * over the room's key (/get-event-room-key), this wallet wraps a copy
   * of it for its own pod and sends the copy (/join-event). Then the key
   * is kept in this tab and the chat list is read, so that the event
   * room is in it before a page opens it. A pod that is in the room
   * already is answered as one that has just come. The answer is the
   * refusal of the request that failed, else the join's.
   */
  async come(eventId: string): Promise<ApiResponse<{ eventId: string; chatRoomId: string }>> {
    const chat = this.session.getChatKeys();
    if (!chat) throw new Error(this.lang.words().common.noChatKeys);
    const handed = await this.api.getEventRoomKey(eventId);
    if (!handed.ok) return { ok: false, status: handed.status, body: handed.body as unknown as { eventId: string; chatRoomId: string } };
    const roomKey = this.crypto.fromHex(handed.body.roomKey);
    const ownKey = await this.crypto.wrapRoomKey(roomKey, this.crypto.toHex(chat.p256Public), this.crypto.toHex(chat.kemPublic));
    const joined = await this.api.joinEvent(eventId, this.crypto.toHex(ownKey));
    const already = !joined.ok && joined.status === 409 && (joined.body as { error?: string } | null)?.error === 'already a member';
    if (joined.ok) this.session.roomKeys.set(joined.body.chatRoomId, roomKey);
    if (joined.ok || already) await this.chat.refreshNews();
    return already ? { ok: true, status: 200, body: { eventId, chatRoomId: handed.body.chatRoomId } } : joined;
  }

  /** "I'm not coming": this pod leaves the event room (/leave-chat-room). The room's key is dropped from this tab, and the chat list is read whole, since a room went out of it. */
  async notComing(chatRoomId: string): Promise<ApiResponse<{ chatRoomId: string }>> {
    const left = await this.api.leaveChatRoom(chatRoomId);
    if (left.ok) {
      this.session.roomKeys.delete(chatRoomId);
      await this.chat.refreshRooms();
    }
    return left;
  }
}
