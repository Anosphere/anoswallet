import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ChatKeys, CryptoService } from './crypto.service';
import { LanguageService } from './language.service';
import { ApiResponse, reasonOf } from './log.service';
import { AnoCloudToolAgreed, AnoCloudToolKeys, AnoCloudToolNews, AnoCloudToolPeople, MasterpodApiService } from './masterpod-api.service';
import { Bytes } from './passkey.service';
import { SessionService } from './session.service';

/** How long the wallet waits for the masterpod's answer to one of the requests about the people in an anoCloudTool. Past it the call is answered like a request that got no answer. */
const PEOPLE_TIMEOUT_MS = 30_000;

/** The keys of one anoCloudTool as this wallet holds them once it has opened its copy of the tool's secret: that copy, as hex; the 96 secret bytes, the key pair that they are, to whose public halves the masterpod encrypts the tool's photos, and the key of the tool's entries. */
interface CloudToolKeys {
  copy: string;
  secret: Bytes;
  pair: ChatKeys;
  key: Bytes;
}

/**
 * anoCloudTools in this wallet, as far as they differ from an ordinary
 * anoTool (anotools.service): an anoCloudTool is an anoTool that its owner
 * uses together with the members whom they invite, and everybody in it
 * works with the same entries, documents and photos. So its keys cannot
 * come from one anoPod. They come from the tool's secret, 96 random bytes
 * that the owner's wallet makes before Joy makes the tool
 * (CryptoService.newCloudToolSecret).
 *
 * Who has the secret. Each person in the tool has a copy of their own,
 * encrypted to their chat keys: the owner's wallet makes the owner's copy
 * with the tool, and everybody else's at the invitation (invite). The
 * masterpod keeps the copies and can open none. It hands a person their
 * copy each time the tool opens (/get-anotool), and no copy to somebody
 * who is no longer in the tool.
 *
 * This service is the one place that holds opened secrets: in the page's
 * memory alone, by the tool's id, for the pod that is logged in. Nothing
 * of one is written anywhere. When the session ends, by Lock, by a logout
 * or because another pod unlocks in this tab, every secret is zeroed and
 * forgotten here, as site-keys.service does with the secrets of sites.
 *
 * What is new. While an anoCloudTool is on the screen, the request that
 * the wallet sends every few seconds (app.ts, /check-anopod-status) names
 * it, and the answer says whether somebody has changed something in it,
 * whether its owner has changed the tool itself, how many people are in
 * it, and whether this pod still is. The page of the tool, and the page of
 * the people in it, say which tool that is (onScreen) and read what came
 * (news).
 */
@Injectable({ providedIn: 'root' })
export class AnoCloudToolsService {
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly lang = inject(LanguageService);
  private readonly session = inject(SessionService);

  /** The pod whose opened secrets these are. Another pod in the same tab starts with none. */
  private pod: string | null = null;
  /** The opened secrets with their keys, by the tool's id. */
  private readonly opened = new Map<string, CloudToolKeys>();
  /** This pod's copies of the secrets that were forgotten here (forget), as hex: none of them is opened again by a request that was under way at that moment. Whoever is invited once more gets another copy. */
  private readonly forgotten = new Set<string>();

  /** The id of the anoCloudTool whose page, or whose people, are on the screen; null while there is none. */
  readonly onScreen = signal<string | null>(null);
  /** The newest answer on the tool that was on the screen when it was asked for: that tool's id and what is new in it, or null in `news` when this pod is not in it, or no longer. */
  readonly news = signal<{ toolId: string; news: AnoCloudToolNews | null } | null>(null);
  /** The number of this pod's newest notification of an anoCloudTool: an invitation, an answer to one, or that the pod is no longer in a tool. The anoTools screen and the page of the people in a tool read their lists again when another one comes. */
  readonly told = computed(() => this.session.notifications()?.find((one) => one.kind.startsWith('anocloudtool'))?.notificationNumber ?? null);

  constructor() {
    // The session ended, or another pod unlocked in this tab: everything here is dropped.
    effect(() => {
      const pod = this.session.anopodId();
      untracked(() => {
        if (pod !== this.pod) this.drop(pod);
      });
    });
  }

  /** Zeroes and forgets every opened secret, and takes `pod` as the pod of whatever is opened next. */
  private drop(pod: string | null): void {
    for (const toolId of [...this.opened.keys()]) this.forget(toolId);
    this.forgotten.clear();
    this.pod = pod;
    this.onScreen.set(null);
    this.news.set(null);
  }

  /** Zeroes and forgets the opened secret of one tool: this pod has left it, was taken out of it while the tool stood on the screen, or deleted it. Whoever is taken out of a tool that is not on the screen holds the opened secret until the session ends; the masterpod hands them nothing any more that it opens. */
  forget(toolId: string): void {
    const held = this.opened.get(toolId);
    if (held === undefined) return;
    this.forgotten.add(held.copy);
    held.secret.fill(0);
    held.pair.p256Secret.fill(0);
    held.pair.kemSeed.fill(0);
    held.pair.kemSecret.fill(0);
    held.key.fill(0);
    this.opened.delete(toolId);
  }

  /** The opened secrets of the pod that is logged in. A call that comes before the effect above has run for a new pod drops the secrets of the pod before here. */
  private held(): Map<string, CloudToolKeys> {
    const me = this.session.anopodId();
    if (me !== this.pod) this.drop(me);
    return this.opened;
  }

  /**
   * The keys of one anoCloudTool, from this pod's copy of its secret, as
   * hex: opened with the tab's chat keys at the first call and held from
   * then on. Null for a tab with no chat keys, for bytes that were not
   * encrypted for this pod, for a copy that was forgotten here, and when
   * the session ended meanwhile.
   */
  async keysOf(toolId: string, copy: string): Promise<{ pair: ChatKeys; key: Bytes } | null> {
    const held = this.held().get(toolId);
    if (held !== undefined) return held;
    const me = this.pod;
    const chat = this.session.getChatKeys();
    if (me === null || chat === null || this.forgotten.has(copy)) return null;
    try {
      const secret = await this.crypto.unwrapSiteSecret(this.crypto.fromHex(copy), chat);
      const keys: CloudToolKeys = { copy, secret, pair: this.crypto.chatKeysFromSecret(secret), key: await this.crypto.cloudToolKey(secret) };
      if (this.session.anopodId() !== me || this.forgotten.has(copy)) return null;
      this.held().set(toolId, keys);
      return keys;
    } catch {
      return null;
    }
  }

  /**
   * The keys of a new anoCloudTool, for a message to Joy about it: the
   * public halves of a fresh secret's pair, the SHA-256 of the key of the
   * entries, and the secret encrypted to this pod's own chat keys. That
   * copy is opened once here before it is handed out: the masterpod writes
   * it once, with the tool, and a copy that does not open would leave a
   * tool whose entries nobody could ever read. Nothing is kept here. A
   * wallet makes new keys with every message until the tool is there, so
   * it has nothing to remember between two messages, and the masterpod
   * takes those of the message with which it writes the tool. The adding
   * of a cloud-enabled tool of the anoStore as an anoCloudTool takes the
   * same keys, once, with its one request (anostore.service). Throws in a
   * tab with no chat keys.
   */
  async newKeys(): Promise<AnoCloudToolKeys> {
    const chat = this.session.getChatKeys();
    if (chat === null) throw new Error(this.lang.words().common.noChatKeys);
    const { secret, pair } = this.crypto.newCloudToolSecret();
    const copy = await this.crypto.wrapSiteSecret(secret, this.crypto.toHex(chat.p256Public), this.crypto.toHex(chat.kemPublic));
    const back = await this.crypto.unwrapSiteSecret(copy, chat);
    const same = back.length === secret.length && back.every((byte, i) => byte === secret[i]);
    back.fill(0);
    if (!same) throw new Error("the copy of the tool's secret did not open again");
    const key = await this.crypto.cloudToolKey(secret);
    const keys = {
      photoKey: this.crypto.toHex(pair.p256Public),
      photoKeyPq: this.crypto.toHex(pair.kemPublic),
      keySha256: await this.crypto.sha256OfBytes(key.slice().buffer),
      secret: this.crypto.toHex(copy),
    };
    for (const bytes of [secret, pair.p256Secret, pair.kemSeed, pair.kemSecret, key]) bytes.fill(0);
    return keys;
  }

  // --- what is new in the tool on the screen ---------------------------------------

  /** The answer of /check-anopod-status came, for a request that named the tool `toolId`. An answer on a tool that is no longer on the screen is dropped, and so is one with no word on the tool. */
  heard(toolId: string | null, news: AnoCloudToolNews | null | undefined): void {
    if (toolId === null || news === undefined || toolId !== this.onScreen()) return;
    this.news.set({ toolId, news });
  }

  // --- the people in a tool -----------------------------------------------------------

  /** Who is in a tool, and for its owner the open invitations. */
  people(toolId: string): Promise<ApiResponse<AnoCloudToolPeople>> {
    return this.api.listAnoCloudToolPeople(toolId, PEOPLE_TIMEOUT_MS);
  }

  /**
   * Invites somebody to a tool of this pod's own: the masterpod is asked
   * for the chat public keys of that person's anoPod, the tool's secret is
   * encrypted to them here, and that copy goes with the invitation. When
   * this tab has not opened the tool's secret yet, because the page of the
   * people was reached without the tool's own page, this pod's copy is
   * read first. `cannot` is the answer for a person whose anoPod has no
   * chat keys, which is one with no finished setup. Throws with a sentence
   * when a read before the invitation failed.
   */
  async invite(toolId: string, anopodId: string): Promise<ApiResponse<Record<string, never>> | 'cannot'> {
    const words = this.lang.words();
    if (!this.held().has(toolId)) {
      // The copy comes with a tool that Joy made and with one that was added from the anoStore alike.
      const read = await this.api.getAnoTool(toolId);
      if (!read.ok || !('tool' in read.body || 'store' in read.body) || read.body.cloud === null) throw new Error(read.ok ? words.anotools.failed : reasonOf(read));
      if ((await this.keysOf(toolId, read.body.cloud.secret)) === null) throw new Error(words.common.noChatKeysUnlock);
    }
    const keys = await this.api.getChatPublicKeys([anopodId]);
    if (!keys.ok) throw new Error(reasonOf(keys));
    const theirs = keys.body.keys.find((one) => one.anopodId === anopodId);
    if (theirs === undefined) return 'cannot';
    // Looked at again after the masterpod's answer: when the session ended meanwhile the secret is zeroed, and zeros are not encrypted and sent.
    const held = this.held().get(toolId);
    if (held === undefined) throw new Error(words.common.noChatKeysUnlock);
    const copy = await this.crypto.wrapSiteSecret(held.secret, theirs.chatPublicKey, theirs.chatPublicKeyPq);
    return this.api.inviteToAnoCloudTool(toolId, anopodId, this.crypto.toHex(copy), PEOPLE_TIMEOUT_MS);
  }

  /** Takes back an invitation to a tool of this pod's own. */
  withdraw(toolId: string, anopodId: string): Promise<ApiResponse<Record<string, never>>> {
    return this.api.withdrawAnoCloudToolInvite(toolId, anopodId, PEOPLE_TIMEOUT_MS);
  }

  /** Answers an invitation to this pod, with yes or no, and with a yes what the person agreed to. */
  answer(toolId: string, accept: boolean, agreed: AnoCloudToolAgreed): Promise<ApiResponse<{ toolId: string }>> {
    return this.api.answerAnoCloudToolInvite(toolId, accept, agreed, PEOPLE_TIMEOUT_MS);
  }

  /** Takes this pod out of somebody else's tool, and forgets the tool's secret. */
  async leave(toolId: string): Promise<ApiResponse<{ toolId: string }>> {
    const res = await this.api.leaveAnoCloudTool(toolId, PEOPLE_TIMEOUT_MS);
    if (res.ok) this.forget(toolId);
    return res;
  }

  /** Takes somebody out of a tool of this pod's own. */
  remove(toolId: string, anopodId: string): Promise<ApiResponse<Record<string, never>>> {
    return this.api.removeFromAnoCloudTool(toolId, anopodId, PEOPLE_TIMEOUT_MS);
  }
}
