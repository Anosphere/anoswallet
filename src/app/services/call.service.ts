import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import type { DisconnectReason, LocalAudioTrack, LocalTrack, LocalVideoTrack, Room, Track } from 'livekit-client';
import { CALL_NOTICE_MS, SCREEN_SOUND } from '../constants';
import { ChatService } from './chat.service';
import { CryptoService } from './crypto.service';
import { ApiError, ApiResponse } from './log.service';
import { CallEntry, MasterpodApiService, RoomCall, RoomItem } from './masterpod-api.service';
import { SessionService } from './session.service';

/** livekit-client, the library of LiveKit's makers for browsers. It is fetched when a person opens the page of a call and not before. */
type Library = typeof import('livekit-client');

/**
 * Where the page of a call stands. before: the page before the call, with
 * the person's own picture and the button that starts or joins. entering:
 * that button was tapped. in: in the call. reconnecting: the connection
 * was cut and the library is bringing it back. lost: it did not come
 * back. ended: the call is over. full: the call has as many people as it
 * takes. unavailable: calls are off, the media server gives no answer, or
 * this page could not fetch the library. removed: the person in charge of
 * the call took this person out of it. failed: the join did not work for
 * another reason.
 */
export type CallPhase = 'before' | 'entering' | 'in' | 'reconnecting' | 'lost' | 'ended' | 'full' | 'unavailable' | 'removed' | 'failed';

/** One other person in the call, as the call's screen draws them. */
export interface CallPerson {
  anopodId: string;
  /** The person's username, from the chat's list of members; null for somebody who is in the call and no longer in that list. */
  username: string | null;
  /** The picture of the person's camera, or null while their camera is off: the screen then shows their selfie. */
  video: Track | null;
  /** The picture of the screen that the person shares, or null: the person shares none, or its picture has not come yet. */
  screen: Track | null;
  /** The person shares a screen. */
  sharing: boolean;
  micOn: boolean;
  speaking: boolean;
}

/**
 * What the call's screen says for some seconds, in one line: the person in
 * charge turned this person's microphone off (micOffBy, with that person's
 * username or null); a person could not be taken out of the call
 * (notRemoved) or their microphone could not be turned off (notMuted), each
 * with that person's username or null; the call could not be ended for
 * everybody (notEnded); this device's screen could not be shared
 * (notShared).
 */
export type CallNotice = { kind: 'micOffBy' | 'notRemoved' | 'notMuted'; who: string | null } | { kind: 'notEnded' | 'notShared' };

/** The size at which this device's camera is read: at most 960 by 540. The library sends it in three sizes, and the media server hands each person the size that fits their screen and their connection. */
const CAMERA = { width: 960, height: 540 } as const;

/**
 * A video call in a chat (the plan is forclaude/video-chat-plan-1.md). A
 * call is one session of video chat, from the moment a member of a chat
 * starts it until the last person has left it. One call at a time, and
 * only while its page (pages/call.page.ts) is on the screen: the page
 * calls prepare when it opens and close when it is left.
 *
 * The masterpod decides who may join: /start-chat-call and
 * /join-chat-call answer with the call's id, the media server's address
 * and an access token. The page then connects to the media server
 * directly, with livekit-client, and picture and sound travel between the
 * browser and that server. They pass neither the wallet's server nor the
 * masterpod.
 *
 * Every frame of picture and sound is encrypted before it leaves the
 * browser, with a key that this service derives from the chat's room key
 * and the call's id (crypto.service's callKey). The media server has no
 * room key, and the masterpod has none but an event room's
 * (events.service.ts), so neither can decrypt a frame of a call in any
 * other chat. The
 * library does the encrypting in a worker, a file of the wallet's own
 * (call-e2ee.worker.ts). In the other direction this service shows and
 * plays only what was encrypted with that key: a picture or a sound that
 * arrives unencrypted, which only somebody with the media server's API
 * secret could send, is not taken.
 *
 * The call is left when its page is left, when the page is closed or
 * loaded again, and at the moment at which the wallet learns that the
 * login has ended (app.ts's loggedOut, before its box). Nothing of a call
 * is written into the browser's storage. The Log page shows the two
 * requests with their answers, as it shows every request of the wallet.
 *
 * The camera and the microphone are this service's, not a connection's:
 * the library is told not to stop them when a connection ends. So after
 * a call that was lost or has ended the page still shows the person's
 * own picture, and the next call from that page sends both again. They
 * are given back to the phone when the page is left (close).
 *
 * A person can share a screen (the plan is
 * forclaude/call-and-live-additions-plan-1.md): the whole screen of their
 * computer, one window or one browser tab, which the browser itself lets
 * them pick (getDisplayMedia), with its sound where the browser hands one
 * over. It goes to the others beside the camera's picture and the
 * microphone's sound, encrypted with the call's key as they are. One
 * person shares at a time: while another person shares, this device
 * starts none, and of two people who began in the same moment the one
 * with the higher pod id stops. The library is told to stop nothing by
 * itself, so this service stops the browser's capture of a shared
 * screen: at its own button, and whenever the connection ends
 * (stopSharing, drop).
 *
 * One person is in charge of a call: the person who started it, for as
 * long as it runs (`startedBy`, from the masterpod's answer). That person
 * can take another person out of the call, turn another person's
 * microphone off and end the call for everybody, each by a request to the
 * masterpod, which asks the media server (takeOut, turnOff, endForAll).
 * The wallet of a person who was taken out is told so by the media
 * server, and the masterpod refuses that person the call from then on:
 * both lead to the phase removed. A microphone that the person in charge
 * turned off is off at this device's own switch too, and its person can
 * turn it on again.
 *
 * In an event room, the chat room of the people who are coming to an
 * event (the plan is forclaude/events-plan-1.md), only the event's
 * creator starts a call, which is how the event begins; the masterpod
 * refuses everybody else's start, and the page offers them none. A
 * person who joins an event's call joins with the microphone off and
 * turns it on to speak; the creator joins with it on (prepare).
 */
@Injectable({ providedIn: 'root' })
export class CallService {
  private readonly api = inject(MasterpodApiService);
  private readonly chats = inject(ChatService);
  private readonly crypto = inject(CryptoService);
  private readonly session = inject(SessionService);

  readonly phase = signal<CallPhase>('before');
  /** The other people in the call, in the order in which the screen shows them. */
  readonly people = signal<CallPerson[]>([]);
  /** The phone is being asked for the camera and the microphone. */
  readonly asking = signal(false);
  /** The phone, or its owner, refused the camera and the microphone: the person can join and only watch and listen. A device that has neither has refused nothing. */
  readonly refused = signal(false);
  /** This device's own picture, or null while its camera is off or it has none. */
  readonly ownVideo = signal<LocalVideoTrack | null>(null);
  readonly hasMic = signal(false);
  readonly hasCamera = signal(false);
  readonly micOn = signal(false);
  readonly cameraOn = signal(false);
  /** The front camera is the one in use: its picture is shown mirrored, as a mirror shows a face. */
  readonly front = signal(true);
  /** This device has more than one camera: only then does the call's screen have the button that switches between them. */
  readonly twoCameras = signal(false);
  /** This person is speaking. */
  readonly speaking = signal(false);
  /** A switch is being changed. */
  readonly busy = signal(false);
  /** This browser can share a screen: it has getDisplayMedia. Only then does the call's screen have the button for it. */
  readonly canShare = typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  /** This device shares its screen. */
  readonly sharing = signal(false);
  /** The browser is asking the person what to share, or the shared screen is on its way to the media server. */
  readonly askingScreen = signal(false);
  /** This device's own shared screen, as the call's screen draws it; null while it shares none. */
  readonly ownScreen = signal<LocalVideoTrack | null>(null);
  /** The other person who shares a screen, by their pod's id; null while nobody else does. While it is set, this device's button for sharing is off. */
  readonly sharer = signal<string | null>(null);
  /** The pod that started the call that this page is in or was in last, and so is in charge of it; null before a call. */
  readonly startedBy = signal<string | null>(null);
  /** What the call's screen says for some seconds, or null. */
  readonly notice = signal<CallNotice | null>(null);
  /** The chat panel of the call's screen is open (components/call-chat.component.ts). The shell then plays no sound for a message of that chat. */
  readonly chatOpen = signal(false);
  /** How many people the first page of the call's screen shows: a person who speaks is brought onto it. The page sets it. */
  firstPage = 6;

  private lib: Library | null = null;
  private room: Room | null = null;
  private worker: Worker | null = null;
  private chatRoomId: string | null = null;
  /** The call that this page is in, or was in last. */
  private callId: string | null = null;
  private audioTrack: LocalAudioTrack | null = null;
  private videoTrack: LocalVideoTrack | null = null;
  /** What the browser handed over for a shared screen: its picture and, where the browser gave one, its sound. Empty while this device shares none. */
  private screenTracks: LocalTrack[] = [];
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  /** The sound of each other person, by the id of its track. Everybody is heard all the time, whichever page of people is on the screen. */
  private readonly sounds = new Map<string, HTMLMediaElement>();
  private order: string[] = [];
  private readonly spokeAt = new Map<string, number>();
  private screenLock: WakeLockSentinel | null = null;
  /** The call that this page found over: the chat list may still show it for some seconds. */
  readonly over = signal<string | null>(null);
  /** Counts the page's openings, so that what an earlier opening still awaits is dropped. */
  private opening = 0;

  constructor() {
    // The wallet was locked, or another pod unlocked in this tab: the call is left at that moment.
    effect(() => {
      const pod = this.session.anopodId();
      untracked(() => {
        if (pod === null) void this.close();
      });
    });
  }

  /** The chat of the call's page, as the chat list has it now; null when the list no longer has it. */
  private chat(): RoomItem | null {
    return this.session.chatRooms()?.rooms.find((room) => room.chatRoomId === this.chatRoomId) ?? null;
  }

  /** The call that is running in a chat, by the chat list, or null. A call that a join found over counts as none. */
  running(chat: RoomItem | null): RoomCall | null {
    const call = chat?.call ?? null;
    return call !== null && call.callId !== this.over() ? call : null;
  }

  /**
   * The page of a call has opened for this chat: the library is fetched,
   * and the phone is asked for the camera and the microphone, once for
   * both. Nothing is sent to the masterpod or to the media server here.
   * When the phone refuses both, or has neither, the person can still
   * join, and only watches and listens. When the library does not arrive,
   * because the phone has no connection at that moment or because the
   * wallet's servers no longer have this page's build, the page says that
   * video calls are not available, and the phone is not asked.
   */
  async prepare(chatRoomId: string): Promise<void> {
    await this.close();
    const opening = (this.opening += 1);
    this.chatRoomId = chatRoomId;
    this.over.set(null);
    this.phase.set('before');
    this.asking.set(true);
    try {
      try {
        this.lib ??= await import('livekit-client');
      } catch {
        if (opening === this.opening) this.phase.set('unavailable');
        return;
      }
      const { tracks, refused } = await this.ownTracks(this.lib);
      const cameras = tracks.length > 0 ? await this.cameras() : 0;
      if (opening !== this.opening) {
        tracks.forEach((track) => track.stop());
        return;
      }
      for (const track of tracks) {
        if (track.kind === this.lib.Track.Kind.Audio) this.audioTrack = track as LocalAudioTrack;
        else this.videoTrack = track as LocalVideoTrack;
      }
      this.hasMic.set(this.audioTrack !== null);
      // In an event room a person joins with the microphone off: with dozens of people in a call every open microphone is heard by all. The event's creator joins with it on.
      const quiet = this.audioTrack !== null && this.joinsQuiet();
      if (quiet) await this.audioTrack!.mute();
      if (opening !== this.opening) return;
      this.micOn.set(this.audioTrack !== null && !quiet);
      this.hasCamera.set(this.videoTrack !== null);
      this.cameraOn.set(this.videoTrack !== null);
      this.ownVideo.set(this.videoTrack);
      this.front.set(true);
      this.twoCameras.set(this.videoTrack !== null && cameras > 1);
      this.refused.set(refused);
    } catch {
      // The page stays as it is, with no picture: the person can still join, and only watches and listens.
    } finally {
      if (opening === this.opening) this.asking.set(false);
    }
  }

  /**
   * The camera and the microphone of this device, asked for in one
   * question. A device that lacks one of the two gives the other alone.
   * `refused` says that the phone, or its owner, said no: it is not asked
   * a second time then. A device that has neither gives no track and has
   * refused nothing.
   */
  private async ownTracks(lib: Library): Promise<{ tracks: LocalTrack[]; refused: boolean }> {
    const video = { facingMode: 'user', resolution: CAMERA } as const;
    for (const wanted of [{ audio: true, video }, { audio: true, video: false }, { audio: false, video }]) {
      try {
        return { tracks: await lib.createLocalTracks(wanted), refused: false };
      } catch (err) {
        if ((err as Partial<DOMException> | null)?.name === 'NotAllowedError') return { tracks: [], refused: true };
      }
    }
    return { tracks: [], refused: false };
  }

  /** True when this pod joins the call of this page with the microphone off: in an event room, for everybody but the event's creator. */
  private joinsQuiet(): boolean {
    const chat = this.chat();
    return chat !== null && this.chats.isEventRoom(chat) && chat.creatorAnopodId !== this.session.anopodId();
  }

  /** How many cameras this device has. A browser names them all only once the phone has allowed the camera. */
  private async cameras(): Promise<number> {
    try {
      return (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'videoinput').length;
    } catch {
      return 0;
    }
  }

  /**
   * "Start call" or "Join call" was tapped. In the tap itself the browser
   * is asked to let sound play and to keep the screen on: both are given
   * only when a tap asks. Then the masterpod is asked, by /join-chat-call
   * when the chat list shows a running call and by /start-chat-call when
   * not, the call's key is derived, and the page connects to the media
   * server and sends this device's picture and sound. "Join again", after
   * a call that was lost, asks for that call and for no other: when it is
   * over by then, the page says so and starts nothing. On a page that
   * could not fetch the library, the tap fetches it once more and asks
   * the phone, as the page does when it opens; the next tap enters.
   */
  async enter(): Promise<void> {
    const lib = this.lib;
    const chat = this.chat();
    const phase = this.phase();
    if (lib === null) {
      if (this.chatRoomId !== null && !this.asking()) await this.prepare(this.chatRoomId);
      return;
    }
    if (chat === null || phase === 'entering' || phase === 'in' || phase === 'reconnecting') return;
    this.phase.set('entering');
    const opening = this.opening;
    const keys = new lib.ExternalE2EEKeyProvider();
    const worker = new Worker(new URL('../call-e2ee.worker', import.meta.url), { type: 'module' });
    // stopLocalTrackOnUnpublish: the library must not stop the camera and the microphone when this connection ends. They are stopped in close.
    const room = new lib.Room({ adaptiveStream: true, dynacast: true, stopLocalTrackOnUnpublish: false, encryption: { keyProvider: keys, worker }, videoCaptureDefaults: { resolution: CAMERA } });
    void room.startAudio().catch(() => undefined);
    void this.keepScreenOn();
    let entered = false;
    try {
      const roomKey = await this.chats.roomKeyOf(chat);
      if (roomKey === null) throw new Error('no room key');
      const callId = phase === 'lost' ? this.callId : (this.running(chat)?.callId ?? null);
      const answer = callId === null ? await this.api.startChatCall(chat.chatRoomId) : await this.api.joinChatCall(chat.chatRoomId, callId);
      if (opening !== this.opening) return;
      if (!answer.ok) {
        this.phase.set(this.refusal(answer, callId));
        return;
      }
      this.callId = answer.body.callId;
      this.startedBy.set(answer.body.startedBy);
      const key = await this.crypto.callKey(roomKey, answer.body.callId);
      await keys.setKey(key.buffer.slice(key.byteOffset, key.byteOffset + key.byteLength) as ArrayBuffer);
      await room.setE2EEEnabled(true);
      this.listen(lib, room);
      await room.connect(answer.body.url, answer.body.token);
      if (opening !== this.opening) return;
      this.room = room;
      this.worker = worker;
      entered = true;
      for (const track of [this.audioTrack, this.videoTrack]) {
        if (track !== null) await room.localParticipant.publishTrack(track);
      }
      if (this.room !== room) return;
      this.phase.set('in');
      this.refresh();
    } catch (err) {
      if (opening !== this.opening) return;
      // The media server no longer has the call: it ended between the masterpod's answer and this page's connection.
      const gone = (err as { status?: number } | null)?.status === 404;
      if (gone) this.over.set(this.callId);
      this.phase.set(gone ? 'ended' : 'failed');
      if (entered) await this.drop();
    } finally {
      if (!entered) {
        void room.disconnect(false).catch(() => undefined);
        worker.terminate();
        this.releaseScreen();
      }
    }
  }

  /** What the page says after the masterpod refused a start or a join. */
  private refusal(answer: ApiResponse<CallEntry>, callId: string | null): CallPhase {
    const reason = (answer.body as Partial<ApiError> | null)?.error;
    if (answer.status === 503) return 'unavailable';
    if (answer.status === 403 && reason === 'taken out of this call') return 'removed';
    if (answer.status === 409 && reason === 'call full') return 'full';
    if ((answer.status === 409 && reason === 'call ended') || (answer.status === 404 && reason === 'call not found')) {
      this.over.set(callId);
      return 'ended';
    }
    return 'failed';
  }

  private listen(lib: Library, room: Room): void {
    const event = lib.RoomEvent;
    const again = () => this.refresh();
    room
      .on(event.ParticipantConnected, again)
      .on(event.ParticipantDisconnected, again)
      .on(event.TrackMuted, (publication, participant) => {
        this.turnedOff(lib, room, publication.source, participant.identity);
        again();
      })
      .on(event.TrackUnmuted, again)
      .on(event.TrackPublished, again)
      .on(event.TrackUnpublished, again)
      .on(event.LocalTrackUnpublished, (publication) => {
        // The browser's own control ended the shared screen, and the library took it out of the call: what is left of it is stopped.
        if (publication.source === lib.Track.Source.ScreenShare && this.room === room && this.screenTracks.some((track) => track === publication.track)) void this.stopSharing();
      })
      .on(event.TrackSubscribed, (track, publication) => {
        // Only what was encrypted with the call's key is shown and played. The library would also pass on a
        // picture or a sound that says of itself that it is not encrypted: no wallet sends such a one, so it is
        // not taken at all.
        if (!publication.isEncrypted) {
          publication.setSubscribed(false);
          return;
        }
        if (track.kind === lib.Track.Kind.Audio) this.sounds.set(publication.trackSid, track.attach());
        again();
      })
      .on(event.TrackUnsubscribed, (track, publication) => {
        if (track.kind === lib.Track.Kind.Audio) {
          track.detach();
          this.sounds.delete(publication.trackSid);
        }
        again();
      })
      .on(event.ActiveSpeakersChanged, (speakers) => {
        this.spoke(speakers.map((speaker) => speaker.identity));
        again();
      })
      .on(event.Reconnecting, () => this.reconnecting(room))
      .on(event.SignalReconnecting, () => this.reconnecting(room))
      .on(event.Reconnected, () => {
        if (this.room === room) this.phase.set('in');
      })
      .on(event.Disconnected, (reason) => void this.disconnected(lib, room, reason));
  }

  private reconnecting(room: Room): void {
    if (this.room === room && this.phase() === 'in') this.phase.set('reconnecting');
  }

  /**
   * The connection to the media server is gone for good. After the
   * person's own tap on the red button nothing is said. When the media
   * server has closed the call, as it does when the person in charge ends
   * it for everybody, the page says that the call has ended. When the
   * media server says that this person was removed, the person in charge
   * took them out, and the page says so. In every other case the
   * connection did not come back, and the page says that the call was
   * lost.
   */
  private async disconnected(lib: Library, room: Room, reason: DisconnectReason | undefined): Promise<void> {
    if (this.room !== room) return;
    const ended = reason === lib.DisconnectReason.ROOM_DELETED || reason === lib.DisconnectReason.ROOM_CLOSED;
    const removed = reason === lib.DisconnectReason.PARTICIPANT_REMOVED;
    await this.drop();
    if (ended) this.over.set(this.callId);
    this.phase.set(ended ? 'ended' : removed ? 'removed' : 'lost');
  }

  /**
   * The media server says that something went off. When it is this
   * device's own microphone and this person's own switch is not at work,
   * the person in charge of the call turned it off: the switch shows it
   * as off, and the screen says who it was. The person can turn it on
   * again with the switch.
   */
  private turnedOff(lib: Library, room: Room, source: Track.Source, identity: string): void {
    if (this.room !== room || identity !== room.localParticipant.identity || source !== lib.Track.Source.Microphone || this.busy() || !this.micOn()) return;
    this.micOn.set(false);
    this.say({ kind: 'micOffBy', who: this.nameOf(this.startedBy()) });
  }

  /** A person's username, from the chat's list of members; null for somebody who is no longer in that list. */
  private nameOf(anopodId: string | null): string | null {
    return this.chat()?.members.find((member) => member.anopodId === anopodId)?.username ?? null;
  }

  /** The call's screen says `notice` for CALL_NOTICE_MS, or until the next one. */
  private say(notice: CallNotice): void {
    if (this.noticeTimer !== null) clearTimeout(this.noticeTimer);
    this.notice.set(notice);
    this.noticeTimer = setTimeout(() => {
      this.noticeTimer = null;
      this.notice.set(null);
    }, CALL_NOTICE_MS);
  }

  /** The people who are speaking now. One who is not on the screen's first page takes the place of the person there who spoke longest ago. */
  private spoke(speakers: string[]): void {
    const now = Date.now();
    for (const id of speakers) this.spokeAt.set(id, now);
    for (const id of speakers) {
      const at = this.order.indexOf(id);
      if (at < this.firstPage) continue;
      let place = -1;
      let oldest = Infinity;
      for (let i = 0; i < this.firstPage; i += 1) {
        const there = this.order[i];
        const last = this.spokeAt.get(there) ?? 0;
        if (!speakers.includes(there) && last < oldest) {
          oldest = last;
          place = i;
        }
      }
      if (place >= 0) [this.order[place], this.order[at]] = [this.order[at], this.order[place]];
    }
  }

  /** Reads the people of the call anew from the library. A person keeps their place on the screen; a new one goes to the end. */
  private refresh(): void {
    const lib = this.lib;
    const room = this.room;
    if (lib === null || room === null) return;
    const names = new Map((this.chat()?.members ?? []).map((member) => [member.anopodId, member.username]));
    const found = new Map<string, CallPerson>();
    for (const person of room.remoteParticipants.values()) {
      const camera = person.getTrackPublication(lib.Track.Source.Camera);
      const shot = person.getTrackPublication(lib.Track.Source.ScreenShare);
      const sharing = shot !== undefined && shot.isEncrypted;
      found.set(person.identity, {
        anopodId: person.identity,
        username: names.get(person.identity) ?? null,
        video: camera !== undefined && camera.isEncrypted && !camera.isMuted ? (camera.videoTrack ?? null) : null,
        screen: sharing && !shot.isMuted ? (shot.videoTrack ?? null) : null,
        sharing,
        micOn: person.isMicrophoneEnabled,
        speaking: person.isSpeaking,
      });
    }
    this.order = [...this.order.filter((id) => found.has(id)), ...[...found.keys()].filter((id) => !this.order.includes(id))];
    this.people.set(this.order.map((id) => found.get(id)!));
    this.speaking.set(room.localParticipant.isSpeaking);
    this.sharer.set(this.order.find((id) => found.get(id)!.sharing) ?? null);
    // Two people began to share in the same moment, each before the other's shared screen had reached them: the one whose pod id is the higher stops, which both wallets work out alike.
    if (this.sharing() && this.order.some((id) => found.get(id)!.sharing && id < room.localParticipant.identity)) void this.stopSharing();
  }

  /**
   * "Share screen" was tapped. The browser itself asks the person what to
   * show: the whole screen, one window or one browser tab. The page gets
   * what the person picks, and nothing when the person closes the
   * browser's dialog: nothing happens then. The shared screen and, where
   * the browser hands one over, its sound go to the media server beside
   * the camera's picture and the microphone's sound, encrypted with the
   * call's key. When another person began to share
   * while the dialog was open, what the browser handed over is given
   * back and nothing is sent. When the browser or the media server
   * refuses, the screen says that the screen could not be shared.
   */
  async shareScreen(): Promise<void> {
    const lib = this.lib;
    const room = this.room;
    if (lib === null || room === null || !this.canShare || !this.inCall() || this.sharing() || this.askingScreen() || this.sharer() !== null) return;
    this.askingScreen.set(true);
    let tracks: LocalTrack[] = [];
    try {
      tracks = await lib.createLocalScreenTracks({ audio: SCREEN_SOUND });
      if (this.room !== room || this.sharer() !== null) {
        tracks.forEach((track) => track.stop());
        return;
      }
      this.screenTracks = tracks;
      for (const track of tracks) await room.localParticipant.publishTrack(track);
      if (this.room !== room || this.screenTracks !== tracks) {
        tracks.forEach((track) => track.stop());
        return;
      }
      this.ownScreen.set((tracks.find((track) => track.kind === lib.Track.Kind.Video) as LocalVideoTrack | undefined) ?? null);
      this.sharing.set(true);
      // Another person's shared screen may have come in meanwhile: the rule for two at the same moment is read once more.
      this.refresh();
    } catch (err) {
      // What reached the call already is taken out of it again, and the browser's capture is stopped.
      if (this.screenTracks === tracks) await this.stopSharing();
      tracks.forEach((track) => track.stop());
      // NotAllowedError: the person closed the browser's dialog, or the computer does not let the browser show its screen, which the browser says itself.
      if ((err as Partial<DOMException> | null)?.name !== 'NotAllowedError' && this.room === room) this.say({ kind: 'notShared' });
    } finally {
      this.askingScreen.set(false);
    }
  }

  /**
   * This device stops sharing its screen: at "Stop sharing", when the
   * browser's own control ended it, when another person's shared screen
   * came in the same moment, and whenever the connection ends (drop). The
   * shared screen and its sound are taken out of the call, and the
   * browser's capture is stopped here: the library is told to stop
   * nothing by itself.
   */
  async stopSharing(): Promise<void> {
    const tracks = this.screenTracks;
    const room = this.room;
    this.screenTracks = [];
    this.sharing.set(false);
    this.ownScreen.set(null);
    for (const track of tracks) {
      if (room !== null) await room.localParticipant.unpublishTrack(track, true).catch(() => undefined);
      track.stop();
    }
  }

  /** True when this pod is in charge of the call that this page is in: it started that call. */
  inCharge(): boolean {
    return this.inCall() && this.startedBy() !== null && this.startedBy() === this.session.anopodId();
  }

  /** True while the chat panel of the call's screen shows the messages of this chat. */
  showsChat(chatRoomId: string): boolean {
    return this.chatOpen() && this.chatRoomId === chatRoomId;
  }

  /**
   * The person in charge takes the pod `anopodId` out of the call. The
   * masterpod writes that pod down, refuses it this call from then on,
   * and has the media server put it out; the person's picture then goes
   * from every screen as when a person leaves. True when the masterpod
   * answered that it is done. When it did not, the screen says that the
   * person could not be taken out: they may still be in the call.
   */
  async takeOut(anopodId: string): Promise<boolean> {
    return this.asCharge((chat, call) => this.api.removeChatCallPerson(chat, call, anopodId), { kind: 'notRemoved', who: this.nameOf(anopodId) });
  }

  /**
   * The person in charge turns off the microphone of the pod `anopodId`.
   * The masterpod has the media server turn it off, which tells that
   * person's wallet; the person can turn it on again, and nobody else
   * can. When the masterpod did not answer that it is off, the screen
   * says that the microphone could not be turned off.
   */
  async turnOff(anopodId: string): Promise<boolean> {
    return this.asCharge((chat, call) => this.api.muteChatCallPerson(chat, call, anopodId), { kind: 'notMuted', who: this.nameOf(anopodId) });
  }

  /**
   * The person in charge ends the call for everybody. The masterpod has
   * the media server close the call, which tells every wallet in it, and
   * writes the call's end. This page then says that the call has ended,
   * also when the media server's word does not reach it. When the
   * masterpod did not answer that the call is closed, the screen says
   * that the call could not be ended, and the call goes on.
   */
  async endForAll(): Promise<boolean> {
    const call = this.callId;
    const done = await this.asCharge((chat, id) => this.api.endChatCall(chat, id), { kind: 'notEnded' });
    if (done && call !== null && this.callId === call && this.inCall()) {
      await this.drop();
      this.over.set(call);
      this.phase.set('ended');
    }
    return done;
  }

  /** One request of the person in charge of the call that this page is in. True when the masterpod answered 200. Otherwise the screen says `notice` while this page is still in that call; a call that has ended meanwhile needs no word. */
  private async asCharge(ask: (chatRoomId: string, callId: string) => Promise<ApiResponse<unknown>>, notice: CallNotice): Promise<boolean> {
    const chat = this.chatRoomId;
    const call = this.callId;
    if (chat === null || call === null || !this.inCharge()) return false;
    let answer: ApiResponse<unknown> | null = null;
    try {
      answer = await ask(chat, call);
    } catch {
      answer = null;
    }
    if (answer?.ok) return true;
    const reason = (answer?.body as Partial<ApiError> | null)?.error;
    if (this.callId === call && this.inCall() && !(answer?.status === 409 && reason === 'call ended')) this.say(notice);
    return false;
  }

  /** Turns this device's microphone on or off. */
  async setMic(on: boolean): Promise<void> {
    const track = this.audioTrack;
    if (track === null || this.busy()) return;
    this.busy.set(true);
    try {
      await (on ? track.unmute() : track.mute());
      this.micOn.set(on);
    } catch {
      // The switch stays where it was.
    } finally {
      this.busy.set(false);
    }
  }

  /** Turns this device's camera on or off. While it is off the others see this person's selfie. */
  async setCamera(on: boolean): Promise<void> {
    const track = this.videoTrack;
    if (track === null || this.busy()) return;
    this.busy.set(true);
    try {
      await (on ? track.unmute() : track.mute());
      this.cameraOn.set(on);
      this.ownVideo.set(on ? track : null);
    } catch {
      // The switch stays where it was.
    } finally {
      this.busy.set(false);
    }
  }

  /** Switches between the front and the back camera. */
  async switchCamera(): Promise<void> {
    const track = this.videoTrack;
    if (track === null || this.busy() || !this.cameraOn()) return;
    this.busy.set(true);
    const front = !this.front();
    try {
      await track.restartTrack({ facingMode: front ? 'user' : 'environment', resolution: CAMERA });
      this.front.set(front);
    } catch {
      // The camera that was in use stays.
    } finally {
      this.busy.set(false);
    }
  }

  /** The red button: this person leaves the call. The others go on. The page then leads back to the chat, and leaving the page gives the camera and the microphone back to the phone (close). */
  async leave(): Promise<void> {
    await this.drop();
    this.phase.set('before');
  }

  /** The page of the call is left, or the login has ended: the call is left, and the camera and the microphone are given back to the phone. */
  async close(): Promise<void> {
    this.opening += 1;
    await this.drop();
    this.audioTrack?.stop();
    this.videoTrack?.stop();
    this.audioTrack = null;
    this.videoTrack = null;
    this.chatRoomId = null;
    this.callId = null;
    this.ownVideo.set(null);
    this.hasMic.set(false);
    this.hasCamera.set(false);
    this.micOn.set(false);
    this.cameraOn.set(false);
    this.twoCameras.set(false);
    this.refused.set(false);
    this.asking.set(false);
    this.busy.set(false);
    this.startedBy.set(null);
    this.phase.set('before');
  }

  /** Ends this page's connection to the media server, if it has one, and everything that hangs on it: a shared screen is stopped, the screen's line goes, and the chat panel closes. */
  private async drop(): Promise<void> {
    const room = this.room;
    const worker = this.worker;
    this.room = null;
    this.worker = null;
    // The browser's capture of a shared screen is stopped here: the library is told to stop nothing when a connection ends.
    for (const track of this.screenTracks) track.stop();
    this.screenTracks = [];
    this.sharing.set(false);
    this.askingScreen.set(false);
    this.ownScreen.set(null);
    this.sharer.set(null);
    this.chatOpen.set(false);
    if (this.noticeTimer !== null) clearTimeout(this.noticeTimer);
    this.noticeTimer = null;
    this.notice.set(null);
    for (const sound of this.sounds.values()) sound.remove();
    this.sounds.clear();
    this.order = [];
    this.spokeAt.clear();
    this.people.set([]);
    this.speaking.set(false);
    this.releaseScreen();
    // false: the camera and the microphone are not stopped with the connection.
    if (room !== null) await room.disconnect(false).catch(() => undefined);
    worker?.terminate();
  }

  /** Asks the browser to keep the screen on while the call's page shows. A browser that has no such thing, or refuses, lets the screen go dark as it does on every page. */
  async keepScreenOn(): Promise<void> {
    if (this.screenLock !== null && !this.screenLock.released) return;
    try {
      this.screenLock = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      this.screenLock = null;
    }
  }

  private releaseScreen(): void {
    void this.screenLock?.release().catch(() => undefined);
    this.screenLock = null;
  }

  /** True while this page is connected to the media server, or bringing its connection back. */
  inCall(): boolean {
    const phase = this.phase();
    return phase === 'in' || phase === 'reconnecting';
  }

  /** True for the call that this page is entering or is in. The shell plays no sound for that call: two members who start at the same moment are in one call, which only one of them started. */
  isOwn(callId: string): boolean {
    return this.callId === callId && (this.phase() === 'entering' || this.inCall());
  }
}
