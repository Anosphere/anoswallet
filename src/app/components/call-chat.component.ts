import { Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { isPhotoText } from '../chat-photo';
import { videoNamed } from '../chat-video';
import { CALL_CHAT_MESSAGES, MESSAGES_PAGE, MESSAGES_POLL_MS } from '../constants';
import { ChatService } from '../services/chat.service';
import { CryptoService } from '../services/crypto.service';
import { LanguageService } from '../services/language.service';
import { reasonOf } from '../services/log.service';
import { MasterpodApiService, MessageItem, RoomItem } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { stickerNamed, stickerSrc } from '../stickers';

/** A text as the panel holds it once decrypted: the text, or the words that stand in its place when it did not open. */
interface Opened {
  text: string;
  opened: boolean;
}

/** A message of the chat as the panel holds it: its row, and its own text, which is null when the row came without one because a later row names the message. */
interface Held {
  messageId: string;
  position: number;
  senderAnopodId: string;
  own: Opened | null;
}

/** The newest row that names a message: a delete, or an edit with its text. */
type Change = { kind: 'delete'; position: number } | { kind: 'edit'; position: number; text: Opened };

/** A message as the panel draws it. */
interface Shown {
  messageId: string;
  mine: boolean;
  /** The writer's username, from the chat's list of members; empty for somebody who is no longer in that list. */
  username: string;
  deleted: boolean;
  text: string;
  /** The address of the sticker's picture, when the whole text is a sticker's code. */
  sticker: string | null;
}

/**
 * The chat panel on the screen of a video call (the plan is
 * forclaude/call-and-live-additions-plan-1.md): the chat's newest
 * messages and a box to write a text in, so that a person in a call reads
 * and writes in the chat without leaving the call. The call's page
 * (pages/call.page.ts) draws it in the lower half of a phone's screen and
 * as a column at the right on a wider one.
 *
 * These are the chat's own messages, read and sent with the requests of
 * the chat's page: /list-messages, /send-message and /mark-messages-seen.
 * The panel reads the chat's newest MESSAGES_PAGE rows when it opens and
 * the rows after them every MESSAGES_POLL_MS, opens them with the chat's
 * key, which stays in the wallet, and puts them together as the chat's
 * page does: a message that was edited shows its new text, one that was
 * deleted shows as the grey line, and one whose text did not open shows
 * the words that say so. It draws the newest CALL_CHAT_MESSAGES of them,
 * each with its writer's username, the newest at the bottom. A sticker is
 * drawn as its picture, and a video and a photo each as the word for
 * one. A text is drawn
 * as plain text: a tap on it leads nowhere, since leaving the call's page
 * leaves the call.
 *
 * It does less than the chat's page, on purpose. A person writes a text
 * here; sending a sticker, a video or a photo, editing and deleting a message,
 * older messages, and who has seen a message are the chat's page's.
 * While the panel is on the screen the masterpod is told how far this pod
 * has read, as the chat's page tells it, so the chat is read on every
 * device, and the shell plays no sound for a message of this chat
 * (call.service's chatOpen). Nothing is written into the browser's
 * storage.
 */
@Component({
  selector: 'app-call-chat',
  imports: [FormsModule, MatButtonModule, MatIconModule],
  template: `
    <header class="head">
      <span class="title">{{ title() }}</span>
      <button mat-icon-button type="button" class="light" (click)="closed.emit()" [attr.aria-label]="t().call.chatClose"><mat-icon>close</mat-icon></button>
    </header>
    <div #thread class="thread">
      @if (arrival() === 'failed') {
        <p class="line">{{ t().call.chatNotRead }}</p>
      } @else if (arrival() === 'here' && shown().length === 0) {
        <p class="line">{{ t().call.chatEmpty }}</p>
      }
      @for (m of shown(); track m.messageId) {
        @if (m.deleted) {
          <p class="gone">{{ t().chatRoom.messageDeleted }}</p>
        } @else {
          <div class="message" [class.mine]="m.mine">
            <span class="who">{{ m.mine ? t().call.you : m.username }}</span>
            @if (m.sticker !== null && !failed().has(m.sticker)) {
              <img [src]="m.sticker" [alt]="t().chatRoom.sticker" width="96" height="83" (error)="pictureFailed(m.sticker)" />
            } @else {
              <span class="text">{{ m.sticker !== null ? t().chatRoom.sticker : m.text }}</span>
            }
          </div>
        }
      }
    </div>
    @if (error(); as line) {
      <p class="error" role="status">{{ line }}</p>
    }
    <form class="composer" (submit)="send($event)">
      <input type="text" name="message" [placeholder]="t().chatRoom.message" [attr.aria-label]="t().chatRoom.message" [ngModel]="text()" (ngModelChange)="text.set($event)" autocomplete="off" enterkeyhint="send" />
      <button mat-mini-fab type="submit" class="send" [disabled]="sending() || !text().trim()" [attr.aria-label]="t().common.send"><mat-icon>send</mat-icon></button>
    </form>
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: #1b1d22; color: #fff; }
    .head { flex: none; display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 4px 0 12px; border-bottom: 1px solid #2d3038; }
    .title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
    .light { color: #fff; }
    .thread { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 8px 12px; display: flex; flex-direction: column; gap: 6px; }
    .message { align-self: flex-start; max-width: 88%; display: flex; flex-direction: column; padding: 6px 10px; border-radius: 12px; background: #2d3038; }
    .message.mine { align-self: flex-end; background: #24507a; }
    .who { font-size: 12px; font-weight: 700; color: #b9c0cc; }
    .text { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.35; }
    .message img { display: block; width: 96px; height: 83px; object-fit: contain; }
    .gone, .line { margin: 0; font-size: 13px; color: #9aa1ad; }
    .line { text-align: center; padding: 12px 0; }
    .error { flex: none; margin: 0; padding: 4px 12px; font-size: 13px; color: #ffb4ab; }
    .composer { flex: none; display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 12px; }
    /* 16 pixels: an iPhone makes the whole page larger at a tap on a box whose letters are smaller. */
    .composer input { flex: 1; min-width: 0; height: 40px; padding: 0 14px; border: 1px solid #3a3d45; border-radius: 20px; background: #111318; color: #fff; font: inherit; font-size: 16px; outline: none; }
    .composer input:focus { border-color: #8ab4f8; }
    .composer input::placeholder { color: #9aa1ad; }
    .send { flex: none; box-shadow: none; --mat-fab-small-disabled-state-container-color: #2d3038; --mat-fab-small-disabled-state-foreground-color: #6f737c; }
  `,
})
export class CallChatComponent {
  /** The chat of the call: its id. */
  readonly chatRoomId = input.required<string>();
  /** The cross at the panel's top was tapped. */
  readonly closed = output<void>();

  private readonly api = inject(MasterpodApiService);
  private readonly chats = inject(ChatService);
  private readonly crypto = inject(CryptoService);
  private readonly session = inject(SessionService);
  protected readonly t = inject(LanguageService).words;

  private readonly thread = viewChild<ElementRef<HTMLElement>>('thread');

  /** The chat as the chat list has it; null when the list does not have it. */
  private readonly room = computed(() => this.session.chatRooms()?.rooms.find((room) => room.chatRoomId === this.chatRoomId()) ?? null);
  protected readonly title = computed(() => {
    const room = this.room();
    return room === null ? '' : this.chats.title(room);
  });

  /** Where the first read stands: on its way, here, or failed; a read that failed is made again at the timer's next tick. */
  protected readonly arrival = signal<'coming' | 'here' | 'failed'>('coming');
  protected readonly shown = signal<Shown[]>([]);
  protected readonly text = signal('');
  protected readonly sending = signal(false);
  /** The masterpod's words for a send that it refused, or what else went wrong with it; null otherwise. */
  protected readonly error = signal<string | null>(null);
  /** The stickers' pictures that could not be fetched: the word for a sticker stands in their place. */
  protected readonly failed = signal<Set<string>>(new Set());

  private readonly held = new Map<string, Held>();
  private readonly changes = new Map<string, Change>();
  /** The highest position of any row that the panel has read: the next read asks for the rows after it. */
  private newest = 0;
  private ready = false;
  /** The read that is on its way, or null: the timer's tick starts no second one beside it. */
  private current: Promise<void> | null = null;
  private toldSeen = 0;
  /** The reader is at the thread's end: what is new is followed there, and the end stays in sight when the panel's height changes, as it does when a phone's keyboard comes up. */
  private atEnd = true;
  /** The masterpod has no request for how far a pod has read. */
  private seenOff = false;
  private gone = false;

  constructor() {
    // The chat of the call: its newest rows are read once.
    effect(() => {
      this.chatRoomId();
      untracked(() => void this.read());
    });
    // The thread: whether the reader is at its end, and its end kept in sight when its height changes.
    effect((onCleanup) => {
      const box = this.thread()?.nativeElement;
      if (!box) return;
      const scrolled = (): void => {
        this.atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
      };
      const sized = new ResizeObserver(() => {
        if (this.atEnd) this.toEnd();
      });
      box.addEventListener('scroll', scrolled, { passive: true });
      sized.observe(box);
      onCleanup(() => {
        box.removeEventListener('scroll', scrolled);
        sized.disconnect();
      });
    });
    const timer = setInterval(() => void this.read(), MESSAGES_POLL_MS);
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      clearInterval(timer);
    });
  }

  /**
   * One read of the chat's rows: the newest MESSAGES_PAGE rows the first
   * time, and after that the rows after the highest position read. What
   * it brings is put into the panel, and the masterpod is told how far
   * this pod has read. Quiet, as the chat page's own timer reads.
   */
  private read(): Promise<void> {
    this.current ??= this.readOnce().finally(() => {
      this.current = null;
    });
    return this.current;
  }

  private async readOnce(): Promise<void> {
    const room = this.room();
    if (room === null || this.gone || !this.session.hasSession()) return;
    try {
      const res = await this.api.listMessages(room.chatRoomId, this.ready ? { afterPosition: this.newest } : { beforePosition: room.lastPosition + 1, limit: MESSAGES_PAGE }, true);
      if (this.gone || this.chatRoomId() !== room.chatRoomId) return;
      if (!res.ok) {
        if (!this.ready) this.arrival.set('failed');
        return;
      }
      await this.take(room, res.body.messages);
      if (this.gone) return;
      this.ready = true;
      this.arrival.set('here');
      void this.tellSeen(room);
    } catch {
      if (!this.ready) this.arrival.set('failed');
    }
  }

  /**
   * The rows of one answer, opened with the chat's key and put into the
   * panel, by the rule of the chat's page: a row is a message, an edit of
   * one or a delete of one; a message is deleted when a delete names it,
   * and otherwise its text is the newest edit's, and otherwise its own. A
   * message that came without its text, while the panel holds no row that
   * names it, is not drawn until a read brings that row.
   */
  private async take(room: RoomItem, rows: MessageItem[]): Promise<void> {
    if (rows.length === 0) return;
    const hasKey = (await this.chats.roomKeyOf(room)) !== null;
    const open = async (message: string): Promise<Opened> => {
      const text = await this.chats.decryptMessage(room, message);
      return text === null ? { text: hasKey ? this.t().chatRoom.cannotDecrypt : this.t().chatRoom.noRoomKey, opened: false } : { text, opened: true };
    };
    for (const row of rows) {
      if (row.position > this.newest) this.newest = row.position;
      const kind = row.kind ?? null;
      const target = row.targetMessageId ?? null;
      if (kind === null) this.held.set(row.messageId, { messageId: row.messageId, position: row.position, senderAnopodId: row.senderAnopodId, own: row.message === null ? null : await open(row.message) });
      else if (kind === 'delete' && target !== null) this.keepChange(target, { kind, position: row.position });
      else if (kind === 'edit' && target !== null && row.message !== null) this.keepChange(target, { kind, position: row.position, text: await open(row.message) });
    }
    if (this.gone) return;
    const box = this.thread()?.nativeElement;
    // The thread follows what is new while the reader is at its end, and at the first read.
    const follow = !this.ready || !box || this.atEnd;
    this.draw(room);
    if (follow) requestAnimationFrame(() => this.toEnd());
  }

  /** Keeps `change` as the newest row that names the message `target`: a delete always, since no edit is written after one; an edit only while no delete is kept and its position is above the kept edit's. */
  private keepChange(target: string, change: Change): void {
    const held = this.changes.get(target);
    if (held && (held.kind === 'delete' || (change.kind === 'edit' && change.position <= held.position))) return;
    this.changes.set(target, change);
  }

  /** The newest CALL_CHAT_MESSAGES messages that the panel holds, in the order of their positions, each as it stands now. The older ones are let go. */
  private draw(room: RoomItem): void {
    const me = this.session.anopodId();
    const names = new Map(room.members.map((member) => [member.anopodId, member.username]));
    const all = [...this.held.values()].sort((a, b) => a.position - b.position);
    const list: Shown[] = [];
    for (const m of all) {
      const change = this.changes.get(m.messageId);
      const base = { messageId: m.messageId, mine: m.senderAnopodId === me, username: names.get(m.senderAnopodId) ?? '' };
      if (change?.kind === 'delete') {
        list.push({ ...base, deleted: true, text: '', sticker: null });
        continue;
      }
      const said = change ? change.text : m.own;
      if (said === null) continue;
      const sticker = said.opened ? stickerNamed(said.text) : null;
      const video = said.opened && this.chats.hasVideos(room) && videoNamed(said.text) !== null;
      const photo = said.opened && isPhotoText(said.text);
      list.push({ ...base, deleted: false, text: video ? this.t().chatRoom.video : photo ? this.t().chatRoom.photo : said.text, sticker: sticker ? stickerSrc(sticker) : null });
    }
    const kept = list.slice(-CALL_CHAT_MESSAGES);
    const ids = new Set(kept.map((m) => m.messageId));
    for (const id of [...this.held.keys()]) if (!ids.has(id) && list.some((m) => m.messageId === id)) this.held.delete(id);
    this.shown.set(kept);
  }

  private toEnd(): void {
    const box = this.thread()?.nativeElement;
    if (box) box.scrollTop = box.scrollHeight;
  }

  /**
   * Tells the masterpod how far this pod has read in the chat: the
   * highest position that the panel has read, when it is above what the
   * panel told before, and only while the wallet is on the phone's
   * screen, as the chat's page tells it. The masterpod's answer goes into
   * the chat's entry of the chat list in memory, by which the chat is
   * read or unread on every device.
   */
  private async tellSeen(room: RoomItem): Promise<void> {
    if (this.seenOff || this.gone || document.visibilityState !== 'visible' || this.newest <= this.toldSeen) return;
    const position = this.newest;
    this.toldSeen = position;
    const me = this.session.anopodId();
    try {
      const res = await this.api.markMessagesSeen(room.chatRoomId, position);
      if (res.ok) {
        if (me !== null && this.session.anopodId() === me) this.chats.putSeen(room.chatRoomId, [{ anopodId: me, seenPosition: res.body.seenPosition }]);
      } else if (res.status === 404) this.seenOff = true;
      else if (this.toldSeen === position) this.toldSeen = 0;
    } catch {
      if (this.toldSeen === position) this.toldSeen = 0;
    }
  }

  /**
   * Send: the box's text goes into the chat as a message, encrypted with
   * the chat's key, as the chat's page sends one. A good answer empties
   * the box, when it still holds what was sent, and the rows are read at
   * once, so the message stands in the panel. A refusal, or a key that
   * fails, leaves the text in the box and says why in one line.
   */
  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    const text = this.text().trim();
    const room = this.room();
    if (text === '' || this.sending() || room === null) return;
    this.sending.set(true);
    this.error.set(null);
    try {
      const key = await this.chats.roomKeyOf(room);
      if (!key) throw new Error(this.t().common.noRoomKey);
      const res = await this.api.sendMessage(room.chatRoomId, await this.crypto.encryptText(key, text));
      if (!res.ok) {
        this.error.set(reasonOf(res));
        return;
      }
      if (this.text().trim() === text) this.text.set('');
      // A read that was on its way when the message was sent may have come too early for it: the rows are read once more after it.
      if (this.current !== null) await this.current;
      await this.read();
      this.toEnd();
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.sending.set(false);
    }
  }

  /** A sticker's picture could not be fetched, or is no picture: the word for a sticker takes its place. */
  protected pictureFailed(src: string): void {
    this.failed.update((set) => new Set(set).add(src));
  }
}
