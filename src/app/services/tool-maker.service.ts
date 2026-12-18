import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { JOY_MAX_CONVERSATION_BYTES, JOY_MAX_MESSAGES, JOY_MEMORY_MAX_BYTES } from '../constants';
import type { Words } from '../i18n/en';
import { typeName } from '../anotool-frame';
import { AnoCloudToolsService } from './anocloudtools.service';
import { AnoToolsService, maxPhotoOf } from './anotools.service';
import { CryptoService } from './crypto.service';
import { JoyService, dropToolMakerChat, readToolMakerChat, utf8Length, writeToolMakerChat } from './joy.service';
import { LanguageService } from './language.service';
import { ApiError, ApiResponse, reasonOf } from './log.service';
import { AnoCloudToolKeys, AnoCloudToolOpened, AnoTool, AnoToolDraft, AnoToolDraftEffects, AnoToolKeep, AnoToolTyped, JoyMessage, JoyStop, MasterpodApiService } from './masterpod-api.service';
import { SessionService } from './session.service';

/** How long the wallet waits for the masterpod's answer to the read of the pod's draft and to the keeping of a draft, as for a press of a tool's button. Past it the call is answered like a request that got no answer. A message has no limit on its whole: it is given up when nothing arrives for JOY_SILENCE_MS. */
const DRAFT_TIMEOUT_MS = 30_000;

/** How long a draft waits at the masterpod after Joy's last change of it: the masterpod's number. The wallet works the moment out itself right after a hand-over, whose line names no moment; at the next opening it shows the masterpod's own. */
const DRAFT_WAITS_MS = 24 * 60 * 60 * 1000;

/** What the tool maker is open for: a new tool, or a change of one kept tool, with that tool's id as the masterpod writes it and its title. `cloud` says that it is an anoCloudTool, which its owner uses together with the members whom they invite; the member chose that before the tool maker opened. */
export type MakerAbout = { kind: 'new'; cloud: boolean } | { kind: 'change'; toolId: string; title: string; cloud: boolean };

/**
 * One message of the tool maker's chat as the wallet keeps it: who wrote
 * it, its text and when it was sent (ISO 8601; for an answer of Joy's,
 * when it ended). `end` stands only on an answer of Joy's that did not
 * end as an answer should: `length`, it stops where the model reached
 * its longest answer; `refused`, the model or its company's filter
 * declined; `cut`, the answer failed, or the member left the tool maker,
 * after a part of it had come; `unfinished`, the answer ended with no
 * words, because Joy used every request that one message has. `made`
 * stands on an answer of Joy's whose message made or changed the tool:
 * the page puts the button "Try it" under it. Such an answer carries
 * neither `cut` nor `unfinished`.
 */
export interface MakerMessage {
  role: 'user' | 'assistant';
  text: string;
  at: string;
  end?: 'length' | 'refused' | 'cut' | 'unfinished';
  made?: true;
}

/** What the chat's blob holds: version 1; what the chat is about, a new tool or one kept tool by its id, with `cloud` for a new anoCloudTool; the draft's id once a tool was made; and the messages, oldest first. It is text alone. */
interface MakerChatBlob {
  v: 1;
  about: { kind: 'new'; cloud?: true } | { kind: 'change'; toolId: string };
  draftId: string | null;
  messages: MakerMessage[];
}

/** The draft as the try-out shows it: what /get-anotool answered for the draft's id, with the masterpod's two limits for a photo's file as `maxPhoto` and, for an anoCloudTool, what came with it as `cloud`. Each read gives a new object, so the page builds the try-out anew for it. */
export interface MakerTool {
  toolId: string;
  tool: AnoTool;
  layouts: string[];
  typed: AnoToolTyped[];
  maxPhoto: { bytes: number; pixels: number };
  cloud: AnoCloudToolOpened | null;
}

/** The last line of an answer of /ask-tool-maker: how an answer ended, or the reason an answer failed. */
type LastLine = { done: true; stop: JoyStop } | { error: string };

/** The form of a tool's id as the masterpod writes it. */
const TOOL_ID = /^[0-9a-f]{64}$/;

/**
 * The tool maker (tool-maker.page): the chat in which a member has Joy
 * make an anoTool, or change one that they have, and the draft, the tool
 * that Joy made and that the member has not kept yet.
 *
 * A pod has one draft at the most, at the masterpod: a new tool, or a
 * change of one kept tool. The tool maker is opened for one of the two
 * (open). A new tool is an anoTool or an anoCloudTool, which its owner
 * uses together with the members whom they invite. The member chooses that
 * before, so a waiting draft of the one type is another thing for the
 * other. For a new anoCloudTool each message carries keys that this wallet
 * has just made (anocloudtools.service), of which the masterpod takes the
 * ones of the message with which it writes the draft.
 *
 * It asks the masterpod for the pod's draft first. A draft of the thing
 * that it is opened for is shown, with the chat about it when this
 * browser keeps one. A draft of another thing is handed back to the
 * page, whose box asks before that draft is thrown away.
 *
 * A message (send) shows in the chat at once. It goes to the masterpod
 * with the chat's newest messages that fit its limits (JOY_MAX_MESSAGES,
 * JOY_MAX_CONVERSATION_BYTES), the first of them the member's, with the
 * member's memory file, and for a change with the kept tool's id. The
 * memory file is the one that Joy's service holds when a Joy page has
 * read it in this login, and else it is read here first, as a Joy page
 * reads it, and held for the login. The masterpod hands all of that to
 * OpenAI's model, which answers as Joy, and the answer is read while it
 * arrives. Only the chat's words travel from one message to the next;
 * the masterpod keeps nothing of a message but the draft. A line of the
 * answer says when Joy has begun to make the tool (making), and another
 * names the draft once it is written: the draft is then read
 * (/get-anotool) and the try-out is built anew (tool). A message that
 * did not go, that the masterpod refuses, or whose answer fails before
 * a word of it came and before a tool was made, is taken out of the
 * chat again and its text put back into the message box, with the
 * reason in the red line. An answer that fails later stays as far as it
 * came, marked as cut off. Once the tool was made, an answer is marked
 * neither as cut off nor as unfinished: both marks ask the member to
 * send the message again, and the tool is there, behind the button
 * under the answer.
 *
 * When the member leaves the tool maker in the middle of a message
 * (leave), a request that is under way is ended, and the masterpod then
 * stops its own request to OpenAI; a message whose request has not gone
 * out yet is not sent. A draft that was written by then stays. What had
 * come of the answer stays in the chat, marked as cut off; when nothing
 * had come, the message goes back into the message box, with no red
 * line.
 *
 * The chat is kept in the browser's own database, in the place of the
 * chat with Joy and as one more entry for the pod (joy.service), after
 * the member's own message, after each answer and when a draft was
 * written: encrypted with the anoPod encryption key. It is in this
 * browser on this device only, and the masterpod keeps nothing of it.
 * It is emptied when the tool is kept or thrown away, when the tool
 * maker opens for another thing, and when the masterpod no longer has
 * the draft that it names.
 *
 * A draft is a tool like any other at the masterpod, under an id of its
 * own, so the try-out works as the page of a kept tool does, and what a
 * member saves while trying is saved for real. Keeping a new tool
 * (keepDraft) makes the draft the member's tool, with what was saved
 * while trying it. Keeping a change writes the draft into the kept tool,
 * which keeps everything that it saved, and deletes the draft with what
 * was saved while trying it; before it the page's box says what the
 * change does to what the tool saved (effects). Throwing a draft away
 * deletes it as a tool is deleted (throwAway). The masterpod deletes a
 * draft by itself 24 hours after Joy's last change of it.
 */
@Injectable({ providedIn: 'root' })
export class ToolMakerService {
  private readonly session = inject(SessionService);
  private readonly api = inject(MasterpodApiService);
  private readonly anotools = inject(AnoToolsService);
  private readonly cloudTools = inject(AnoCloudToolsService);
  private readonly crypto = inject(CryptoService);
  private readonly joy = inject(JoyService);
  private readonly lang = inject(LanguageService);

  /** Where the opening of the tool maker stands: `reading` while the masterpod is asked; `ready` once the chat and the draft stand; `failed` when a read got no usable answer, which Retry asks again; `gone` when the tool that is to be changed is not in the pod. Null while the tool maker is not open. */
  readonly state = signal<'reading' | 'ready' | 'failed' | 'gone' | null>(null);
  /** What the tool maker is open for; null until that is known. */
  readonly about = signal<MakerAbout | null>(null);
  /** The chat's messages, oldest first: the member's own and Joy's answers that have ended. */
  readonly messages = signal<MakerMessage[]>([]);
  /** The answer that is being written, as far as it has come; null while none is under way. */
  readonly answer = signal<string | null>(null);
  /** True from a send until its answer has ended or failed. */
  readonly writing = signal(false);
  /** True while Joy hands a tool over in the answer that is being written: from the line that says so until the draft is written, the answer's next piece comes, or the answer ends. */
  readonly making = signal(false);
  /** What the message box holds. It is kept here so that a message that was refused, or that the member left before a word of its answer came, can be put back into it. */
  readonly box = signal('');
  /** The red line above the message box: why the last message was refused or failed. Null when there is nothing to say. */
  readonly error = signal<string | null>(null);
  /** Why no tool can be made now: the pod holds its tools in all, or has kept its tools of 24 hours, and has no draft. The sentence stands in the chat's place and the message box is off. Null when a message can be sent. */
  readonly limit = signal<Exclude<AnoToolKeep, { can: true }> | null>(null);
  /** The pod's draft of the thing that the tool maker is open for; null while it has none. */
  readonly draft = signal<AnoToolDraft | null>(null);
  /** The draft as it was read for the try-out; null while there is none, and while it is being read for the first time. */
  readonly tool = signal<MakerTool | null>(null);
  /** The read of the draft for the try-out failed: the screen of the try-out says so, with Retry. */
  readonly toolFailed = signal(false);

  /** The pod whose tool maker is held here; null while none is. */
  private pod: string | null = null;
  /** Counts the logins this service has seen. An answer that began under an earlier number is dropped. */
  private login = 0;
  /** Counts the openings. An opening that is overtaken by a newer one stops where it is. */
  private opens = 0;
  /** Counts the reads of the draft for the try-out. An answer that comes after a newer read began is dropped. */
  private reads = 0;
  /** The thing that the message box's text was written for, as wantedOf names it. The text is emptied when the tool maker opens for another thing. */
  private boxFor: string | null = null;
  /** The member's memory file as this service read it in this login; null until then. What Joy's service holds comes first (memoryOf). */
  private memory: string | null = null;
  /** Ends the message that is under way, from its first moment, before its request has gone out; null while none is. */
  private stop: AbortController | null = null;
  /** The message that is under way, until it has written into the chat what became of it. An opening waits for it. */
  private sending: Promise<void> = Promise.resolve();
  /** The writes to the browser's database, one after the other, so an older chat never lands on a newer one. */
  private keeping: Promise<void> = Promise.resolve();
  /** What the page that opens next is to say in its line: a tool was kept, or a change of the kept tool that it names was. It is taken once (takeKeptTool, takeKeptChange). */
  private kept: { kind: 'tool'; cloud: boolean } | { kind: 'change'; toolId: string } | null = null;

  constructor() {
    // Another pod in this tab, or none: nothing of the pod before stays here.
    effect(() => {
      const anopodId = this.session.anopodId();
      untracked(() => {
        if (anopodId !== this.pod) this.reset();
      });
    });
  }

  /**
   * Opens the tool maker: for a new tool with null, an anoCloudTool with
   * `cloud`, or for a change of the kept tool that `target` names. The
   * pod's draft is read first. The answer says what the page does next:
   * `ready`, the chat and the draft stand; `failed`, a read got no usable
   * answer (state), also for a business pod, which the masterpod refuses;
   * `gone`, the tool that is to be changed is not in the pod; `{ waiting
   * }`, the pod has a draft of another thing, and nothing is opened until
   * the page's box has asked: the page then throws that draft away
   * (throwWaiting) and opens again, or opens the tool maker for the
   * waiting draft's own thing. `left` when a newer opening overtook this
   * one, or the login ended.
   *
   * A message of the opening before is ended first, and what became of
   * it is written into its chat before anything is read.
   */
  async open(target: string | null, cloud = false): Promise<'ready' | 'failed' | 'gone' | 'left' | { waiting: AnoToolDraft }> {
    const anopodId = this.session.anopodId();
    if (anopodId === null) return 'left';
    if (this.pod !== anopodId) {
      this.reset();
      this.pod = anopodId;
    }
    const open = ++this.opens;
    const login = this.login;
    const still = () => open === this.opens && login === this.login;
    this.stop?.abort();
    await this.sending.catch(() => undefined);
    if (!still()) return 'left';
    this.state.set('reading');
    this.about.set(null);
    this.messages.set([]);
    this.answer.set(null);
    this.making.set(false);
    this.error.set(null);
    this.limit.set(null);
    this.draft.set(null);
    this.forgetTool();
    const wanted = target === null ? wantedOf(null, cloud) : target.toLowerCase();

    const res = await this.api.getAnoToolDraft(DRAFT_TIMEOUT_MS);
    if (!still()) return 'left';
    const draft = res.ok ? draftOf(res.body?.draft) : undefined;
    const keep = res.ok ? keepOf(res.body?.keep) : null;
    if (draft === undefined || keep === null) {
      this.state.set('failed');
      return 'failed';
    }
    // A draft of another thing waits: the page's box asks before it is thrown away.
    if (draft !== null && wantedOf(draft.changes?.toolId ?? null, draft.cloud) !== wanted) {
      this.state.set(null);
      return { waiting: draft };
    }
    // A text that waits in the message box and was written for another thing is emptied only now: after "Cancel" in the page's box it is still there.
    if (this.boxFor !== wanted) this.box.set('');
    this.boxFor = wanted;

    let about: MakerAbout;
    if (target === null) {
      about = { kind: 'new', cloud };
    } else if (draft?.changes) {
      about = { kind: 'change', toolId: draft.changes.toolId, title: draft.changes.title, cloud: draft.cloud };
    } else {
      // No draft of this change yet: the kept tool is read for its title, and for the id as the masterpod writes it.
      const kept = await this.anotools.get(target);
      if (!still()) return 'left';
      // An anoCloudTool of somebody else's is theirs to change: to this pod it is a tool that it does not have.
      const others = kept.ok && kept.body !== null && ('asks' in kept.body || kept.body.cloud?.mine === false);
      if (others || !kept.ok || 'asks' in kept.body || typeof kept.body?.toolId !== 'string' || typeof kept.body.tool?.title !== 'string') {
        const reason = (kept.body as Partial<ApiError> | null)?.error;
        const gone = others || (kept.status === 404 && reason === 'tool not found') || (kept.status === 400 && reason === 'invalid toolId');
        this.state.set(gone ? 'gone' : 'failed');
        return gone ? 'gone' : 'failed';
      }
      about = { kind: 'change', toolId: kept.body.toolId, title: kept.body.tool.title, cloud: (kept.body.cloud ?? null) !== null };
    }

    // The chat that this browser keeps. It is shown when it is about the same thing and names no other draft than the pod's; any other is emptied.
    await this.keeping;
    const chat = await this.openKept(anopodId);
    if (!still()) return 'left';
    const same = chat !== null && (chat.about.kind === 'change' ? about.kind === 'change' && chat.about.toolId === about.toolId : about.kind === 'new' && (chat.about.cloud === true) === about.cloud) && (chat.draftId === null || chat.draftId === draft?.toolId);
    this.about.set(about);
    this.draft.set(draft);
    this.messages.set(same && chat !== null ? chat.messages : []);
    if (chat !== null && !same) this.keepChat();
    this.limit.set(about.kind === 'new' && draft === null && !keep.can ? keep : null);
    this.state.set('ready');
    if (draft !== null) void this.readTool();
    return 'ready';
  }

  /** The member left the tool maker's page: a message that is under way is ended, and the masterpod then stops its request to OpenAI. What became of the message is written into the chat by its own send. The tool as it was read for the try-out is let go, so the page that opens next builds nothing from this visit. */
  leave(): void {
    this.stop?.abort();
    this.forgetTool();
  }

  /**
   * The message box's text goes to the masterpod, as one message of the
   * tool maker. The message shows at once and the box empties; the
   * answer shows while it is written. What the lines of the answer do,
   * and what becomes of a message that is refused, that fails or that
   * the member leaves, is told at this class's head.
   */
  send(): Promise<void> {
    const text = this.box().trim();
    const about = this.about();
    const anopodId = this.session.anopodId();
    if (text === '' || this.writing() || this.state() !== 'ready' || about === null || this.limit() !== null || anopodId === null) return Promise.resolve();
    const words = this.lang.words();
    this.error.set(null);
    if (this.session.getEncryptionKey() === null) {
      this.error.set(words.common.noKeyInRamSentence);
      return Promise.resolve();
    }
    if (utf8Length(text) > JOY_MAX_CONVERSATION_BYTES) {
      this.error.set(words.joy.messageTooLong);
      return Promise.resolve();
    }
    this.sending = this.sendHeld(text, about);
    return this.sending;
  }

  /** The rest of a send: the message into the chat, the memory file, the request with its answer read line by line, and what becomes of the message afterwards. Up to its first wait it runs at once, so a second tap finds an answer under way. */
  private async sendHeld(text: string, about: MakerAbout): Promise<void> {
    const words = this.lang.words();
    const login = this.login;
    const stop = new AbortController();
    this.stop = stop;
    const mine: MakerMessage = { role: 'user', text, at: new Date().toISOString() };
    this.messages.update((list) => [...list, mine]);
    this.box.set('');
    this.writing.set(true);
    this.answer.set('');
    this.making.set(false);
    this.keepChat();
    /** The message did not go, or nothing was answered: it is taken out of the chat again and its text put back into the box, with the reason in the red line. With null no reason is said: the member left. */
    const back = (reason: string | null): void => {
      if (this.stop === stop) this.stop = null;
      this.answer.set(null);
      this.making.set(false);
      this.messages.update((list) => list.filter((message) => message !== mine));
      this.box.update((box) => (box.trim() === '' ? text : `${text}\n${box}`));
      if (reason !== null) this.error.set(reason);
      this.keepChat();
      this.writing.set(false);
    };

    const memory = await this.memoryOf(stop.signal);
    if (login !== this.login) return;
    // The tool maker was left, or opened anew, while the memory file was read: nothing is sent.
    if (memory === 'left') return back(null);
    if ('failure' in memory) return back(memory.failure);
    if (utf8Length(memory.text) > JOY_MEMORY_MAX_BYTES) return back(words.joy.memoryTooLong);
    let keys: AnoCloudToolKeys | null = null;
    if (about.kind === 'new' && about.cloud) {
      try {
        keys = await this.cloudTools.newKeys();
      } catch {
        return back(words.common.noChatKeysUnlock);
      }
      if (login !== this.login) return;
      if (stop.signal.aborted) return back(null);
    }

    let last: LastLine | null = null;
    let made = false;
    const res = await this.api.askToolMaker(
      conversationOf(this.messages()),
      memory.text,
      about.kind === 'change' ? about.toolId : null,
      keys,
      (line) => {
        if (login !== this.login || stop.signal.aborted || typeof line !== 'object' || line === null) return;
        const piece = line as { text?: unknown; making?: unknown; tool?: unknown; done?: unknown; stop?: unknown; error?: unknown };
        if (typeof piece.text === 'string') {
          // The next piece of Joy's words takes the words on the making away.
          this.making.set(false);
          this.answer.update((answer) => (answer ?? '') + piece.text);
        } else if (piece.making === true) this.making.set(true);
        else if (typeof piece.tool === 'string' && TOOL_ID.test(piece.tool)) {
          made = true;
          this.making.set(false);
          this.written(about, piece.tool);
        } else if (piece.done === true) last = { done: true, stop: piece.stop === 'length' || piece.stop === 'refused' ? piece.stop : 'end' };
        else if (typeof piece.error === 'string') last = { error: piece.error };
      },
      stop.signal,
    );
    if (this.stop === stop) this.stop = null;
    if (login !== this.login) return;

    const written = this.answer() ?? '';
    const ended = last as LastLine | null;
    const tried = made ? { made: true as const } : {};
    if (ended !== null && 'done' in ended) {
      // An answer that ended. One with no words at all is one that Joy could not finish: she used every request that a message has. Not so when the tool was made: it is there, and the button under the answer shows it.
      const end = ended.stop !== 'end' ? ended.stop : written.trim() === '' && !made ? ('unfinished' as const) : undefined;
      this.messages.update((list) => [...list, { role: 'assistant', text: written, at: new Date().toISOString(), ...(end ? { end } : {}), ...tried }]);
    } else if (res.ok && (written.trim() !== '' || made)) {
      // The answer failed, or the member left, after a part of it had come or after the tool was made: that much stays. It is marked as cut off unless the tool was made, since that mark asks for the message once more.
      this.messages.update((list) => [...list, { role: 'assistant', text: written, at: new Date().toISOString(), ...(made ? {} : { end: 'cut' as const }), ...tried }]);
    } else {
      // Nothing was answered: the message goes back into the box. A member who left reads no reason.
      return back(stop.signal.aborted ? null : res.ok ? this.failureWords(ended === null ? 'joy was cut off' : ended.error) : this.refusalWords(res));
    }
    this.answer.set(null);
    this.making.set(false);
    this.keepChat();
    this.writing.set(false);
  }

  /** A hand-over was taken and the pod's draft is written under `toolId`: the draft stands with the moment at which it will be deleted, 24 hours from now, its id is kept with the chat, and it is read for the try-out. */
  private written(about: MakerAbout, toolId: string): void {
    const now = Date.now();
    this.draft.set({
      toolId,
      title: this.draft()?.title ?? '',
      changes: about.kind === 'change' ? { toolId: about.toolId, title: about.title } : null,
      cloud: about.cloud,
      changedAt: new Date(now).toISOString(),
      endsAt: new Date(now + DRAFT_WAITS_MS).toISOString(),
    });
    this.limit.set(null);
    this.keepChat();
    void this.readTool();
  }

  /**
   * Reads the pod's draft for the try-out (/get-anotool with the draft's
   * id): after the opening found a draft, after each hand-over that was
   * taken, and at Retry. What comes is a new object, for which the page
   * builds the try-out anew. A draft that the masterpod no longer has,
   * because its 24 hours have passed, is gone: the tool maker is opened
   * again for the same thing, which empties the chat that named it.
   */
  async readTool(): Promise<void> {
    const draft = this.draft();
    if (draft === null) return;
    const read = ++this.reads;
    const login = this.login;
    const open = this.opens;
    this.toolFailed.set(false);
    const res = await this.anotools.get(draft.toolId);
    if (read !== this.reads || login !== this.login || open !== this.opens) return;
    if (res.ok && 'tool' in res.body && typeof res.body.toolId === 'string' && res.body.tool) {
      const { toolId, tool } = res.body;
      const layouts = Array.isArray(res.body.layouts) ? res.body.layouts.filter((name) => typeof name === 'string') : [];
      const typed = Array.isArray(res.body.typed) ? res.body.typed : [];
      this.tool.set({ toolId, tool, layouts, typed, maxPhoto: maxPhotoOf(res.body), cloud: res.body.cloud ?? null });
      if (typeof tool.title === 'string') this.draft.update((now) => (now === null || now.toolId !== draft.toolId ? now : { ...now, title: tool.title }));
      return;
    }
    const reason = (res.body as Partial<ApiError> | null)?.error;
    if (res.status === 404 && reason === 'tool not found') {
      await this.again();
      return;
    }
    this.tool.set(null);
    this.toolFailed.set(true);
  }

  /**
   * What keeping the draft does to what the kept tool saved, asked of
   * the masterpod right before the box of "Keep this change": the
   * masterpod's answer for the pod's draft. `gone` when the pod no
   * longer has this draft: the tool maker is then opened again for the
   * same thing. `failed` when the read got no usable answer.
   */
  async effects(): Promise<{ draft: AnoToolDraft; effects: AnoToolDraftEffects | null } | 'gone' | 'failed'> {
    const mine = this.draft();
    if (mine === null) return 'gone';
    if (this.writing()) return 'failed';
    const login = this.login;
    const open = this.opens;
    const res = await this.api.getAnoToolDraft(DRAFT_TIMEOUT_MS);
    if (login !== this.login || open !== this.opens) return 'failed';
    const draft = res.ok ? draftOf(res.body?.draft) : undefined;
    if (draft === undefined) return 'failed';
    if (draft === null || draft.toolId !== mine.toolId) {
      await this.again();
      return 'gone';
    }
    return { draft, effects: effectsOf(res.body?.effects) };
  }

  /**
   * Keeps the pod's draft (/keep-anotool): "Keep this anoTool", and
   * "Keep this change" after its box. After the masterpod's yes the
   * chat is emptied, here and in the browser's database, and the answer
   * names the kept tool: the draft's own id for a new tool, the changed
   * tool's id for a change. The page that opens next says so in its
   * line (takeKeptTool, takeKeptChange). `{ refused }` is the sentence of a refusal after
   * which the draft stays: a limit, a kept tool that is gone, or a
   * request that did not work. `gone` when the masterpod has no such
   * draft any more: the tool maker is then opened again for the same
   * thing.
   */
  async keepDraft(): Promise<{ kept: string; change: boolean } | { refused: string } | 'gone'> {
    const draft = this.draft();
    const words = this.lang.words();
    if (draft === null) return 'gone';
    if (this.writing()) return { refused: words.anotools.failed };
    const login = this.login;
    const open = this.opens;
    const res = await this.api.keepAnoTool(draft.toolId, DRAFT_TIMEOUT_MS);
    if (login !== this.login || open !== this.opens) return { refused: words.anotools.failed };
    if (res.ok && typeof res.body?.toolId === 'string') {
      const change = draft.changes !== null;
      this.kept = change ? { kind: 'change', toolId: res.body.toolId.toLowerCase() } : { kind: 'tool', cloud: draft.cloud };
      this.emptied();
      return { kept: res.body.toolId, change };
    }
    const reason = (res.body as Partial<ApiError> | null)?.error;
    if (res.status === 404 && reason === 'tool not found') {
      await this.again();
      return 'gone';
    }
    if (res.status === 409 && reason === 'tool is gone') return { refused: words.toolMaker.toolGone(typeName(draft.cloud)) };
    return { refused: limitWords(res, words) ?? words.anotools.failed };
  }

  /**
   * "Throw away": deletes the pod's draft as a tool is deleted
   * (/delete-anotool with the draft's id), with what the member saved
   * while trying it, and empties the chat, here and in the browser's
   * database. A draft that the masterpod no longer has is thrown away
   * all the same. False when the delete did not work: the draft stays.
   */
  async throwAway(): Promise<boolean> {
    const draft = this.draft();
    if (draft === null) return true;
    if (this.writing()) return false;
    const login = this.login;
    const open = this.opens;
    const done = await this.deleted(draft.toolId);
    if (login !== this.login || open !== this.opens) return false;
    if (done) this.emptied();
    return done;
  }

  /** Throws away a draft of another thing that waited when the tool maker was opened, on the member's yes in the page's box. The chat about it, when this browser keeps one, is emptied by the opening that follows. False when the delete did not work: the tool maker then says that it could not be opened, with Retry, which asks again. */
  async throwWaiting(waiting: AnoToolDraft): Promise<boolean> {
    const open = this.opens;
    const done = await this.deleted(waiting.toolId);
    if (!done && open === this.opens && this.state() === null) this.state.set('failed');
    return done;
  }

  /** The type of the tool that was kept, once, for the anoTools screen that opens after a new tool was kept: its line says so. Null when none was. Any page that asks takes what was noted, so a line never shows later on another page. */
  takeKeptTool(): 'anotool' | 'anocloudtool' | null {
    const kept = this.kept;
    this.kept = null;
    return kept?.kind !== 'tool' ? null : kept.cloud ? 'anocloudtool' : 'anotool';
  }

  /** True once, for the page of the tool whose change was kept right before it opened: its line says so. */
  takeKeptChange(toolId: string): boolean {
    const kept = this.kept;
    this.kept = null;
    return kept?.kind === 'change' && kept.toolId === toolId.toLowerCase();
  }

  /** The sentence of a limit on tools, as the tool maker says it in the chat's place: the pod holds its tools in all, or has kept its tools of 24 hours, with in about how long the next one can be made. */
  limitSentence(limit: Exclude<AnoToolKeep, { can: true }>): string {
    const words = this.lang.words();
    return limit.reason === 'too many tools' ? words.toolMaker.full(limit.perPod) : todayWords(limit.perDay, limit.nextAt, words);
  }

  /** Deletes a draft by its id. True when the masterpod deleted it, and when it had no such tool any more. */
  private async deleted(toolId: string): Promise<boolean> {
    const res = await this.anotools.delete(toolId);
    const reason = (res.body as Partial<ApiError> | null)?.error;
    return res.ok || (res.status === 404 && reason === 'tool not found');
  }

  /** The draft is kept or thrown away: nothing of it and of its chat stays here, and the chat goes out of the browser's database. What the tool maker is open for stays. */
  private emptied(): void {
    this.messages.set([]);
    this.error.set(null);
    this.draft.set(null);
    this.forgetTool();
    this.keepChat();
  }

  /** Opens the tool maker again for the thing that it is open for, after the masterpod said that it no longer has the draft: the chat that named that draft is emptied by the opening. */
  private async again(): Promise<void> {
    const about = this.about();
    if (about !== null) await this.open(about.kind === 'change' ? about.toolId : null, about.cloud);
  }

  /** Nothing of a draft's tool stays for the try-out, and a read of it that is under way is dropped. */
  private forgetTool(): void {
    this.reads += 1;
    this.tool.set(null);
    this.toolFailed.set(false);
  }

  /** The member's memory file for a message: what Joy's service holds when a Joy page has read it in this login, which is also the file after Joy or the member changed it; else what this service read before; else it is read now, as a Joy page reads it, and held for the login. A read that fails is answered as its reason, and one that has not answered after DRAFT_TIMEOUT_MS as a request that got no answer. `left` when the message was ended meanwhile (`leave`): the wait ends at once, and what the read brings later is still held for the login. */
  private async memoryOf(leave: AbortSignal): Promise<{ text: string } | { failure: string } | 'left'> {
    const held = this.joy.memory() ?? this.memory;
    if (held !== null) return { text: held };
    if (leave.aborted) return 'left';
    const login = this.login;
    const reading = this.joy.readMemory().then((read) => {
      if (login === this.login && 'text' in read) this.memory = read.text;
      return read;
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let left = (): void => undefined;
    const other = new Promise<{ failure: string } | 'left'>((done) => {
      timer = setTimeout(() => done({ failure: `/get-joy-memory: ${this.lang.words().api.noAnswer(Math.round(DRAFT_TIMEOUT_MS / 1000))}` }), DRAFT_TIMEOUT_MS);
      left = () => done('left');
      leave.addEventListener('abort', left, { once: true });
    });
    const read = await Promise.race([reading, other]);
    clearTimeout(timer);
    leave.removeEventListener('abort', left);
    return read;
  }

  /** The sentence for a refusal of /ask-tool-maker: the tool maker's own, among them the one for the day's number of messages, Joy's own for the two that /ask-joy answers too, and anything else as the wallet shows every refusal. */
  private refusalWords(res: ApiResponse<unknown>): string {
    const words = this.lang.words();
    const reason = (res.body as Partial<ApiError> | null)?.error;
    if (reason === 'tool maker is off') return words.toolMaker.off;
    if (res.status === 404 && reason === 'tool not found') return words.anotools.notYours;
    if (res.status === 429 && reason === 'too many messages today') {
      const { nextAt, perDay } = res.body as { nextAt?: unknown; perDay?: unknown };
      const end = this.dayEnd(nextAt);
      if (typeof perDay === 'number') return words.toolMaker.messagesToday(perDay, end.time, end.tomorrow);
    }
    if (reason === 'conversation too long') return words.joy.messageTooLong;
    if (reason === 'memory too long') return words.joy.memoryTooLong;
    if (reason === 'invalid toolId' || reason === 'anotools unavailable') return words.anotools.failed;
    return limitWords(res, words) ?? `/ask-tool-maker: ${reasonOf(res)}`;
  }

  /** The sentence for an answer that failed, as Joy's page says it: the three reasons of the answer's last line; an answer that ended with no last line is one that was cut off. */
  private failureWords(reason: string): string {
    const words = this.lang.words().joy;
    if (reason === 'joy busy') return words.busy;
    if (reason === 'joy unavailable') return words.unavailable;
    return words.cutOff;
  }

  /** When the masterpod's day ends, as a time of the member's own clock, and whether that time lies on the day after today by that clock: the tool maker's messages are counted for a day of UTC, apart from Joy's own chat, and the refusal names the moment at which that day ends. When it names none, the day ends at the next midnight of UTC. */
  private dayEnd(nextAt: unknown): { time: string; tomorrow: boolean } {
    const now = new Date();
    const named = typeof nextAt === 'string' ? new Date(nextAt) : new Date(Number.NaN);
    const end = Number.isNaN(named.getTime()) ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)) : named;
    return { time: end.toLocaleTimeString(this.lang.tag(), { hour: 'numeric', minute: '2-digit' }), tomorrow: end.toDateString() !== now.toDateString() };
  }

  /** The chat as it stands goes into the browser's database, encrypted, with what it is about and the draft's id; an empty chat takes the pod's entry out. Without the encryption key, and where the browser refuses its database, the chat is held here alone, until the tool maker is opened the next time. */
  private keepChat(): void {
    const anopodId = this.session.anopodId();
    const key = this.session.getEncryptionKey();
    const about = this.about();
    if (anopodId === null || key === null || about === null) return;
    const messages = this.messages();
    const blob: MakerChatBlob = { v: 1, about: about.kind === 'change' ? { kind: 'change', toolId: about.toolId } : about.cloud ? { kind: 'new', cloud: true } : { kind: 'new' }, draftId: this.draft()?.toolId ?? null, messages };
    this.keeping = this.keeping.then(async () => {
      try {
        if (messages.length === 0) await dropToolMakerChat(anopodId);
        else await writeToolMakerChat(anopodId, await this.crypto.wrapJson(blob, key));
      } catch {
        // Private mode, blocked storage or no room: the tab keeps its copy.
      }
    });
  }

  /** The chat of the tool maker that this browser keeps for the pod, opened and checked; null when there is none, when it does not open under this anoPod encryption key, when it is not in the form that keepChat writes, or when the browser refuses its database. */
  private async openKept(anopodId: string): Promise<MakerChatBlob | null> {
    const key = this.session.getEncryptionKey();
    if (key === null) return null;
    try {
      const blob = await readToolMakerChat(anopodId);
      if (blob === null) return null;
      const chat = await this.crypto.unwrapJson<MakerChatBlob>(blob, key);
      if (chat?.v !== 1 || !Array.isArray(chat.messages) || typeof chat.about !== 'object' || chat.about === null) return null;
      const about = chat.about.kind === 'change' && typeof chat.about.toolId === 'string' && TOOL_ID.test(chat.about.toolId) ? { kind: 'change' as const, toolId: chat.about.toolId } : chat.about.kind === 'new' ? { kind: 'new' as const, ...(chat.about.cloud === true ? { cloud: true as const } : {}) } : null;
      if (about === null) return null;
      const messages: MakerMessage[] = [];
      for (const message of chat.messages) {
        if ((message?.role !== 'user' && message?.role !== 'assistant') || typeof message.text !== 'string' || typeof message.at !== 'string') continue;
        const end = message.role === 'assistant' && (message.end === 'length' || message.end === 'refused' || message.end === 'cut' || message.end === 'unfinished') ? message.end : undefined;
        messages.push({ role: message.role, text: message.text, at: message.at, ...(end ? { end } : {}), ...(message.role === 'assistant' && message.made === true ? { made: true as const } : {}) });
      }
      return { v: 1, about, draftId: typeof chat.draftId === 'string' && TOOL_ID.test(chat.draftId) ? chat.draftId : null, messages };
    } catch {
      return null;
    }
  }

  private reset(): void {
    this.pod = null;
    this.login += 1;
    this.opens += 1;
    this.stop?.abort();
    this.stop = null;
    this.memory = null;
    this.boxFor = null;
    this.kept = null;
    this.state.set(null);
    this.about.set(null);
    this.messages.set([]);
    this.answer.set(null);
    this.writing.set(false);
    this.making.set(false);
    this.box.set('');
    this.error.set(null);
    this.limit.set(null);
    this.draft.set(null);
    this.forgetTool();
  }
}

/** What a draft, or an opening of the tool maker, is about, as one text: a kept tool's id for a change, and for a new tool its type. Two that give the same text are about the same thing. */
function wantedOf(changes: string | null, cloud: boolean): string {
  return changes ?? (cloud ? 'new anoCloudTool' : 'new');
}

/** A draft as /get-anotool-draft answers it, checked: null for a pod that has none, and undefined for an answer that is not in its form. */
function draftOf(value: unknown): AnoToolDraft | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'object' || value === undefined) return undefined;
  const { toolId, title, changes, cloud: shared, changedAt, endsAt } = value as Partial<Record<keyof AnoToolDraft, unknown>>;
  const cloud = shared === true;
  if (typeof toolId !== 'string' || !TOOL_ID.test(toolId) || typeof title !== 'string' || typeof changedAt !== 'string' || typeof endsAt !== 'string') return undefined;
  if (changes === null) return { toolId, title, changes: null, cloud, changedAt, endsAt };
  if (typeof changes !== 'object' || changes === undefined) return undefined;
  const kept = changes as { toolId?: unknown; title?: unknown };
  if (typeof kept.toolId !== 'string' || !TOOL_ID.test(kept.toolId) || typeof kept.title !== 'string') return undefined;
  return { toolId, title, changes: { toolId: kept.toolId, title: kept.title }, cloud, changedAt, endsAt };
}

/** Whether the pod can keep a new tool, as /get-anotool-draft answers it, checked; null for an answer that is not in its form. */
function keepOf(value: unknown): AnoToolKeep | null {
  if (typeof value !== 'object' || value === null) return null;
  const keep = value as { can?: unknown; reason?: unknown; perPod?: unknown; nextAt?: unknown; perDay?: unknown };
  if (keep.can === true) return { can: true };
  if (keep.can !== false) return null;
  if (keep.reason === 'too many tools' && typeof keep.perPod === 'number') return { can: false, reason: 'too many tools', perPod: keep.perPod };
  if (keep.reason === 'too many tools today' && typeof keep.nextAt === 'string' && typeof keep.perDay === 'number') return { can: false, reason: 'too many tools today', nextAt: keep.nextAt, perDay: keep.perDay };
  return null;
}

/** What keeping a change does to what the kept tool saved, as /get-anotool-draft answers it, checked: the labels that are texts, the number of entries, the changed length of keeping, the labels of what others would see from then on, and whether the lists open to everybody. Null for a draft of a new tool, and for an answer that is not in its form. */
function effectsOf(value: unknown): AnoToolDraftEffects | null {
  if (typeof value !== 'object' || value === null) return null;
  const { fields, entries, keeps, shown, opens } = value as { fields?: unknown; entries?: unknown; keeps?: unknown; shown?: unknown; opens?: unknown };
  const labels = (given: unknown) => (Array.isArray(given) ? given.filter((label): label is string => typeof label === 'string' && label.trim() !== '') : []);
  return {
    fields: labels(fields),
    entries: typeof entries === 'number' && Number.isFinite(entries) && entries > 0 ? Math.floor(entries) : 0,
    keeps: keeps === 'one_year' || keeps === 'no_end' ? keeps : null,
    shown: labels(shown),
    opens: (['entries', 'documents'] as const).filter((what) => Array.isArray(opens) && opens.includes(what)),
  };
}

/** The sentence of a refusal for one of the two limits on tools, which /ask-tool-maker and /keep-anotool answer alike: 409 too many tools with the pod's number, and 429 too many tools today with the number and the moment at which the next tool is free. Null for any other answer. */
function limitWords(res: ApiResponse<unknown>, words: Words): string | null {
  const body = res.body as { error?: unknown; perPod?: unknown; perDay?: unknown; nextAt?: unknown } | null;
  if (res.status === 409 && body?.error === 'too many tools' && typeof body.perPod === 'number') return words.toolMaker.full(body.perPod);
  if (res.status === 429 && body?.error === 'too many tools today' && typeof body.perDay === 'number') return todayWords(body.perDay, body.nextAt, words);
  return null;
}

/** The sentence of the tools of 24 hours with, when the masterpod named the moment at which the next one is free, in about how long that is: in whole hours, or in minutes when it is under an hour. */
function todayWords(perDay: number, nextAt: unknown, words: Words): string {
  const reached = words.toolMaker.keptToday(perDay);
  const left = typeof nextAt === 'string' ? Date.parse(nextAt) - Date.now() : Number.NaN;
  if (Number.isNaN(left)) return reached;
  const minutes = Math.max(1, Math.ceil(left / 60_000));
  return `${reached} ${minutes < 60 ? words.toolMaker.nextInMinutes(minutes) : words.toolMaker.nextInHours(Math.round(minutes / 60))}`;
}

/**
 * The conversation that one message of the tool maker carries: the
 * chat's newest messages, as many as fit the masterpod's limits, oldest
 * first, and the first of them the member's. A message with no text is
 * left out: an answer of Joy's that ended with no words. Of each message
 * the role and the text are sent and nothing else. The limit of bytes
 * counts the texts, as the masterpod counts them.
 */
function conversationOf(messages: MakerMessage[]): JoyMessage[] {
  const sent: JoyMessage[] = [];
  let bytes = 0;
  for (let i = messages.length - 1; i >= 0 && sent.length < JOY_MAX_MESSAGES; i -= 1) {
    const { role, text } = messages[i];
    if (text.trim() === '') continue;
    bytes += utf8Length(text);
    if (bytes > JOY_MAX_CONVERSATION_BYTES) break;
    sent.unshift({ role, text });
  }
  while (sent.length > 0 && sent[0].role !== 'user') sent.shift();
  return sent;
}
