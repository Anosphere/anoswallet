import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { ACCOUNT_POLL_MS } from '../constants';
import { refusalOf } from '../sites';
import { AnosApiService } from './anos-api.service';
import { BalancesService } from './balances.service';
import { CryptoService, PairOne } from './crypto.service';
import { MasterpodApiService } from './masterpod-api.service';
import { SessionService } from './session.service';

/** How many of the paying account's newest transactions one look reads, to find a payment that is written. */
const HISTORY_LOOK = 20;

/** How long after a payment is sent the first look comes; the others follow every ACCOUNT_POLL_MS. */
const FIRST_LOOK_MS = 2_000;

/** How many looks in a row must find a payment neither waiting nor written, or written and not yet complete at the masterpod, before the wait comes to its end: one minute. */
const LOOKS_BEFORE_THE_END = 12;

/** How long a wait lasts at the most. The validators drop a transfer that is not approved after five minutes, by a sweep that runs once a minute, and a minute of looks follows; so after nine minutes the wait has either seen the payment's end or cannot see it. */
const WAIT_LIMIT_MS = 9 * 60_000;

/** A payment on a business's site that is on its way: the id of its transfer and the account it leaves, the business and the amount, for the page's lines, when the wait began on this device's clock, whether a validator is known to have taken the transfer, and whether the account's history lists it. */
export interface WaitingSitePayment {
  transactionId: string;
  accountId: string;
  siteId: string;
  siteName: string;
  amount: string;
  since: number;
  /** False while the wallet does not know that a validator took the transfer: the send got no answer. True once a validator answered that it took it, or lists it as waiting or written. */
  taken: boolean;
  /** True once the paying account's history lists the transfer. */
  written: boolean;
}

/** How a wait ended: the payment is complete; its transfer was not written; it is written and the masterpod has not marked it complete yet; or the wait ran out without seeing either. With the business and the amount, for the line, and whether the payment screen has drawn this end yet. */
export interface SitePaymentOutcome {
  kind: 'complete' | 'notWritten' | 'notConfirmed' | 'notSeen';
  siteId: string;
  siteName: string;
  amount: string;
  /** True once a payment screen has drawn this end, with its site on the screen. The next time a payment screen opens, it shows its form again and not this end. */
  shown: boolean;
}

/** A send that did not turn into a wait: the masterpod or a validator refused it, or something failed on the way. The id of the transfer that was built for it, the business it was for, and the sentence, in the words of the payment screen that sent it; whether the payment screen of that business has drawn the sentence yet; and whether another business's payment screen has said, in its one short line, that the payment did not go through. */
export interface SitePaymentRefusal {
  transactionId: string;
  siteId: string;
  siteName: string;
  text: string;
  /** True once the payment screen of the business that was to be paid has drawn the sentence. The next time a payment screen opens, the sentence is gone. */
  shown: boolean;
  /** True once another business's payment screen has drawn its short line. No other screen draws that line again; the sentence itself waits for the screen of its own business. */
  elsewhere: boolean;
}

/**
 * The wait for a payment on a business's site (wallet spec 21; masterpod
 * spec 45). The payment screen sends the payment: it tells the masterpod,
 * which writes the payment as processing, and then sends the transfer to
 * a validator. What follows lives here, not in the page, so that it goes
 * on while the person is on another page of the wallet.
 *
 * After the transfer is sent, a look runs after two seconds and then
 * every five (ACCOUNT_POLL_MS), and only while a payment waits. A look
 * reads the paying account's waiting list and its newest transactions
 * from a validator. While the transfer is in the waiting list, nothing
 * more is asked. Once the account's history lists it, the wallet tells
 * the masterpod that it paid (/confirm-site-payment): the masterpod asks
 * three validators and marks the payment complete, which ends the wait.
 * A send that got no answer is waited for in the same way, since a
 * validator may have taken it all the same.
 *
 * A transfer that is in neither list, twelve looks in a row, was most
 * likely not written. The wallet does not say so by itself: it asks the
 * masterpod once more, and "not written" is said only when the masterpod
 * answers that not one of its three validators has the transfer, or
 * that it has no such payment any more. Validators that do not agree are
 * no "not written": for a moment after every write some have the
 * transfer and some have not. An account's history shows its newest
 * twenty transactions, and a transfer can stand below them.
 *
 * A wait that has seen no end after nine minutes says so, after one last
 * look: that the payment is written and not confirmed yet, when the
 * account's history has listed it, and otherwise that the wallet could
 * not see what became of it. A look that fails in that moment ends the
 * wait with the same line: the device may have slept through the limit.
 *
 * The wait is the fast way and not the only one. Whatever becomes of
 * this page, this wallet or this phone, the masterpod's own clock asks
 * the validators about every payment that is not complete, and marks it
 * complete when its transfer is written: once a minute in a payment's
 * first ten minutes, once more right after them, and then once an hour
 * for seven more days.
 *
 * One payment is waited for at a time: while one is on its way, or is
 * being sent, the payment screen offers no second one. The end of a
 * wait, and the sentence of a send that came to nothing, are kept here
 * until a payment screen has drawn them: the person may be on another
 * page, or on another business's payment screen, when they come.
 * Nothing here is kept beyond the session: another pod's login clears
 * it, and so does a reload of the page.
 */
@Injectable({ providedIn: 'root' })
export class SitePaymentsService {
  private readonly session = inject(SessionService);
  private readonly masterpod = inject(MasterpodApiService);
  private readonly anos = inject(AnosApiService);
  private readonly balances = inject(BalancesService);
  private readonly crypto = inject(CryptoService);

  /** True while the payment screen sends a payment: from Pay in the confirmation box until the wait has begun or the send has come to nothing. It lives here and not in the page, so that a payment screen that is left and opened again in that moment offers no second payment. */
  readonly sending = signal(false);
  /** The payment that is waited for; null when none is. */
  readonly waiting = signal<WaitingSitePayment | null>(null);
  /** How the last wait ended; null until one has, once a payment screen that has drawn it opens anew, after "Make another payment", and from the next wait on. */
  readonly outcome = signal<SitePaymentOutcome | null>(null);
  /** What the last send that came to nothing said; null when none did, once the payment screen of its business has drawn it and a payment screen opens anew, at the next press of Pay on that screen, after "Make another payment", and from the next wait on. */
  readonly refusal = signal<SitePaymentRefusal | null>(null);

  private timer: ReturnType<typeof setInterval> | null = null;
  /** True while one look runs, so two never overlap. */
  private looking = false;
  /** The looks in a row that did not find the payment where a look expects it. */
  private misses = 0;

  constructor() {
    // Another pod, or no pod: nothing of the last one is kept.
    effect(() => {
      this.session.anopodId();
      untracked(() => {
        this.stop();
        this.sending.set(false);
        this.waiting.set(null);
        this.outcome.set(null);
        this.refusal.set(null);
      });
    });
  }

  private stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.misses = 0;
  }

  /** The wait for a payment begins: `taken` false when the send got no answer. The line of the wait before it goes. */
  begin(payment: { transactionId: string; accountId: string; siteId: string; siteName: string; amount: string }, taken: boolean): void {
    this.stop();
    this.outcome.set(null);
    this.refusal.set(null);
    this.waiting.set({ ...payment, since: Date.now(), taken, written: false });
    this.timer = setInterval(() => void this.look(), ACCOUNT_POLL_MS);
    setTimeout(() => void this.look(), FIRST_LOOK_MS);
  }

  /** A send came to nothing: its sentence is kept for the payment screen that is open, or opens next. */
  tell(payment: { transactionId: string; siteId: string; siteName: string }, text: string): void {
    this.refusal.set({ transactionId: payment.transactionId, siteId: payment.siteId, siteName: payment.siteName, text, shown: false, elsewhere: false });
  }

  /** Pair one of one of this pod's accounts, opened from its keyBlob for one read. */
  private async pairOne(accountId: string): Promise<PairOne> {
    const item = this.session.accounts().find((a) => a.accountId === accountId);
    const keyBlobKey = this.session.getKeyBlobKey();
    if (!item || !keyBlobKey) throw new Error('the keys are not in RAM');
    return this.crypto.pairOneFromKeyBlob(this.crypto.fromHex(item.keyBlob), keyBlobKey);
  }

  /**
   * One read of the paying account's waiting list and newest
   * transactions, for a transfer that a validator has just refused: is
   * the transfer there all the same? A browser can send one request a
   * second time when its connection breaks, and a validator refuses the
   * second copy of a transfer that it took with the first. "held": the
   * transfer waits or is written, so the payment is on its way.
   * "absent": it is in neither list. "unknown": the read failed.
   */
  async find(payment: { transactionId: string; accountId: string }): Promise<'held' | 'absent' | 'unknown'> {
    try {
      const list = await this.anos.listTransactions(await this.pairOne(payment.accountId), payment.accountId, { limit: HISTORY_LOOK }, true);
      if (!list.ok) return 'unknown';
      const held = list.body.pending.some((p) => p.transactionId === payment.transactionId) || list.body.transactions.some((t) => t.transactionId === payment.transactionId);
      return held ? 'held' : 'absent';
    } catch {
      return 'unknown';
    }
  }

  /** One look of the wait, and after it the wait's limit: a wait that is older than WAIT_LIMIT_MS and that this look did not end, ends now, with the line for a payment that is written and not confirmed when the account's history has listed it, and else with the line that its end was not seen. The look comes first, so that a device that slept through the limit still finds a payment that is complete, when the look's reads go through. */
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
      if (late && now !== null && now.transactionId === waiting.transactionId) this.end(now, now.written ? 'notConfirmed' : 'notSeen');
    } finally {
      this.looking = false;
    }
  }

  /** What one look reads (the class's own words say when the wait ends). A read that fails leaves the wait as it is. */
  private async lookOnce(before: WaitingSitePayment): Promise<void> {
    const pairOne = await this.pairOne(before.accountId);
    const list = await this.anos.listTransactions(pairOne, before.accountId, { limit: HISTORY_LOOK }, true);
    if (!list.ok || this.waiting() !== before) return;
    if (list.body.pending.some((p) => p.transactionId === before.transactionId)) {
      this.misses = 0;
      if (!before.taken) this.waiting.set({ ...before, taken: true });
      return;
    }
    if (!before.written && !list.body.transactions.some((t) => t.transactionId === before.transactionId)) {
      // Neither waiting nor among the newest written: after a minute of such looks the masterpod is asked what its validators say.
      this.misses += 1;
      if (this.misses >= LOOKS_BEFORE_THE_END) await this.askBeforeTheEnd(before);
      return;
    }
    // The account's history lists the transfer: the wallet tells the masterpod that it paid.
    let waiting = before;
    if (!before.written) {
      waiting = { ...before, taken: true, written: true };
      this.waiting.set(waiting);
      this.misses = 0;
    }
    const answer = await this.masterpod.confirmSitePayment(waiting.transactionId, true);
    if (this.waiting() !== waiting) return;
    if (answer.ok && answer.body.state === 'complete') {
      this.end(waiting, 'complete');
      return;
    }
    this.misses += 1;
    if (this.misses >= LOOKS_BEFORE_THE_END) this.end(waiting, 'notConfirmed');
  }

  /**
   * A minute of looks found the transfer in neither of the account's
   * lists. Before the wallet says that it was not written, the masterpod
   * is asked: complete ends the wait as complete, since the transfer
   * stood below the newest twenty; three validators of which not one has
   * the transfer (`written` is "none") end it as not written, and so
   * does a payment that the masterpod no longer has (404 payment not
   * found; a 404 with other words, as a masterpod of before this route
   * answers, is no such answer). Any other answer, or none, ends
   * nothing: validators that do not agree have the transfer on some of
   * them, and the next look asks again, until the wait's limit.
   */
  private async askBeforeTheEnd(waiting: WaitingSitePayment): Promise<void> {
    const answer = await this.masterpod.confirmSitePayment(waiting.transactionId, true);
    if (this.waiting() !== waiting) return;
    if (answer.ok && answer.body.state === 'complete') this.end(waiting, 'complete');
    else if ((answer.ok && answer.body.checked === true && answer.body.written === 'none') || (answer.status === 404 && refusalOf(answer) === 'payment not found')) this.end(waiting, 'notWritten');
  }

  /** The wait ends with its line. The balances are read again: the payment has left the account, or the anos it held are free again. */
  private end(waiting: WaitingSitePayment, kind: SitePaymentOutcome['kind']): void {
    if (this.waiting() !== waiting) return;
    this.stop();
    this.waiting.set(null);
    this.outcome.set({ kind, siteId: waiting.siteId, siteName: waiting.siteName, amount: waiting.amount, shown: false });
    void this.balances.refresh(true);
  }
}
