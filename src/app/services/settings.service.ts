import { Injectable, computed, inject, signal } from '@angular/core';
import { CryptoService } from './crypto.service';
import { LanguageService } from './language.service';
import { reasonOf } from './log.service';
import { MasterpodApiService } from './masterpod-api.service';
import { SessionService } from './session.service';

/** What settingsBlob holds: version 1; `protect` the Protect your passkey answer, absent until setup or the protect page recorded one; `passkeyNames` the names of the added passkeys, absent until the Passkeys page saved one; the two fields of the spending account reminder (spending-reminder.service); and `anoCircles`, that the four anoCircles of the start were made (anoshare.service). */
export interface WalletSettings {
  v: 1;
  protect?: 'on' | 'skipped';
  /** The names of the added passkeys, by passkey id (masterpod spec 19); the main passkey has none. */
  passkeyNames?: Record<string, string>;
  /** The switch of the spending account reminder: 'off' once the person unticked it on the Reminders page. No field means on. */
  spendingReminder?: 'off';
  /** When a wallet of this pod last read the balances for the spending account reminder: an ISO time by that device's clock. Absent until the first such read. The next one is made SPENDING_REMINDER_EVERY_MS later at the earliest, on whichever phone or computer. */
  spendingReminderAt?: string;
  /** 'made' once a wallet of this pod has made the four anoCircles that every member has from the start, or has found that the pod has circles: a member who deletes them all does not get them again. No field means that no wallet has looked yet. */
  anoCircles?: 'made';
}

/**
 * The small things the wallet remembers for the pod: one encrypted JSON
 * object on the masterpod, which stores it whole and cannot open it. It
 * holds the Protect your passkey answer, the names of the added passkeys,
 * the two fields of the spending account reminder and that the four
 * anoCircles of the start were made; a later thing is one more field,
 * with no masterpod change. Home reads it each time it opens.
 *
 * The object is written whole, so a save has to start from what is
 * stored. A pod has one live login at a time (the masterpod replaces a
 * login's keys at the next one), so only this page can write, and once a
 * read was answered the copy in the page's memory is what is stored: a
 * save writes that copy with its own fields on top. Two rules keep that
 * true. A save never writes from a copy that is not known (`known`): it
 * reads first, and writes nothing when that read is not answered, since
 * it would put { v: 1 } and its own fields in the place of everything
 * that is stored. And the reads and the saves of this page go one after
 * the other, in the order they were asked: of two saves under way at the
 * same moment each would write the copy without the other's field, and
 * the one that arrives last would win.
 */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly session = inject(SessionService);
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly lang = inject(LanguageService);

  /** The settings as last read or saved, null until read. */
  readonly settings = signal<WalletSettings | null>(null);
  /** Why the last read was not answered, as "/get-wallet-settings: <reason>"; null before a read and after one that was answered. */
  readonly readError = signal<string | null>(null);
  /** True when `settings` is what the masterpod stores for the pod: a read was answered, or a save went through after one. After a read that was refused or got no answer `settings` is { v: 1 }, which is not what is stored. Whoever decides by a field that is absent, shows a switch or writes looks here first. */
  readonly known = computed(() => this.settings() !== null && this.readError() === null);

  /** The read or save of this page that was asked last: the next one starts when it has ended. */
  private turn: Promise<void> = Promise.resolve();

  /**
   * /get-wallet-settings, quiet by default: the blob opened under the
   * encryption key. A null blob, a refusal (in the console, since the call
   * is quiet) or a blob that does not open gives { v: 1 }; a refusal also
   * sets readError, so that `known` is false, and an answer clears it.
   * Without the encryption key the read is skipped and the signal stays
   * as it is. The read waits for its turn.
   */
  load(quiet = true): Promise<void> {
    return this.inTurn(() => this.read(quiet));
  }

  /**
   * The object { ...stored, ...update, v: 1 } wrapped under the encryption
   * key to /set-wallet-settings, when its turn has come; the signal is set
   * on success. `stored` is the copy in the page's memory when it is
   * known, and else what a read of that moment answers. When that read is
   * not answered, nothing is written and the save throws
   * "/get-wallet-settings: <reason>". A refusal of the write throws
   * "/set-wallet-settings: <reason>"; without the encryption key it throws.
   */
  save(update: Partial<WalletSettings>): Promise<void> {
    return this.inTurn(async () => {
      const key = this.session.getEncryptionKey();
      if (!key) throw new Error(this.lang.words().common.noKeyInRam);
      if (!this.known()) await this.read(true);
      const stored = this.settings();
      const unread = this.readError();
      if (stored === null || unread !== null) throw new Error(unread ?? this.lang.words().common.noKeyInRam);
      const merged: WalletSettings = { ...stored, ...update, v: 1 };
      const blob = this.crypto.toHex(await this.crypto.wrapJson(merged, key));
      const res = await this.api.setWalletSettings(blob);
      if (!res.ok) throw new Error(`/set-wallet-settings: ${reasonOf(res)}`);
      this.settings.set(merged);
    });
  }

  /** Runs a read or a save when every one that was asked before it has ended, whatever their outcome. */
  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = this.turn.then(work);
    this.turn = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /** The read itself, for load and for a save that has no known copy to start from. */
  private async read(quiet: boolean): Promise<void> {
    const key = this.session.getEncryptionKey();
    if (!key) return;
    const res = await this.api.getWalletSettings(quiet);
    let settings: WalletSettings = { v: 1 };
    if (!res.ok) {
      console.error(`/get-wallet-settings: ${reasonOf(res)}`);
    } else if (res.body.settingsBlob !== null) {
      try {
        settings = await this.crypto.unwrapJson<WalletSettings>(this.crypto.fromHex(res.body.settingsBlob), key);
      } catch {
        settings = { v: 1 };
      }
    }
    this.readError.set(res.ok ? null : `/get-wallet-settings: ${reasonOf(res)}`);
    this.settings.set(settings);
  }
}
