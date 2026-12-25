import { Injectable, inject, signal } from '@angular/core';
import { millionthsToAnos } from '../amounts';
import { isPhotoText } from '../chat-photo';
import { videoNamed } from '../chat-video';
import { stickerNamed } from '../stickers';
import { TradeMessageKind, tradeMessageKind } from '../trade-messages';
import { CryptoService } from './crypto.service';
import { LanguageService } from './language.service';
import { ApiError, ApiResponse } from './log.service';
import { InviteItem, LastMessage, MasterpodApiService, RoomItem, RoomListing, RoomMember, RoomNews, RoomsAnswer, RoomsRead, SeenItem } from './masterpod-api.service';
import { Bytes } from './passkey.service';
import { RoomCopiesService } from './room-copies.service';
import { SessionService } from './session.service';

/** A piece of a shown message: plain text, or an account id, which shows in code font with a copy button (wallet spec 8.5), the button not for the two traders of a marketplace chat (2026-11-19). */
export interface Piece {
  text: string;
  accountId: boolean;
}

/** Exactly 64 hex characters with no hex character on either side: how an account id looks in a message. */
export const ACCOUNT_ID_IN_TEXT = /(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/gi;

/** The text split around its account ids; one plain piece when there is none. */
export function piecesOf(text: string): Piece[] {
  const pieces: Piece[] = [];
  let last = 0;
  for (const match of text.matchAll(ACCOUNT_ID_IN_TEXT)) {
    if (match.index > last) pieces.push({ text: text.slice(last, match.index), accountId: false });
    pieces.push({ text: match[0], accountId: true });
    last = match.index + match[0].length;
  }
  if (last < text.length || pieces.length === 0) pieces.push({ text: text.slice(last), accountId: false });
  return pieces;
}

/**
 * The newest messages that a page has opened for its rows (wallet spec
 * 8.2, Chat, and 18): each message's text, decrypted, by the message's id
 * and, since 2026-11-24, the position of its newest edit (previewKey): an
 * edited message keeps its id, and its new text is another entry. And for a
 * room whose newest message the pinned card posted, when this pod is one of
 * its two traders (2026-11-19): what that message is, by the same key. A
 * page keeps one of these in a signal for as long as it is open, hands it
 * to ChatService.preview for each row, and adds to it what
 * ChatService.openPreviews gives (withPreviews).
 */
export interface RoomPreviews {
  texts: ReadonlyMap<string, string>;
  notices: ReadonlyMap<string, TradeMessageKind>;
}

/** What a page holds before it has opened any message. */
export const NO_PREVIEWS: RoomPreviews = { texts: new Map(), notices: new Map() };

/** `held` with `more` added: what a page holds once ChatService.openPreviews has opened more messages. */
export function withPreviews(held: RoomPreviews, more: RoomPreviews): RoomPreviews {
  return { texts: new Map([...held.texts, ...more.texts]), notices: more.notices.size > 0 ? new Map([...held.notices, ...more.notices]) : held.notices };
}

/** What a room is to its reader: a chat with one other person, a group, a public room, a listing's room. */
export type RoomKind = 'direct' | 'group' | 'public' | 'marketplace';

/** The two parts of the Chat page's list: the marketplace chats, which are the private rooms about a listing, and every other chat. */
export type ChatPart = 'chats' | 'market';

const DAY_MS = 86_400_000;

/** True for a room that /list-chat-rooms sent whole; false for the three fields of a room of which only the newest message is new (2026-11-24). */
function isWhole(entry: RoomItem | RoomNews): entry is RoomItem {
  return 'type' in entry;
}

/**
 * A room that /list-chat-rooms sent whole, as it goes into the list in
 * memory in the place of the entry the list holds for it (2026-11-24): a
 * member's seen position does not fall. An answer of /list-chat-rooms can
 * arrive after a newer answer of the open conversation's own read, and
 * that read hands out a position only once, when it has changed. The
 * masterpod itself never lowers one.
 */
function keepSeen(room: RoomItem, held: RoomItem | undefined): RoomItem {
  if (!held) return room;
  const before = new Map(held.members.map((member) => [member.anopodId, member.seenPosition]));
  let kept = false;
  const members = room.members.map((member) => {
    const was = before.get(member.anopodId);
    if (was === undefined || member.seenPosition === undefined || was <= member.seenPosition) return member;
    kept = true;
    return { ...member, seenPosition: was };
  });
  return kept ? { ...room, members } : room;
}

/** `held` with each of `news` in it: in the place of the entry with the same id, else at the end, where the masterpod's list has the newest. The same list when nothing came. */
function putEach<T>(held: T[], news: T[], idOf: (item: T) => string): T[] {
  if (news.length === 0) return held;
  const list = [...held];
  for (const item of news) {
    const index = list.findIndex((entry) => idOf(entry) === idOf(item));
    if (index === -1) list.push(item);
    else list[index] = item;
  }
  return list;
}

/**
 * The list in memory with an answer to a read with `since` put into it
 * (2026-11-24; wallet spec 4.17). A room that came whole takes the place
 * of the one the list holds, or is added at the front, where the
 * masterpod's list has the newest room; several new rooms stay in the
 * answer's order, the newest first. Three fields change that room's
 * newest message. An invite or a join request is added at the end.
 * `unknown` says that three fields came for a room the list does not
 * hold. The same list, not a copy, when the answer holds nothing.
 */
function withNews(list: RoomsAnswer, answer: RoomsRead): { list: RoomsAnswer; unknown: boolean } {
  if (answer.rooms.length + answer.invites.length + answer.joinRequests.length === 0) return { list, unknown: false };
  const rooms = [...list.rooms];
  const places = new Map(rooms.map((room, index) => [room.chatRoomId, index]));
  const added: RoomItem[] = [];
  let unknown = false;
  for (const entry of answer.rooms) {
    const index = places.get(entry.chatRoomId);
    if (isWhole(entry)) {
      if (index === undefined) added.push(entry);
      else rooms[index] = keepSeen(entry, rooms[index]);
    } else if (index === undefined) {
      unknown = true;
    } else {
      rooms[index] = { ...rooms[index], lastMessage: entry.lastMessage, lastPosition: entry.lastPosition };
    }
  }
  return {
    list: {
      rooms: [...added, ...rooms],
      invites: putEach(list.invites, answer.invites, (invite) => invite.inviteId),
      joinRequests: putEach(list.joinRequests, answer.joinRequests, (request) => request.joinRequestId),
    },
    unknown,
  };
}

/**
 * What the chat pages share (wallet spec 8.2, Chat, and 8.3): the room keys
 * and their wraps for other pods, decrypting a message, a room's title and
 * kind, the order by latest activity, the short times of the list and the
 * day labels of a conversation, the rooms this tab asked to join, and the
 * refresh of the room list into the session. Since 2026-11-12 also the
 * chats about an attestor case, for the case pages (wallet spec 13.3): the
 * attestor's room with a person, the person's rooms and invites, Start
 * chat and Invite again. And, for the attestor in a marketplace chat
 * (wallet spec 8.2, Chat; 2026-11-12): whether this pod is one of the two
 * traders of such a chat, the other trader, and the attestors who have a
 * chat with this pod about a case. And since 2026-11-19
 * (forclaude/wallet-chat-and-passkey-plan-1.md) a listing chat's trade in
 * a few words from the reader's own side (tradeWords), which the room's
 * title carries. And since 2026-11-24 (forclaude/chat-list-plan-1.md;
 * wallet spec 4.17) the chat list in memory is kept here: the read of the
 * whole list (refreshRooms), the read of what is new only, which the shell
 * makes every 5 seconds (refreshNews), and the members' seen positions
 * that the open conversation's read brings (putSeen); and the calendar
 * day as a signal (today), which that 5-second read moves, for the words
 * of the chat that depend on today's date. And since 2026-11-25
 * (forclaude/chat-rooms-kept-plan-1.md; wallet spec 8.3) a whole chat
 * list that arrives takes away the copy the browser keeps of every room
 * that is not in it (putWhole; room-copies.service). And since the Home
 * screen's change (wallet spec 18) a room's newest message as one line
 * (preview, openPreviews), which the Chat page's rows and Home's list of
 * the chats with unread messages both draw; until then that code stood in
 * the Chat page. What a page has opened is still the page's own
 * (RoomPreviews), and is gone with the page. And the chat list's first
 * read for Home, right after a login (readFirstRooms). And the rules of a
 * marketplace chat, which is a private room about a listing (isMarketChat):
 * it is closed once its listing is closed (isClosed), which the masterpod
 * enforces by refusing a message there; a closed chat points to the open
 * marketplace chat with the same other trader (openChatWith); the Chat
 * page keeps the marketplace chats in a part of their own (partOf, part);
 * and a listing's owner who is not in the chat keeps name and face on it
 * (ownerGone), in the chat's title, kind and other person. And the help
 * chats, which are the chats that a moderator starts for a member's help
 * request (isHelpChat): such a chat's title, that it is ended once a
 * moderator has ended it (helpEnded) and until which day it can still be
 * read (helpReadableUntil), and the three requests of the moderators'
 * Help requests page, Start chat, Join chat and End chat (startHelpChat,
 * joinHelpChat, endHelpChat), each of which then reads what is new in the
 * chat list (readForHelpChat). And for a video in a chat
 * (forclaude/video-in-the-wallet-plan-3.md): in which chats a video can
 * be sent (hasVideos); what the masterpod says about such a video with
 * the whole chat list, which is kept in the session (putWhole); and the
 * word "Video" as the one line of a newest message that is a video
 * (preview). And the event rooms (the plan is
 * forclaude/events-plan-1.md): an event room is the chat room of the
 * people who are coming to an event, a private room that carries its
 * event (isEventRoom). Its title is the event's name, it counts as a
 * group whatever the number of its people, its mark is the event's
 * picture or the icon of an event, and only the event's creator begins
 * a video call in it (canBegin), which the masterpod enforces.
 */
@Injectable({ providedIn: 'root' })
export class ChatService {
  private readonly session = inject(SessionService);
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly lang = inject(LanguageService);
  /** The copies the browser keeps of the rooms' threads (2026-11-25): a whole chat list tells it which rooms there are (putWhole). */
  private readonly copies = inject(RoomCopiesService);

  /** The rooms this tab asked to join (public rooms, listings), so their button reads "Requested". */
  readonly requestedRooms = signal<ReadonlySet<string>>(new Set());

  markRequested(chatRoomId: string): void {
    this.requestedRooms.update((set) => new Set(set).add(chatRoomId));
  }

  /** Which part of the Chat page's list shows: the chats, or the marketplace chats. Kept here, for as long as the tab lives, so that a person who comes back from a conversation finds the part they left; the Chat page also sets it to the part of a conversation that is opened from elsewhere. */
  readonly part = signal<ChatPart>('chats');
  /** Whether the part that the list starts with has been chosen in this tab: the Chat page chooses it once, when it first has the chat list (Marketplace for a person whose chats are all marketplace chats). */
  partChosen = false;

  /**
   * The local calendar day, as a signal (2026-11-24; wallet spec 4.17). The
   * chat list words a row's time by today's date ("14:32", "Yesterday"),
   * and a conversation writes "Today" and "Yesterday" over its days. Both
   * read this signal, so those words are drawn again when the day changes.
   * Since the Home screen's change (wallet spec 18) Home reads it too, for
   * the times in its anoBox list and in its Chat list.
   * Every read of what is new looks at the clock (refreshNews, the shell's
   * read of every 5 seconds). Until 2026-11-24 the chat list in memory was
   * set anew every 5 seconds, which drew those words again as a side
   * effect; the list is now set only when something in it changed.
   */
  readonly today = signal(dayOf(new Date()));

  /**
   * /list-chat-rooms for the whole list, quiet, into session.chatRooms; the
   * answer, so a caller can report a refusal. The read after a person's own
   * action, which can take things out of the list, and the first read after
   * a page load or a login. Since 2026-11-24 the answer's `seq` is kept as
   * the list's number (putWhole).
   */
  async refreshRooms(): Promise<ApiResponse<RoomsRead>> {
    const res = await this.api.listChatRooms(true);
    if (res.ok && this.session.hasSession()) this.putWhole(res.body);
    return res;
  }

  /**
   * /list-chat-rooms for what is new only (2026-11-24; wallet spec 4.17;
   * the plan is forclaude/chat-list-plan-1.md): the shell's read of every 5
   * seconds and the Chat page's opening. The request carries the list's
   * number as `since`, and what comes back is put into the list in memory
   * (withNews); when nothing came, the list is not set anew. Then the list
   * is counted. The whole list is read, once (refreshRooms), when a count
   * differs from the answer's `counts`, since something was taken away that
   * no answer names; when three fields came for a room the list does not
   * hold; and when the answer's `seq` is below the `since` that was sent.
   * Otherwise the answer's `seq` is the list's next number. While the list
   * has no number, the first read of a login among them, this is the read
   * of the whole list. An answer without `seq`, from a masterpod of before,
   * is the whole list and is taken as that. An answer is put in only while
   * the list's number is still the `since` it was asked with: a read of
   * the whole list that came in between has more, and the next read brings
   * whatever this one held. The answer is the last read's, so a caller can
   * report a refusal. Every call also looks at the clock, for the words
   * that depend on today's date (today).
   */
  async refreshNews(): Promise<ApiResponse<RoomsRead>> {
    this.today.set(dayOf(new Date()));
    const since = this.session.chatRoomsSeq;
    if (since === null) return this.refreshRooms();
    const res = await this.api.listChatRooms(true, since);
    if (!res.ok || !this.session.hasSession()) return res;
    const answer = res.body;
    if (typeof answer.seq !== 'number' || !answer.counts) {
      this.putWhole(answer);
      return res;
    }
    const list = this.session.chatRooms();
    if (list === null || this.session.chatRoomsSeq !== since) return res;
    if (answer.seq < since) return this.refreshRooms();
    const news = withNews(list, answer);
    if (news.list !== list) this.session.chatRooms.set(news.list);
    const counted = news.list.rooms.length === answer.counts.rooms && news.list.invites.length === answer.counts.invites && news.list.joinRequests.length === answer.counts.joinRequests;
    if (news.unknown || !counted) return this.refreshRooms();
    this.session.chatRoomsSeq = answer.seq;
    return res;
  }

  /**
   * The whole chat list for Home, when it opens while the wallet has no
   * chat list yet, in the first seconds after a login (wallet spec 18.3):
   * Home's list of the chats with unread messages then does not wait for
   * the shell's read of every 5 seconds. The answer becomes the list in
   * memory only while the wallet still has none and the pod is still the
   * one that asked: when the shell's own read came first, its list is the
   * newer one, and this answer is dropped. A read that fails changes
   * nothing, and the shell's next read brings the list.
   */
  async readFirstRooms(): Promise<void> {
    const me = this.session.anopodId();
    const res = await this.api.listChatRooms(true);
    if (res.ok && me !== null && this.session.anopodId() === me && this.session.chatRooms() === null) this.putWhole(res.body);
  }

  /**
   * Members' seen positions, written into that room's entry of the list
   * in memory. Two callers bring them. The open conversation's read brings
   * the positions that changed (/list-messages with `seenSince`), and the
   * conversation reads the other members' there for "Seen" and "Seen by".
   * And the open conversation hands over this pod's own position, as the
   * masterpod answered it to /mark-messages-seen: the room is unread while
   * its newest message stands above that number (session.unreadRooms). A
   * position is only ever raised. An entry for a pod that the list does
   * not hold as a member of the room is passed over: that room comes whole
   * with the next read of the list. The list is set anew only when a
   * position rose.
   */
  putSeen(chatRoomId: string, seen: SeenItem[]): void {
    const list = this.session.chatRooms();
    const index = list ? list.rooms.findIndex((room) => room.chatRoomId === chatRoomId) : -1;
    if (!list || index === -1 || seen.length === 0) return;
    const positions = new Map(seen.map((item) => [item.anopodId, item.seenPosition]));
    let raised = false;
    const members = list.rooms[index].members.map((member) => {
      const position = positions.get(member.anopodId);
      if (position === undefined || position <= (member.seenPosition ?? 0)) return member;
      raised = true;
      return { ...member, seenPosition: position };
    });
    if (!raised) return;
    const rooms = [...list.rooms];
    rooms[index] = { ...rooms[index], members };
    this.session.chatRooms.set({ ...list, rooms });
  }

  /** A whole list from /list-chat-rooms becomes the list in memory, and its `seq` the list's number: null when the answer carries none, a masterpod of before, so the next read asks for the whole list again. What the answer says about a video in a chat is kept in the session (session.chatVideo): null while the masterpod has videos off, and from a masterpod of before. Where the list already holds a room, a member's seen position does not fall (keepSeen). Since 2026-11-25 (forclaude/chat-rooms-kept-plan-1.md, section 3.3) the copy the browser keeps of a room's thread is deleted for every room that is not in the list: a room the person left, on this phone or on another, a help chat that the masterpod deleted, and a help chat that a moderator was taken out of when the appointment was revoked. */
  private putWhole(answer: RoomsRead): void {
    const held = new Map((this.session.chatRooms()?.rooms ?? []).map((room) => [room.chatRoomId, room]));
    const rooms = answer.rooms.filter(isWhole).map((room) => keepSeen(room, held.get(room.chatRoomId)));
    this.session.chatRooms.set({
      rooms,
      invites: answer.invites,
      joinRequests: answer.joinRequests,
    });
    this.session.chatRoomsSeq = typeof answer.seq === 'number' ? answer.seq : null;
    this.session.chatVideo.set(answer.video ?? null);
    this.copies.keepOnly(new Set(rooms.map((room) => room.chatRoomId)));
  }

  // --- keys -----------------------------------------------------------------

  /** The room's key: the one kept in the session, else the room's hpkeKey unwrapped with the chat keys and kept; null without chat keys or when the unwrap fails. */
  async roomKeyOf(room: RoomItem): Promise<Bytes | null> {
    const cached = this.session.roomKeys.get(room.chatRoomId);
    if (cached) return cached;
    const chat = this.session.getChatKeys();
    if (!chat) return null;
    try {
      const key = await this.crypto.unwrapRoomKey(this.crypto.fromHex(room.hpkeKey), chat);
      this.session.roomKeys.set(room.chatRoomId, key);
      return key;
    } catch (err) {
      console.error(`room ${room.chatRoomId}: cannot unwrap the room key`, err);
      return null;
    }
  }

  /** The room's key wrapped to another pod's chat keys, which /get-chat-public-keys supplies: for an invite or an approved join. */
  async wrapFor(chatRoomId: string, anopodId: string): Promise<string> {
    const room = this.session.chatRooms()?.rooms.find((r) => r.chatRoomId === chatRoomId);
    const roomKey = room ? await this.roomKeyOf(room) : this.session.roomKeys.get(chatRoomId);
    if (!roomKey) throw new Error(this.lang.words().common.noRoomKeyInTab);
    const keys = await this.api.getChatPublicKeys([anopodId]);
    const target = keys.ok ? keys.body.keys.find((k) => k.anopodId === anopodId) : undefined;
    if (!target) throw new Error(this.lang.words().common.podHasNoChatKeys);
    return this.crypto.toHex(await this.crypto.wrapRoomKey(roomKey, target.chatPublicKey, target.chatPublicKeyPq));
  }

  /** The message's text, or null when this tab has no key for the room or the ciphertext does not open. Since 2026-11-24 also null for a row that came without ciphertext (wallet spec 4.19): a message that was edited or deleted, whose text the masterpod no longer hands out. */
  async decryptMessage(room: RoomItem, message: string | null): Promise<string | null> {
    if (message === null) return null;
    const key = await this.roomKeyOf(room);
    if (!key) return null;
    try {
      return await this.crypto.decryptText(key, message);
    } catch {
      return null;
    }
  }

  // --- a room's newest message as one line (wallet spec 8.2, Chat, and 18) -----

  /** The one-line preview of a room's newest message, for a row of the Chat page and of Home's Chat list; `opened` is what the page that draws the row has opened so far (openPreviews). "You: " before this pod's own message; the two texts for a room without messages or a message that will not open. For the two traders of a marketplace chat (2026-11-19), a newest message that the pinned card posted shows as the conversation's grey line does, with no account id: "You sent your account for this trade.", "mai sent their account for this trade." or "Trade update. Look at the box at the top of this chat." Since 2026-11-23 a newest message that is a sticker shows as the word "Sticker", after "You: " when it is this pod's own. Since 2026-11-24 a newest message that was deleted shows as "Message deleted", with no "You: " before it, and one that was edited shows with its new text, which is what the masterpod hands out for it. A newest message that is a video, in a chat that takes videos (hasVideos), shows as the word "Video", after "You: " when it is this pod's own. A newest message that is a photo, which is one whose whole text is the text of a photo message (../chat-photo), shows as the word "Photo" in the same way, in every kind of chat. Empty until the page has opened the message. */
  preview(room: RoomItem, opened: RoomPreviews): string {
    const words = this.lang.words();
    const last = room.lastMessage;
    if (!last) return words.chat.noMessages;
    if (last.deleted) return words.chat.messageDeleted;
    const mine = last.senderAnopodId === this.session.anopodId();
    const notice = opened.notices.get(previewKey(last));
    if (notice === 'trade') return words.chatRoom.tradeUpdate;
    if (notice === 'account') {
      const name = room.members.find((m) => m.anopodId === last.senderAnopodId)?.username ?? last.senderAnopodId.slice(0, 8);
      return mine ? words.chatRoom.youSentAccount : words.chatRoom.theySentAccount(name);
    }
    const text = opened.texts.get(previewKey(last));
    if (text === undefined) return '';
    return (mine ? words.chat.youPrefix : '') + (stickerNamed(text) ? words.chatRoom.sticker : this.hasVideos(room) && videoNamed(text) !== null ? words.chatRoom.video : isPhotoText(text) ? words.chatRoom.photo : text);
  }

  /** Decrypts the newest message of each of `rooms` that is not in `opened` yet, and gives what it opened, for the page to add to what it holds (withPreviews); null when there was nothing to open. A page calls it for the rooms it draws, each time its list changed, and keeps the result for as long as it is open, as the Chat page always did. Since 2026-11-24 a newest message that was deleted is passed over: it has no ciphertext, and its preview is words of the wallet's own. */
  async openPreviews(rooms: RoomItem[], opened: RoomPreviews): Promise<RoomPreviews | null> {
    const todo = rooms.filter((r) => r.lastMessage !== null && !r.lastMessage.deleted && r.lastMessage.message !== null && !opened.texts.has(previewKey(r.lastMessage)));
    if (todo.length === 0) return null;
    const texts = new Map<string, string>();
    const notices = new Map<string, TradeMessageKind>();
    for (const room of todo) {
      const last = room.lastMessage;
      if (!last) continue;
      const key = previewKey(last);
      const text = await this.decryptMessage(room, last.message);
      texts.set(key, text === null ? this.lang.words().chat.cannotRead : text.replace(/\s+/g, ' ').trim());
      const kind = text !== null && this.isTrader(room) ? tradeMessageKind(text) : null;
      if (kind) notices.set(key, kind);
    }
    return { texts, notices };
  }

  // --- how a room reads -----------------------------------------------------

  /**
   * The room's title, in the app's language: a public room's name; an old
   * listing room's "Sell 50 anos for THB"; a private room's other people, the
   * invited marked, or "Just you", and for a private room about a listing
   * (2026-11-06) the trade in a few words after them, from the reader's own
   * side since 2026-11-19 (tradeWords): "mai · You are selling 100 anos",
   * where it read "mai · Selling 100 anos for THB"; for a private room
   * about an attestor case (2026-11-12) the case's kind in words after
   * them: "attestorjoy · Assisted transfer case". In a marketplace chat
   * the listing's owner is named among the people also while the owner is
   * not in the chat (ownerGone), so such a chat reads "john · You are
   * buying 100 anos" and not "Just you". A help chat is named by what it
   * is and not by its people: "Help chat" for the member who asked for
   * help, and "Help chat with mai", with that member's username, for a
   * moderator.
   */
  title(room: RoomItem): string {
    const rooms = this.lang.words().rooms;
    if (room.type === 'public') return room.name ?? rooms.publicRoom;
    // An event room is named by its event.
    if (room.event) return room.event.name;
    // A help chat: "Help chat" for the member who asked, and "Help chat with mai" for a moderator.
    if (room.help) return room.help.member.anopodId === this.session.anopodId() ? rooms.helpChat : rooms.helpChatWith(room.help.member.username);
    if (room.type === 'marketplace') {
      const listing = room.listing;
      if (!listing) return rooms.listingRoom;
      const anos = millionthsToAnos(listing.quantity);
      return listing.side === 'sell' ? rooms.sell(anos, listing.currency) : rooms.buy(anos, listing.currency);
    }
    const names = [...this.otherMembers(room).map((m) => m.username), ...room.invited.map((m) => rooms.invited(m.username))];
    // A listing's owner who is not in the chat keeps their name on it.
    const gone = this.ownerGone(room);
    if (gone) names.push(gone.username);
    const people = names.length > 0 ? names.join(', ') : rooms.justYou;
    if (room.caseKind) return `${people} · ${rooms.caseChat[room.caseKind]}`;
    return room.listing ? `${people} · ${this.tradeWords(room)}` : people;
  }

  /** A listing in a few words, in the app's language (2026-11-06): "Selling 100 anos for THB". Since 2026-11-19 for a request, and for a room's title only where tradeWords finds no seller. */
  listingWords(listing: RoomListing): string {
    const rooms = this.lang.words().rooms;
    const anos = millionthsToAnos(listing.quantity);
    return listing.side === 'sell' ? rooms.selling(anos, listing.currency) : rooms.buying(anos, listing.currency);
  }

  /**
   * A listing chat's trade in a few words from the reader's own side
   * (2026-11-19): "You are selling 100 anos" for the seller, "You are
   * buying 100 anos" for the buyer, and for a guest, who is neither, "mai
   * is selling 100 anos" with the seller's username. The seller is the
   * owner of a sell listing and the other trader of a buy listing, as in
   * marketplace.service's mySide. Empty for a room without a listing.
   */
  tradeWords(room: RoomItem): string {
    const listing = room.listing;
    if (!listing) return '';
    const rooms = this.lang.words().rooms;
    const anos = millionthsToAnos(listing.quantity);
    if (this.isTrader(room)) {
      const owner = listing.owner.anopodId === this.session.anopodId();
      return (listing.side === 'sell') === owner ? rooms.youSelling(anos) : rooms.youBuying(anos);
    }
    const seller =
      listing.side === 'sell'
        ? listing.owner.username
        : [...room.members, ...room.invited].find((m) => m.anopodId === room.creatorAnopodId)?.username;
    return seller ? rooms.theySelling(seller, anos) : this.listingWords(listing);
  }

  /** Direct for a private room with exactly one other person, member or invited; else group, public or marketplace. In a marketplace chat the listing's owner counts as a person of the room also while the owner is not in it (ownerGone). An event room is a group, also while it has two people or one. */
  kind(room: RoomItem): RoomKind {
    if (room.type !== 'private') return room.type;
    if (room.event) return 'group';
    return this.otherMembers(room).length + room.invited.length + (this.ownerGone(room) ? 1 : 0) === 1 ? 'direct' : 'group';
  }

  /** The one other person of a direct room: a member, an invited person, or the owner of a marketplace chat's listing who is not in the chat (ownerGone); null for every other room. */
  otherPerson(room: RoomItem): RoomMember | null {
    if (this.kind(room) !== 'direct') return null;
    return this.otherMembers(room)[0] ?? room.invited[0] ?? this.ownerGone(room);
  }

  /** True for a chat in which a video call can be started: a chat with one person or a group chat, which is a private room that is about no listing and no attestor case and is no help chat. The masterpod holds the same rule (/start-chat-call). */
  hasCalls(room: RoomItem): boolean {
    return room.type === 'private' && !room.listingId && !room.caseId && !room.help;
  }

  /** True for a chat into which a video can be sent, and in which a message that names a video is drawn as one: a chat with one person or a group chat, which is a private room that is about no listing and no attestor case and is no help chat, and a public room. An old marketplace room is none. They are the chats in which a person edits and deletes their own messages. The masterpod holds the same rule (/start-video-upload). */
  hasVideos(room: RoomItem): boolean {
    return room.type === 'public' || (room.type === 'private' && !room.listingId && !room.caseId && !room.help);
  }

  /** The line about the video call that is running in a chat: who started it, by the chat's list of members; null for a chat with no call. In an event room it says who began the event. */
  callLine(room: RoomItem): string | null {
    const call = room.call;
    if (!call) return null;
    const words = this.lang.words().call;
    const event = this.lang.words().events;
    if (call.startedBy === this.session.anopodId()) return room.event ? event.youBegan : words.youStarted;
    const starter = room.members.find((member) => member.anopodId === call.startedBy);
    if (room.event) return starter ? event.beganBy(starter.username) : event.happeningNow;
    return starter ? words.startedBy(starter.username) : words.running;
  }

  /** True for an event room: the chat room of the people who are coming to an event. The masterpod marks it (`event`). Nobody is invited into one, and only the event's creator begins a video call in one: the masterpod refuses both, and the conversation page offers neither. */
  isEventRoom(room: RoomItem): boolean {
    return !!room.event;
  }

  /** True when this pod can begin a video call in a chat while none is running there: in a chat with one person and in a group chat every member, and in an event room the event's creator alone, and not once the event is cancelled. */
  canBegin(room: RoomItem): boolean {
    if (!this.hasCalls(room)) return false;
    return !room.event || (room.creatorAnopodId === this.session.anopodId() && room.event.cancelledAt === null);
  }

  /** True for a marketplace chat: a private room about a listing. An old marketplace room, which has the type `marketplace`, is none. */
  isMarketChat(room: RoomItem): boolean {
    return room.type === 'private' && !!room.listing;
  }

  /** True for a closed marketplace chat: its listing is closed. Its messages stay and can be read by everybody in it, and nobody can write in it: the masterpod refuses a message there, and the conversation page shows no message box. */
  isClosed(room: RoomItem): boolean {
    return this.isMarketChat(room) && room.listing?.status === 'closed';
  }

  /** Which part of the Chat page a room stands in: a marketplace chat in the part Marketplace, every other room in the part Chats. */
  partOf(room: RoomItem): ChatPart {
    return this.isMarketChat(room) ? 'market' : 'chats';
  }

  /** True for a help chat: the chat that a moderator started for a member's help request. The masterpod marks it (`help`). Nobody is invited into one, nobody edits or deletes a message in one, and nobody leaves one before it has ended: the masterpod refuses all three, and the conversation page offers none of them. */
  isHelpChat(room: RoomItem): boolean {
    return !!room.help;
  }

  /** True for a help chat that a moderator has ended. Its messages stay and can be read by everybody in it, and nobody can write in it: the masterpod refuses a message there, and the conversation page shows no message box. Everybody in it can leave it then. */
  helpEnded(room: RoomItem): boolean {
    return room.help?.status === 'ended';
  }

  /** The last whole day on which an ended help chat can still be read, in the app's language: "January 11, 2027" in English. The masterpod hands out the moment before which it deletes nothing of the chat; the day before that moment's day, by this device's clock, is the last one that the chat is there for from its morning to its night. Null for a chat that is no ended help chat. */
  helpReadableUntil(room: RoomItem): string | null {
    const after = room.help?.deletedAfter;
    if (!after) return null;
    const moment = new Date(after);
    const day = new Date(moment.getFullYear(), moment.getMonth(), moment.getDate() - 1);
    return day.toLocaleDateString(this.lang.tag(), { day: 'numeric', month: 'long', year: 'numeric' });
  }

  /**
   * The owner of a marketplace chat's listing, when the owner is not in the
   * chat: neither a member nor invited. That is an owner who did not accept
   * the invitation, and an owner who left the chat while a member could
   * still leave one. The owner's id and username stand on the room's
   * listing, so the chat's row and header still show that name and face.
   * Null when the owner is in the chat or invited, when this pod is the
   * owner, and for every room that is no marketplace chat.
   */
  ownerGone(room: RoomItem): RoomMember | null {
    if (!this.isMarketChat(room) || !room.listing) return null;
    const owner = room.listing.owner;
    if (owner.anopodId === this.session.anopodId()) return null;
    const here = room.members.some((m) => m.anopodId === owner.anopodId) || room.invited.some((m) => m.anopodId === owner.anopodId);
    return here ? null : owner;
  }

  /**
   * Whether this pod is one of the two traders of a marketplace chat
   * (2026-11-12): a private room about a listing, and this pod is the
   * room's creator, the person who pressed Connect, or the listing's owner.
   * Anyone else in such a room is a guest, as an attestor invited into it is.
   */
  isTrader(room: RoomItem): boolean {
    const me = this.session.anopodId();
    return room.type === 'private' && !!room.listing && (room.creatorAnopodId === me || room.listing.owner.anopodId === me);
  }

  /** For a trader of a marketplace chat (isTrader), the other of the two, the creator or the listing's owner, found among the room's members and its invited, and for an owner who is in neither as the room's listing names the owner; null for every other room. */
  otherTrader(room: RoomItem): RoomMember | null {
    if (!this.isTrader(room) || !room.listing) return null;
    const other = room.creatorAnopodId === this.session.anopodId() ? room.listing.owner.anopodId : room.creatorAnopodId;
    return room.members.find((m) => m.anopodId === other) ?? room.invited.find((m) => m.anopodId === other) ?? (other === room.listing.owner.anopodId ? room.listing.owner : null);
  }

  /** For a trader of a marketplace chat, the anoPod id of the other of the two, the room's creator or the listing's owner, also when that person is not in the room; null for every other room, and when this pod is neither of the two. */
  otherTraderId(room: RoomItem): string | null {
    const me = this.session.anopodId();
    if (room.type !== 'private' || !room.listing || me === null) return null;
    if (room.creatorAnopodId === me) return room.listing.owner.anopodId;
    return room.listing.owner.anopodId === me ? room.creatorAnopodId : null;
  }

  /**
   * For a trader in a closed marketplace chat: the open marketplace chat
   * with the same other trader, which the closed chat points to ("You have
   * an open chat with john."). Of this pod's other marketplace chats whose
   * listing is open, whose two traders are the same two people and in
   * which the listing's owner is a member or invited; with several, the one
   * with the newest activity. Null when there is none, and for a room in
   * which this pod is no trader. Read from the chat list in memory.
   */
  openChatWith(room: RoomItem): RoomItem | null {
    const other = this.otherTraderId(room);
    if (other === null) return null;
    const open = (this.session.chatRooms()?.rooms ?? []).filter((entry) => entry.chatRoomId !== room.chatRoomId && !this.isClosed(entry) && this.otherTraderId(entry) === other && this.ownerGone(entry) === null);
    return this.sorted(open)[0] ?? null;
  }

  /** The icon of a room that is not a direct chat. A help chat with more than one other person in it has an icon of its own, and so has an event room, where the icon stands while the event has no picture. */
  icon(room: RoomItem): string {
    const kind = this.kind(room);
    if (room.help) return 'support_agent';
    if (room.event) return 'event';
    return kind === 'public' ? 'public' : kind === 'marketplace' ? 'storefront' : 'group';
  }

  /** When the room was last active: its newest message, else its creation. */
  activityAt(room: RoomItem): string {
    return room.lastMessage?.createdAt ?? room.createdAt;
  }

  /** Newest activity first. */
  sorted(rooms: RoomItem[]): RoomItem[] {
    return [...rooms].sort((a, b) => this.activityAt(b).localeCompare(this.activityAt(a)));
  }

  /** The list's time, in the app's language (the language service's tag and day words): today the time, yesterday "Yesterday", within six days the weekday, else the date, with the year when it is another year. */
  shortWhen(iso: string): string {
    const date = new Date(iso);
    const days = daysAgo(date);
    if (days <= 0) return date.toLocaleTimeString(this.lang.tag(), { hour: '2-digit', minute: '2-digit' });
    if (days === 1) return this.lang.words().dates.yesterday;
    if (days < 7) return date.toLocaleDateString(this.lang.tag(), { weekday: 'short' });
    return date.toLocaleDateString(this.lang.tag(), { day: 'numeric', month: 'short', year: sameYear(date) ? undefined : 'numeric' });
  }

  /** A group's time in a conversation: hours and minutes, in the app's language. */
  timeOf(iso: string): string {
    return new Date(iso).toLocaleTimeString(this.lang.tag(), { hour: '2-digit', minute: '2-digit' });
  }

  /** A conversation's day line, in the app's language: "Today", "Yesterday", else the date in full, with the year when it is another year. */
  dayLabel(iso: string): string {
    const date = new Date(iso);
    const days = daysAgo(date);
    if (days <= 0) return this.lang.words().dates.today;
    if (days === 1) return this.lang.words().dates.yesterday;
    return date.toLocaleDateString(this.lang.tag(), { day: 'numeric', month: 'long', year: sameYear(date) ? undefined : 'numeric' });
  }

  // --- the chats about a case (wallet spec 13.3, 2026-11-12) -------------------

  /**
   * The attestor's side: the room about this case that this pod created with
   * the person in it, a member first, else invited. When there is none: the
   * newest room about this case that this pod created with no member but
   * this pod and nobody invited, which is the room of a person who declined.
   * Else null. Live from session.chatRooms.
   */
  caseRoomWith(caseId: string, anopodId: string): RoomItem | null {
    const me = this.session.anopodId();
    const mine = (this.session.chatRooms()?.rooms ?? []).filter((r) => r.caseId === caseId && r.creatorAnopodId === me);
    const joined = mine.find((r) => r.members.some((m) => m.anopodId === anopodId));
    if (joined) return joined;
    const invited = mine.find((r) => r.invited.some((m) => m.anopodId === anopodId));
    if (invited) return invited;
    const empty = mine.filter((r) => r.invited.length === 0 && r.members.every((m) => m.anopodId === me));
    return empty.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  }

  /** The person's side: the rooms about this case that this pod is in. */
  caseRoomsOf(caseId: string): RoomItem[] {
    return (this.session.chatRooms()?.rooms ?? []).filter((r) => r.caseId === caseId);
  }

  /** The person's side: the invites to this pod into a room about this case. */
  caseInvitesOf(caseId: string): InviteItem[] {
    return (this.session.chatRooms()?.invites ?? []).filter((i) => i.caseId === caseId);
  }

  /**
   * The person's side: the attestors who have a chat with this pod about
   * this case (2026-11-12), for the invite into the marketplace chat of a
   * disputed trade. From this pod's rooms about the case that another pod
   * created, that creator as the room lists its members (id and username),
   * each once: only an attestor makes a room about a case.
   */
  caseAttestors(caseId: string): RoomMember[] {
    const me = this.session.anopodId();
    const attestors = new Map<string, RoomMember>();
    for (const room of this.caseRoomsOf(caseId)) {
      if (room.creatorAnopodId === me) continue;
      const creator = room.members.find((m) => m.anopodId === room.creatorAnopodId);
      if (creator && !attestors.has(creator.anopodId)) attestors.set(creator.anopodId, creator);
    }
    return [...attestors.values()];
  }

  /**
   * Start chat on a case, the attestor's button: the Message someone flow of
   * New chat, with the case. The person's chat public keys (read first, so a
   * person without them makes no room), a new room key wrapped to this pod,
   * /create-chat-room private with the caseId, the key kept, the person
   * invited with the key wrapped to theirs, the room list refreshed. The
   * answer is the refusal of the call that failed, else the invite's.
   */
  async startCaseChat(caseId: string, anopodId: string): Promise<ApiResponse<unknown>> {
    const chat = this.session.getChatKeys();
    if (!chat) throw new Error(this.lang.words().common.noChatKeys);
    const keys = await this.api.getChatPublicKeys([anopodId]);
    const theirs = keys.ok ? keys.body.keys.find((k) => k.anopodId === anopodId) : undefined;
    if (!theirs) throw new Error(this.lang.words().common.podHasNoChatKeys);
    const roomKey = this.crypto.newRoomKey();
    const ownKey = await this.crypto.wrapRoomKey(roomKey, this.crypto.toHex(chat.p256Public), this.crypto.toHex(chat.kemPublic));
    const created = await this.api.createChatRoom('private', undefined, this.crypto.toHex(ownKey), undefined, caseId);
    if (!created.ok) return created;
    const chatRoomId = created.body.chatRoomId;
    this.session.roomKeys.set(chatRoomId, roomKey);
    const theirKey = this.crypto.toHex(await this.crypto.wrapRoomKey(roomKey, theirs.chatPublicKey, theirs.chatPublicKeyPq));
    const invited = await this.api.inviteToChatRoom(chatRoomId, anopodId, theirKey);
    await this.refreshRooms();
    return invited;
  }

  /**
   * The ordinary private chat with one anoPod, for a button outside New
   * chat (wallet spec 14.3: a moderator's "Chat with this person" on the
   * Business pods page; since wallet spec 16.5 also the two chat buttons
   * of a report's card there): the Message someone flow of New chat, which
   * refuses one's own anoPod as that page does. The room list is read
   * first; with no list in memory and a read that failed, nobody knows
   * whether the two have a room, so the refusal is the answer and no room
   * is made. When the two already have a private room of just the two of
   * them that is about no listing and no case and is no help chat or event
   * room, its id is the answer.
   * Otherwise the person's chat public keys (read first, so a person
   * without them makes no room), a new room key wrapped to this pod,
   * /create-chat-room private, the key kept, the person invited with the
   * key wrapped to theirs, the room list refreshed. The answer is the
   * room's id, or the refusal of the call that failed.
   */
  async openPrivateChat(anopodId: string): Promise<string | ApiResponse<unknown>> {
    const me = this.session.anopodId();
    const chat = this.session.getChatKeys();
    if (me === null || !chat) throw new Error(this.lang.words().common.noChatKeys);
    if (anopodId === me) throw new Error(this.lang.words().chatNew.thatIsYou);
    const read = await this.refreshRooms();
    if (!read.ok && this.session.chatRooms() === null) return read;
    const existing = (this.session.chatRooms()?.rooms ?? []).find((room) => {
      if (room.type !== 'private' || room.listingId || room.caseId || room.help || room.event) return false;
      const ids = [...room.members, ...room.invited].map((m) => m.anopodId);
      return ids.length === 2 && ids.includes(me) && ids.includes(anopodId);
    });
    if (existing) return existing.chatRoomId;
    const keys = await this.api.getChatPublicKeys([anopodId]);
    const theirs = keys.ok ? keys.body.keys.find((k) => k.anopodId === anopodId) : undefined;
    if (!theirs) throw new Error(this.lang.words().common.podHasNoChatKeys);
    const roomKey = this.crypto.newRoomKey();
    const ownKey = await this.crypto.wrapRoomKey(roomKey, this.crypto.toHex(chat.p256Public), this.crypto.toHex(chat.kemPublic));
    const created = await this.api.createChatRoom('private', undefined, this.crypto.toHex(ownKey));
    if (!created.ok) return created;
    const chatRoomId = created.body.chatRoomId;
    this.session.roomKeys.set(chatRoomId, roomKey);
    const theirKey = this.crypto.toHex(await this.crypto.wrapRoomKey(roomKey, theirs.chatPublicKey, theirs.chatPublicKeyPq));
    const invited = await this.api.inviteToChatRoom(chatRoomId, anopodId, theirKey);
    await this.refreshRooms();
    return invited.ok ? chatRoomId : invited;
  }

  // --- the help chats ---------------------------------------------------------

  /**
   * The chat list in memory brought up to date for one help chat: after
   * this pod's own start, join or end, and before a page opens a help chat
   * that the list does not hold yet. It is the read of what is new
   * (refreshNews): a start, a join and an end each change one room, which
   * that read brings whole, and they take nothing out of the list, so the
   * whole list does not travel for them. A read of what is new can pass a
   * change by when another change of this pod's chats was written at the
   * same instant, and its answer is dropped when another read gave the
   * list its next number in between. So `wanted` says what the list has to
   * hold afterwards, and only when it does not is the whole list read
   * (refreshRooms). The answer is the last read's, so a caller can report
   * a refusal.
   */
  async readForHelpChat(wanted: (rooms: RoomItem[]) => boolean): Promise<ApiResponse<RoomsRead>> {
    const read = await this.refreshNews();
    if (!read.ok || !this.session.hasSession() || wanted(this.session.chatRooms()?.rooms ?? [])) return read;
    return this.refreshRooms();
  }

  /**
   * Start chat on a help request, the moderator's button on the Help
   * requests page. The masterpod is asked for the chat public keys of the
   * member who asked and of every other moderator on its list
   * (/list-help-chat-keys). A new room key is made and wrapped once for each
   * of them and once for this pod, and /start-help-chat carries the wrapped
   * keys: the masterpod makes the chat with this pod and the member in it,
   * and keeps the other moderators' keys as their help invites. When the
   * masterpod answers that its list of moderators has changed since the keys
   * were asked for, the keys are asked for again and the start is sent once
   * more, with a new room key; a second such answer is the answer.
   *
   * The room key is not kept here. The chat list is read after a start
   * that went through (readForHelpChat), and the chat's key is taken from
   * that list as the masterpod holds it for this pod (roomKeyOf). So a
   * start whose first answer was lost, and which the masterpod answers
   * with 200 and the chat that it made the first time, leaves no key in
   * this tab that no chat has. That read also brings the chat into the
   * list in memory before the conversation page opens it. The answer is
   * the refusal of the call that failed, else the start's.
   */
  async startHelpChat(helpRequestId: string): Promise<ApiResponse<{ helpRequestId: string; chatRoomId: string }>> {
    const me = this.session.anopodId();
    const chat = this.session.getChatKeys();
    if (me === null || !chat) throw new Error(this.lang.words().common.noChatKeys);
    for (let round = 0; ; round += 1) {
      const listed = await this.api.listHelpChatKeys(helpRequestId);
      if (!listed.ok) return { ok: false, status: listed.status, body: listed.body as unknown as { helpRequestId: string; chatRoomId: string } };
      const member = listed.body.member;
      if (!member) throw new Error(this.lang.words().common.podHasNoChatKeys);
      const roomKey = this.crypto.newRoomKey();
      const keys = [{ anopodId: me, hpkeKey: this.crypto.toHex(await this.crypto.wrapRoomKey(roomKey, this.crypto.toHex(chat.p256Public), this.crypto.toHex(chat.kemPublic))) }];
      for (const pod of [member, ...listed.body.moderators]) {
        keys.push({ anopodId: pod.anopodId, hpkeKey: this.crypto.toHex(await this.crypto.wrapRoomKey(roomKey, pod.chatPublicKey, pod.chatPublicKeyPq)) });
      }
      const started = await this.api.startHelpChat(helpRequestId, keys);
      const listChanged = !started.ok && started.status === 409 && (started.body as Partial<ApiError> | null)?.error === 'moderator list changed';
      if (listChanged && round === 0) continue;
      if (started.ok) await this.readForHelpChat((rooms) => rooms.some((room) => room.chatRoomId === started.body.chatRoomId));
      return started;
    }
  }

  /** Join chat on a current help request, the moderator's button on the Help requests page: /join-help-chat, and after a join that went through the read of the chat list (readForHelpChat), so that the chat is in the list in memory, with this pod's key for it, before the conversation page opens it. */
  async joinHelpChat(helpRequestId: string): Promise<ApiResponse<{ helpRequestId: string; chatRoomId: string }>> {
    const joined = await this.api.joinHelpChat(helpRequestId);
    if (joined.ok) await this.readForHelpChat((rooms) => rooms.some((room) => room.chatRoomId === joined.body.chatRoomId));
    return joined;
  }

  /** End chat on a current help request, a moderator's button on the Help requests page and in the chat's own menu: /end-help-chat, and then the read of the chat list (readForHelpChat), so that the chat shows as ended in this tab at once. A moderator who ends a chat without being in it has no room of it in the list, and the read brings none. */
  async endHelpChat(helpRequestId: string): Promise<ApiResponse<{ helpRequestId: string; status: 'ended' }>> {
    const ended = await this.api.endHelpChat(helpRequestId);
    if (ended.ok) await this.readForHelpChat((rooms) => !rooms.some((room) => room.help?.helpRequestId === helpRequestId && room.help.status !== 'ended'));
    return ended;
  }

  /** For a person who declined: invited again into the same room, with the room's key wrapped to theirs; the room list refreshed. */
  async inviteAgain(room: RoomItem, anopodId: string): Promise<ApiResponse<{ inviteId: string }>> {
    const theirKey = await this.wrapFor(room.chatRoomId, anopodId);
    const invited = await this.api.inviteToChatRoom(room.chatRoomId, anopodId, theirKey);
    await this.refreshRooms();
    return invited;
  }

  private otherMembers(room: RoomItem): RoomMember[] {
    const me = this.session.anopodId();
    return room.members.filter((m) => m.anopodId !== me);
  }
}

/** The key under which a page keeps a newest message's preview (2026-11-24; wallet spec 4.19): the message's id and the position of its newest edit, 0 for a message that was never edited. An edited message keeps its id, so the id alone would keep the old text in the row. */
function previewKey(last: LastMessage): string {
  return `${last.messageId}:${last.editPosition ?? 0}`;
}

/** The local calendar day of a time, as a key: the value of ChatService.today. */
function dayOf(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** Whole days from the start of `date`'s day to the start of today, by the local clock. */
function daysAgo(date: Date): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return Math.round((today - day) / DAY_MS);
}

function sameYear(date: Date): boolean {
  return date.getFullYear() === new Date().getFullYear();
}
