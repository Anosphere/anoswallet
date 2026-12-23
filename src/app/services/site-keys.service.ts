import { Injectable, effect, inject, untracked } from '@angular/core';
import { ChatKeys, CryptoService, HybridKeys, HybridPublicKey } from './crypto.service';
import { LanguageService } from './language.service';
import { reasonOf } from './log.service';
import { MasterpodApiService, SiteKeyItem } from './masterpod-api.service';
import { Bytes } from './passkey.service';
import { SessionService } from './session.service';

/** A personal site's keys as this wallet holds them once it has opened its wrapped copy: the 96 secret bytes, the pair made from them, and the key of the site's texts. */
interface OpenedSite {
  secret: Bytes;
  keys: HybridKeys;
  textKey: Bytes;
}

/**
 * The keys of personal sites in this wallet (wallet spec 19; masterpod
 * spec 43). A personal site's posts are encrypted: their texts by the
 * owner's wallet, under a key of the site, and their pictures by the
 * masterpod, to the site's public key, right after the picture check.
 * What opens both is the site's secret, 96 bytes. The owner's wallet made
 * it with the site. Every other wallet gets it from the owner, wrapped to
 * its own chat key, when the owner approves its request to follow; the
 * masterpod stores the wrapped copies and cannot open one.
 *
 * This service is the one place that holds opened secrets: in the page's
 * memory alone, by the site's id, for the pod that is logged in. Nothing
 * of it is written anywhere. When the session ends, by Lock, by a logout
 * or because another pod unlocks in this tab, every secret is zeroed and
 * forgotten here, with or without a new load of the page, and what a page
 * keeps of opened posts is dropped with them (whenDropped). A wrapped
 * copy comes with /get-site (`siteKey`) and with a list of the anoBox
 * (`siteKeys`); it is opened once, with the tab's chat keys, and the
 * site's keys are then held until the session ends.
 *
 * A video in a post of a personal site is encrypted to a key pair of its
 * own, which every wallet that holds the site's secret works out from
 * that secret and the video's id (videoPair): the owner's wallet for the
 * public halves that go with the video's upload, and the owner's and a
 * follower's for the video's key when the video is shown and played
 * (site-videos.service).
 *
 * With the keys it opens a post's text (openPosts, which a page calls
 * right after a list of posts came), opens the text of a comment under
 * a post (openText), opens a picture's bytes (openPicture, for
 * locked-picture.component), and seals a new text (seal): a post's for
 * the site's owner, and a comment's for the owner or a follower. For a
 * site's owner it also makes the keys of a new site and wraps the
 * secret for a pod whose request the owner approves.
 */
@Injectable({ providedIn: 'root' })
export class SiteKeysService {
  private readonly crypto = inject(CryptoService);
  private readonly api = inject(MasterpodApiService);
  private readonly session = inject(SessionService);
  private readonly lang = inject(LanguageService);

  /** The pod whose opened keys these are. Another pod in the same tab starts with none. */
  private pod: string | null = null;
  /** The opened keys, by the site's id. */
  private readonly opened = new Map<string, OpenedSite>();
  /** The wrapped copies that did not open with this tab's chat keys, by the site's id: the same bytes are not tried again at every read. */
  private readonly unopened = new Map<string, string>();
  /** What pages keep of opened posts outside this service, each as a function that drops it (whenDropped). */
  private readonly droppers = new Set<() => void>();

  constructor() {
    // The session ended, or another pod unlocked in this tab: everything here is dropped. The effect goes by the pod's id and not by whether a session is open, so a change from one pod straight to another is seen too.
    effect(() => {
      const pod = this.session.anopodId();
      untracked(() => {
        if (pod !== this.pod) this.drop(pod);
      });
    });
  }

  /** Zeroes and forgets every opened key, runs the registered droppers, and takes `pod` as the pod of whatever is opened next. */
  private drop(pod: string | null): void {
    for (const site of this.opened.values()) {
      site.secret.fill(0);
      site.keys.x25519Secret.fill(0);
      site.keys.kemSeed.fill(0);
      site.keys.kemSecret.fill(0);
      site.textKey.fill(0);
    }
    this.opened.clear();
    this.unopened.clear();
    this.pod = pod;
    for (const dropIt of this.droppers) dropIt();
  }

  /** Registers a function that drops what a page keeps of opened posts outside this service: Home's kept lines. It runs whenever the keys are dropped. The same function registered twice runs once. */
  whenDropped(dropIt: () => void): void {
    this.droppers.add(dropIt);
  }

  /** The opened keys of the pod that is logged in. A call that comes before the effect above has run for a new pod drops the keys of the pod before here. */
  private held(): Map<string, OpenedSite> {
    const me = this.session.anopodId();
    if (me !== this.pod) this.drop(me);
    return this.opened;
  }

  /** True when this wallet holds the keys of the site. */
  has(siteId: string): boolean {
    return this.held().has(siteId);
  }

  /**
   * Takes a wrapped copy of a site's secret, as hex: opens it with the
   * tab's chat keys and keeps the site's keys, unless they are held
   * already. True when the keys are held afterwards. False for no copy,
   * for a tab with no chat keys, and for bytes that were not wrapped for
   * this pod.
   */
  async take(siteId: string, siteKey: string | null): Promise<boolean> {
    const held = this.held();
    if (held.has(siteId)) return true;
    const me = this.pod;
    const chat = this.session.getChatKeys();
    if (!siteKey || !chat || this.unopened.get(siteId) === siteKey) return false;
    try {
      const secret = await this.crypto.unwrapSiteSecret(this.crypto.fromHex(siteKey), chat);
      const site: OpenedSite = { secret, keys: this.crypto.hybridKeysFromSecret(secret), textKey: await this.crypto.siteTextKey(secret) };
      if (this.session.anopodId() !== me) return false;
      this.held().set(siteId, site);
      return true;
    } catch {
      if (this.session.anopodId() === me) this.unopened.set(siteId, siteKey);
      return false;
    }
  }

  /**
   * The posts of a list with their texts opened: for each post that came
   * with `sealed`, a copy of it with the text in `body`, or with
   * `unreadable` set when this wallet could not open it. `siteOf` names a
   * post's site, and `siteKeys` are the wrapped copies that came with the
   * list. A page calls it right after a list of posts came and works with
   * what it hands back, so that the page's own checks of an answer hold
   * for the opened posts too. A post with no `sealed`, a business site's,
   * is handed back as it is.
   *
   * The posts that came are left as they came, and that is on purpose:
   * the wallet's Log page keeps every answer of the masterpod as it
   * arrived and shows it, and an opened text does not belong there.
   */
  async openPosts<T extends { body: string; sealed?: string; unreadable?: boolean }>(posts: T[], siteOf: (post: T) => string, siteKeys: SiteKeyItem[] = []): Promise<T[]> {
    for (const one of siteKeys) await this.take(one.anopodId, one.siteKey);
    const opened: T[] = [];
    for (const post of posts) {
      if (post.sealed === undefined) {
        opened.push(post);
        continue;
      }
      const text = await this.openText(siteOf(post), post.sealed);
      opened.push(text === null ? { ...post, unreadable: true } : { ...post, body: text });
    }
    return opened;
  }

  /** One text of a site's post, from its ciphertext in base64; null when this wallet does not hold the site's keys or the ciphertext does not open. */
  async openText(siteId: string, sealed: string): Promise<string | null> {
    const site = this.held().get(siteId);
    if (!site) return null;
    try {
      return await this.crypto.decryptText(site.textKey, sealed);
    } catch {
      return null;
    }
  }

  /** A text as ciphertext in base64, under the site's text key: what the owner's wallet sends for a new post and for a changed one, and what the owner's or a follower's wallet sends for a comment under a post. Throws when this wallet does not hold the site's keys. */
  async seal(siteId: string, text: string): Promise<string> {
    const site = this.held().get(siteId);
    if (!site) throw new Error(this.lang.words().site.noSiteKeyOwn);
    return this.crypto.encryptText(site.textKey, text);
  }

  /** The key of one live stream of a site (crypto.service's liveStreamKey), 32 bytes: the streamer's wallet encrypts picture and sound with it, and a viewer's wallet opens them with it. Null when this wallet does not hold the site's keys. */
  async liveKey(siteId: string, liveStreamId: string): Promise<Bytes | null> {
    const site = this.held().get(siteId);
    return site ? this.crypto.liveStreamKey(site.secret, liveStreamId) : null;
  }

  /** The key pair that one video of a site is encrypted to (crypto.service's siteVideoPair), worked out from the site's secret and the video's id. Null when this wallet does not hold the site's keys. The caller lets it go when it has used it. */
  async videoPair(siteId: string, videoId: string): Promise<ChatKeys | null> {
    const site = this.held().get(siteId);
    return site ? this.crypto.siteVideoPair(site.secret, videoId) : null;
  }

  /** One picture of a site's post, from the bytes that the picture's address hands out; null when this wallet does not hold the site's keys or the bytes are not that post's picture of that number. */
  async openPicture(siteId: string, postId: string, number: number, locked: Uint8Array): Promise<Bytes | null> {
    const site = this.held().get(siteId);
    if (!site) return null;
    try {
      return await this.crypto.openSitePicture(site.keys, postId, number, locked);
    } catch {
      return null;
    }
  }

  /**
   * The keys of a new site, for /create-personal-site: the public halves
   * of a fresh pair, and the pair's secret wrapped to this pod's own chat
   * key. The wrapped copy is opened once here before it is handed out:
   * the masterpod writes the owner's copy once, with the site, and a site
   * cannot be made a second time, so a copy that does not open would
   * leave a site that nobody can ever post on. Nothing is kept yet:
   * `keep` puts the keys into this wallet's memory, and the caller runs
   * it after the masterpod has taken the site. Throws in a tab with no
   * chat keys.
   */
  async newSite(): Promise<{ publicKey: HybridPublicKey; siteKey: string; keep: () => Promise<void> }> {
    const me = this.session.anopodId();
    const chat = this.session.getChatKeys();
    if (me === null || !chat) throw new Error(this.lang.words().common.noChatKeys);
    const keys = this.crypto.generateHybridKeys();
    const secret = this.crypto.siteSecretOf(keys);
    const wrapped = await this.crypto.wrapSiteSecret(secret, this.crypto.toHex(chat.p256Public), this.crypto.toHex(chat.kemPublic));
    const back = await this.crypto.unwrapSiteSecret(wrapped, chat);
    const same = back.length === secret.length && back.every((byte, i) => byte === secret[i]);
    back.fill(0);
    if (!same) throw new Error('the wrapped copy of the site key did not open again');
    const keep = async (): Promise<void> => {
      const textKey = await this.crypto.siteTextKey(secret);
      if (this.session.anopodId() === me) this.held().set(me, { secret, keys, textKey });
    };
    return { publicKey: this.crypto.hybridPublicKeyOf(keys), siteKey: this.crypto.toHex(wrapped), keep };
  }

  /** A site's secret wrapped to another pod's chat keys, which /get-chat-public-keys supplies, as hex: what goes with the owner's approval of that pod's request. Throws when this wallet does not hold the site's keys, with the masterpod's own reason when the chat keys could not be read, and when the pod has none. The keys are looked at again after the masterpod's answer: when the session ended meanwhile they are zeroed, and zeros are not wrapped and sent. */
  async wrapFor(siteId: string, anopodId: string): Promise<string> {
    const site = this.held().get(siteId);
    if (!site) throw new Error(this.lang.words().site.noSiteKeyOwn);
    const keys = await this.api.getChatPublicKeys([anopodId]);
    if (this.held().get(siteId) !== site) throw new Error(this.lang.words().site.noSiteKeyOwn);
    if (!keys.ok) throw new Error(reasonOf(keys));
    const target = keys.body.keys.find((k) => k.anopodId === anopodId);
    if (!target) throw new Error(this.lang.words().common.podHasNoChatKeys);
    return this.crypto.toHex(await this.crypto.wrapSiteSecret(site.secret, target.chatPublicKey, target.chatPublicKeyPq));
  }
}
