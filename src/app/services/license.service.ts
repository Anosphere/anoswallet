import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ACCOUNT_POLL_MS } from '../constants';
import { AnosApiService } from './anos-api.service';
import { BalancesService } from './balances.service';
import { CryptoService, PairOne } from './crypto.service';
import { reasonOf } from './log.service';
import { BusinessLicense, MasterpodApiService } from './masterpod-api.service';
import { SessionService } from './session.service';

/** The type of a payment to the fund that is no stake, as a validator lists it (anossoftware spec 35). */
const FUND_PAYMENT = 'paymentToFund';

/** How many of the paying account's newest transactions one look reads, to find a payment that is written. */
const HISTORY_LOOK = 20;

/** How long after a payment is sent the first look comes; the others follow every ACCOUNT_POLL_MS. */
const FIRST_LOOK_MS = 2_000;

/** How many looks in a row must find a payment neither waiting nor written, or written and not in the masterpod's count, before the wait ends: one minute. A payment that a validator took after the wallet stopped hearing from it shows well within that. */
const LOOKS_BEFORE_THE_END = 12;

/** How long a wait lasts at the most. The validators drop a payment that is not approved after five minutes, by a sweep that runs once a minute, and a minute of looks follows; so after nine minutes the wait has either seen the payment's end or cannot see it. */
const WAIT_LIMIT_MS = 9 * 60_000;

/** A license payment that is on its way: its id and the account it leaves, when the wait began on this device's clock, whether a validator is known to have taken it, and whether the account's history lists it. */
export interface WaitingPayment {
  transactionId: string;
  accountId: string;
  since: number;
  /** False while the wallet does not know that a validator took the payment: the send got no answer. True once a validator answered that it took it, or lists it as waiting or written. */
  taken: boolean;
  /** True once the paying account's history lists the payment while the masterpod's count does not hold it yet. */
  written: boolean;
}

/** How a wait ended: paid until a moment; written and no month added; not written; written and not counted yet; or the wait ran out without seeing either. */
export type LicenseOutcome = { kind: 'paid'; until: string } | { kind: 'paidNothing' | 'notWritten' | 'notCounted' | 'notSeen' };

/**
 * A business pod's license as the wallet holds it (wallet spec 15;
 * masterpod spec 40): the masterpod's last answer of
 * /check-business-license, and the wait for a license payment that is on
 * its way. The License page shows both. They live here, not in the page,
 * so that a wait goes on while the person is on another page of the
 * wallet: the payment's end is seen, the masterpod is asked, which writes
 * the pod's date, and the shell's own read of the status then takes Home's
 * line away.
 *
 * The wait. After a payment is sent, a look runs after two seconds and
 * then every five (ACCOUNT_POLL_MS), and only while a payment waits. A
 * look reads the paying account's waiting list and its newest
 * transactions from a validator. While the payment is in the waiting
 * list, nothing more is asked. Once it is not, the masterpod is asked: an
 * answer that holds the payment ends the wait with the new date. A
 * payment that the account's history lists and the masterpod's count does
 * not hold yet is waited for. A payment that is in neither, twelve looks
 * in a row, was not written. A wait that has seen no end after nine
 * minutes says so, after one last look. A send that got no answer is
 * waited for in the same way, since a validator may have taken it all the
 * same; the page offers no second payment meanwhile.
 *
 * Nothing here is kept beyond the session: another pod's login clears it.
 */
@Injectable({ providedIn: 'root' })
export class LicenseService {
  private readonly session = inject(SessionService);
  private readonly masterpod = inject(MasterpodApiService);
  private readonly anos = inject(AnosApiService);
  private readonly balances = inject(BalancesService);
  private readonly crypto = inject(CryptoService);

  /** The masterpod's newest answer of /check-business-license; null until the first one. */
  readonly license = signal<BusinessLicense | null>(null);
  /** Why the last read that the person asked for failed; null when it did not. */
  readonly readError = signal<string | null>(null);
  /** The payment that is waited for; null when none is. */
  readonly waiting = signal<WaitingPayment | null>(null);
  /** How the last wait ended; null until one has, and from the next payment or Refresh on. */
  readonly outcome = signal<LicenseOutcome | null>(null);

  private readonly reads = signal(0);
  /** True while a read of /check-business-license runs. */
  readonly reading = computed(() => this.reads() > 0);

  /** Each read's number, and the number of the read whose answer is held: an answer that comes back after a newer one is not taken. */
  private asked = 0;
  private held = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** True while one look runs, so two never overlap. */
  private looking = false;
  /** The looks in a row that did not find the payment where a look expects it. */
  private misses = 0;
  /** The payment whose wait ended last. The balances can still list it as waiting for a moment, and it is not taken up again. */
  private ended: string | null = null;

  constructor() {
    // Another pod, or no pod: nothing of the last one is kept.
    effect(() => {
      this.session.anopodId();
      untracked(() => this.clear());
    });
  }

  private clear(): void {
    this.stop();
    this.license.set(null);
    this.readError.set(null);
    this.waiting.set(null);
    this.outcome.set(null);
    this.held = this.asked;
    this.ended = null;
  }

  private stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.misses = 0;
  }

  /**
   * Asks the masterpod for the license. The answer is kept when it is
   * newer than the one held, and returned either way; null when the read
   * failed. A failure shows in readError unless the read is quiet, as the
   * wait's own reads are.
   */
  async read(quiet = false): Promise<BusinessLicense | null> {
    const pod = this.session.anopodId();
    this.asked += 1;
    const mine = this.asked;
    this.reads.update((n) => n + 1);
    try {
      const res = await this.masterpod.checkBusinessLicense(quiet);
      if (this.session.anopodId() !== pod) return null;
      if (!res.ok) {
        if (!quiet) this.readError.set(`/check-business-license: ${reasonOf(res)}`);
        return null;
      }
      if (mine > this.held) {
        this.held = mine;
        this.license.set(res.body);
        if (!quiet) this.readError.set(null);
      }
      return res.body;
    } finally {
      this.reads.update((n) => n - 1);
    }
  }

  /** The wait for a payment begins: `taken` false when the send got no answer. The line of the wait before it goes. */
  begin(transactionId: string, accountId: string, taken: boolean): void {
    this.stop();
    this.outcome.set(null);
    this.waiting.set({ transactionId, accountId, since: Date.now(), taken, written: false });
    this.timer = setInterval(() => void this.look(), ACCOUNT_POLL_MS);
    setTimeout(() => void this.look(), FIRST_LOOK_MS);
  }

  /**
   * Takes up the wait for a payment to the fund that one of the pod's
   * spending accounts has waiting, as the balances last read it, when no
   * wait runs: a payment sent from another device, or before this page was
   * loaded again. Returns true when a wait runs after it.
   */
  resume(): boolean {
    if (this.waiting()) return true;
    const entries = this.balances.byAccount();
    for (const account of this.session.accounts()) {
      if (account.accountType !== 'spending') continue;
      const row = entries[account.accountId]?.pendingTransfers.find((p) => p.type === FUND_PAYMENT && p.transactionId !== this.ended);
      if (row) {
        this.begin(row.transactionId, account.accountId, true);
        return true;
      }
    }
    return false;
  }

  /** Pair one of one of this pod's accounts, opened from its keyBlob for one read. */
  private async pairOne(accountId: string): Promise<PairOne> {
    const item = this.session.accounts().find((a) => a.accountId === accountId);
    const keyBlobKey = this.session.getKeyBlobKey();
    if (!item || !keyBlobKey) throw new Error('the keys are not in RAM');
    return this.crypto.pairOneFromKeyBlob(this.crypto.fromHex(item.keyBlob), keyBlobKey);
  }

  /** One look of the wait, and after it the wait's limit: a wait that is older than WAIT_LIMIT_MS and that this look did not end, ends with the line that its end was not seen. The look comes first, so that a device that slept through the limit still finds a payment that is written. */
  private async look(): Promise<void> {
    const waiting = this.waiting();
    if (!waiting || this.looking) return;
    this.looking = true;
    try {
      const late = Date.now() - waiting.since > WAIT_LIMIT_MS;
      try {
        await this.lookOnce(waiting);
      } catch {
        // The keys are not in RAM any more, or a read threw: the next look tries again.
      }
      const now = this.waiting();
      if (late && now !== null && now.transactionId === waiting.transactionId) this.end(now, { kind: 'notSeen' });
    } finally {
      this.looking = false;
    }
  }

  /** What one look reads (the class's own words say when the wait ends). A read that fails leaves the wait as it is. */
  private async lookOnce(waiting: WaitingPayment): Promise<void> {
    const pairOne = await this.pairOne(waiting.accountId);
    const list = await this.anos.listTransactions(pairOne, waiting.accountId, { limit: HISTORY_LOOK }, true);
    if (!list.ok || this.waiting() !== waiting) return;
    if (list.body.pending.some((p) => p.transactionId === waiting.transactionId)) {
      this.misses = 0;
      if (!waiting.taken) this.waiting.set({ ...waiting, taken: true });
      return;
    }
    const written = waiting.written || list.body.transactions.some((t) => t.transactionId === waiting.transactionId);
    const answer = await this.read(true);
    if (this.waiting() !== waiting) return;
    const checked = answer !== null && answer.checked;
    const found = checked ? answer.payments.find((p) => p.transactionId === waiting.transactionId) : undefined;
    if (found) {
      this.end(waiting, found.until ? { kind: 'paid', until: found.until } : { kind: 'paidNothing' });
      return;
    }
    if (written && !waiting.written) {
      this.misses = 0;
      this.waiting.set({ ...waiting, taken: true, written: true });
      return;
    }
    // Not written, and the masterpod could not look: this look says nothing.
    if (!written && !checked) return;
    this.misses += 1;
    if (this.misses >= LOOKS_BEFORE_THE_END) this.end(waiting, { kind: written ? 'notCounted' : 'notWritten' });
  }

  /** The wait ends with its line. The balances are read again: the payment has left the account, or the anos it held are free again. So is the status, at once and not at the shell's next read, so that Home's line follows the payment without a wait. */
  private end(waiting: WaitingPayment, outcome: LicenseOutcome): void {
    if (this.waiting() !== waiting) return;
    this.stop();
    this.ended = waiting.transactionId;
    this.waiting.set(null);
    this.outcome.set(outcome);
    void this.balances.refresh(true);
    const pod = this.session.anopodId();
    void this.masterpod.checkAnopodStatus(true).then((status) => {
      if (status.ok && this.session.anopodId() === pod) this.session.status.set(status.body);
    });
  }
}
