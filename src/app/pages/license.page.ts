import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { accountNames } from '../account-names';
import { millionthsToAnos } from '../amounts';
import { askConfirm } from '../components/confirm-dialog.component';
import { SigningPasskey, askSigningPasskey } from '../passkey-check';
import { AnosApiService, noAnswer } from '../services/anos-api.service';
import { BalancesService } from '../services/balances.service';
import { CryptoService, LICENSE_PURPOSE, PairOne, PaymentToFundTransaction } from '../services/crypto.service';
import { LanguageService } from '../services/language.service';
import { LicenseService } from '../services/license.service';
import { reasonOf } from '../services/log.service';
import { BusinessLicense, LicenseOffer, MasterpodApiService } from '../services/masterpod-api.service';
import { PasskeyService } from '../services/passkey.service';
import { SessionService } from '../services/session.service';
import { SigningService } from '../services/signing.service';
import { shortId } from '../short-id';

/** Keeps a line from breaking after the character before it: put after the ellipsis of a short id, as the account page does. */
const WORD_JOINER = String.fromCharCode(0x2060);

/** The masterpod's reasons that a payment of this page can meet, each with the name of the wallet's own sentence for it (masterpod spec 40). The validator passes a reason on word for word, with its status in front. */
const REFUSALS: readonly (readonly [string, 'tooFarAhead' | 'wrongAmount' | 'noPrice' | 'notABusinessPod' | 'notApproved'])[] = [
  ['this would pay more than 12 months ahead', 'tooFarAhead'],
  ['the amount is not the price of 1 to 12 months', 'wrongAmount'],
  ['there is no license price for this day', 'noPrice'],
  ['this account does not belong to a business pod', 'notABusinessPod'],
  ['this business pod is not approved', 'notApproved'],
];

/** Why the picked account cannot pay now; null when it can. */
type Hindrance = 'notOnLedger' | 'notRead' | 'waiting' | 'escrow' | 'notEnough' | null;

/**
 * The License page of a business pod (wallet spec 15; masterpod spec 40),
 * at /license, reached from the menu's entry License and from Home's line.
 * A business pod is active while its license is paid. The page says what
 * the license is, whether the pod is active and until when, what a month
 * costs, and it pays. Since the business sites (wallet spec 16.7) it also
 * says what the license brings: the pod's site.
 *
 * What it shows is the masterpod's answer of /check-business-license,
 * which the license service keeps (license.service.ts). The page asks for
 * it when it opens, by Refresh and right before the Pay box opens. For
 * that answer the masterpod reads the pod's payments from a validator and
 * works the date out anew. The answer's `offers` say what can be paid
 * now: for each number of months the amount and the date the pod would
 * then be paid until. The page works out no month and no date of its own.
 * An answer for which the masterpod reached no validator shows what was
 * known before, and offers no payment.
 *
 * Paying: the person picks the months and the spending account. An
 * account pays only when it is on the ledger, its balance is read, it
 * holds enough, and it has no transfer waiting and no open escrow trade
 * that it sells in; otherwise a line says why. Pay first reads the
 * license and the balances once more, so that the box shows what holds at
 * that moment, and then asks in the confirmation box (wallet spec 8.9).
 * When the box opens, pair one and the account's latest transaction id
 * are read; the box's button builds the payment, a paymentToFund whose
 * paymentFor is businessLicense (anossoftware spec 35), signs it with
 * pair one and asks the device for the passkey that opened the session,
 * for exactly that payment. After the box a signing server adds the
 * wallet pair and a validator takes the payment at /payment-to-fund. That
 * validator asks the masterpod before it takes it; a refusal is shown in
 * a sentence, and nothing has left the account.
 *
 * Then the license service waits for the payment to be written, also
 * while the person is on another page. While it waits, this page shows a
 * line for where the payment stands and offers no second payment. A send
 * that got no answer is waited for too: a validator may have taken it. A
 * payment to the fund that one of the pod's spending accounts has waiting
 * when the page opens, sent from another device, is waited for in the
 * same way.
 */
@Component({
  selector: 'app-license-page',
  imports: [RouterLink, MatCardModule, MatButtonModule, MatFormFieldModule, MatSelectModule, MatIconModule, MatProgressBarModule],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().license.title }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        <p>{{ t().license.what }}</p>
        <p>{{ t().license.whatActive }}</p>
        @if (busy() || store.reading() || waiting()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (readError(); as text) {
          <p class="error">{{ text }}</p>
        }
        @if (license(); as l) {
          <p class="state" [class.on]="l.active">
            <mat-icon>{{ l.active ? 'verified' : 'error' }}</mat-icon>
            <span>{{ stateWords(l) }}</span>
          </p>
          @if (!l.checked) {
            <p class="error">{{ t().license.notChecked }}</p>
          }
          @if (l.price; as price) {
            <p>{{ t().license.price(anos(price.amount)) }}</p>
          } @else {
            <p>{{ t().license.noPrice }}</p>
          }
          @if (l.nextPrice; as next) {
            <p class="muted">{{ t().license.nextPrice(lang.dateTime(next.from), anos(next.amount)) }}</p>
          }

          @if (waiting(); as w) {
            <p class="wait">{{ w.written ? t().license.waitingWritten : w.taken ? t().license.waitingSent : t().license.waitingUnsure }}</p>
            @if (waitedLong()) {
              <p class="muted">{{ t().license.waitingLong }}</p>
            }
          } @else if (l.checked && l.offers.length > 0) {
            <h3>{{ t().license.payTitle }}</h3>
            @if (spending().length === 0) {
              @if (!accountsError()) {
                <p>{{ t().license.noAccount }}</p>
                <p><a mat-stroked-button routerLink="/wallet">{{ t().license.toWallet }}</a></p>
              }
            } @else {
              <div class="form">
                <mat-form-field appearance="outline">
                  <mat-label>{{ t().license.months }}</mat-label>
                  <mat-select [value]="months()" (valueChange)="months.set($event)">
                    @for (o of l.offers; track o.months) {
                      <mat-option [value]="o.months">{{ t().license.monthsCount(o.months) }}</mat-option>
                    }
                  </mat-select>
                </mat-form-field>
                <mat-form-field appearance="outline" class="wide">
                  <mat-label>{{ t().license.payFrom }}</mat-label>
                  <mat-select [value]="account()?.accountId ?? null" (valueChange)="payFrom.set($event)">
                    @for (a of accounts(); track a.accountId) {
                      <mat-option [value]="a.accountId">{{ a.words }}</mat-option>
                    }
                  </mat-select>
                </mat-form-field>
              </div>
              @if (offer(); as o) {
                <p>{{ t().license.offer(t().license.monthsCount(o.months), anos(o.amount), dayOf(o.until)) }}</p>
                @if (!busy()) {
                  @switch (hindrance()) {
                    @case ('notOnLedger') {
                      <p class="error">{{ t().common.notOnLedger }}</p>
                    }
                    @case ('notRead') {
                      <p class="error">{{ t().license.accountNotRead }}</p>
                    }
                    @case ('waiting') {
                      <p class="error">{{ t().license.accountWaiting }}</p>
                    }
                    @case ('escrow') {
                      <p class="error">{{ t().account.escrowOpen }}</p>
                    }
                    @case ('notEnough') {
                      <p class="error">{{ t().license.notEnough(anos(o.amount)) }}</p>
                    }
                  }
                }
                <p>
                  <button mat-flat-button type="button" (click)="askPay()" [disabled]="busy() || store.reading() || account() === null || hindrance() !== null">
                    {{ t().license.pay(anos(o.amount)) }}
                  </button>
                </p>
              }
            }
          } @else if (l.checked && l.canAddFrom) {
            <p>{{ t().license.full(lang.dateTime(l.canAddFrom)) }}</p>
          }
          @if (note(); as text) {
            <p class="error">{{ text }}</p>
          }
          @if (outcomeWords(); as o) {
            <p [class.ok]="o.ok" [class.error]="!o.ok">{{ o.text }}</p>
          }

          <h3>{{ t().license.paymentsTitle }}</h3>
          @if (l.payments.length === 0) {
            <p class="muted">{{ l.checked ? t().license.none : t().license.notShown }}</p>
          }
          <div class="payments">
            @for (p of l.payments; track p.transactionId) {
              <div class="payment">
                <span class="when">{{ dayOf(p.createdAt) }}</span>
                <span class="amount">{{ anos(p.amount) }}</span>
                <span class="bought">{{ p.until && p.from ? t().license.bought(t().license.monthsCount(p.months), dayOf(p.from), dayOf(p.until)) : t().license.boughtNothing }}</span>
              </div>
            }
          </div>
        }
        <p><button mat-stroked-button type="button" (click)="refresh()" [disabled]="busy() || store.reading() || waiting() !== null">{{ t().common.refresh }}</button></p>
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    p { max-width: 640px; }
    .state { display: flex; align-items: center; gap: 8px; font-size: 1.125rem; font-weight: 500; margin: 12px 0; }
    .state mat-icon { flex: none; }
    .state.on { color: var(--mat-sys-primary); }
    .form { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    /* 280 px at the least, or the form's whole width where the form is narrower, as the account page's Send form has it. */
    .wide { min-width: min(280px, 100%); flex: 1; max-width: 420px; }
    .payments { display: grid; grid-template-columns: max-content max-content 1fr; gap: 4px 16px; max-width: 640px; margin-bottom: 16px; }
    .payment { display: contents; }
    .when, .amount { white-space: nowrap; }
    .muted, .bought { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
    .ok { color: var(--mat-sys-primary); }
  `,
})
export class LicensePage {
  private readonly session = inject(SessionService);
  private readonly masterpod = inject(MasterpodApiService);
  private readonly anosApi = inject(AnosApiService);
  private readonly balances = inject(BalancesService);
  private readonly crypto = inject(CryptoService);
  private readonly signing = inject(SigningService);
  private readonly passkey = inject(PasskeyService);
  private readonly dialog = inject(MatDialog);
  protected readonly store = inject(LicenseService);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  protected readonly license = this.store.license;
  protected readonly waiting = this.store.waiting;
  /** True while the page reads its accounts, or a payment is being sent: Pay and Refresh are off, and the bar moves. */
  protected readonly busy = signal(false);
  /** Why the list of the pod's accounts could not be read; null when it could. While it is set, a pod with no account in the session is not told that it has none. */
  protected readonly accountsError = signal<string | null>(null);
  /** The first of the two reads' failures, in red under the page's first lines. */
  protected readonly readError = computed(() => this.accountsError() ?? this.store.readError());
  /** The months picked; 1 until the person picks. */
  protected readonly months = signal(1);
  /** The paying account the person picked; null until they pick, and then the page takes the first account that can pay. */
  protected readonly payFrom = signal<string | null>(null);
  /** A line of the page's own, in red: why Pay did not open its box, or why a payment was refused. */
  protected readonly note = signal<string | null>(null);

  /** The pod's spending accounts whose keys open: only a spending account can pay into the fund. */
  protected readonly spending = computed(() => this.balances.usableAccounts().filter((a) => a.accountType === 'spending'));

  /** The offer for the months picked: what it costs and until when the pod would then be paid. Null when the answer has none for that number. */
  protected readonly offer = computed((): LicenseOffer | null => this.license()?.offers.find((o) => o.months === this.months()) ?? null);

  /** The spending accounts as the picker shows them: the name and what the account can spend, and what stands in the way of a payment from it, the amount aside. */
  protected readonly accounts = computed(() => {
    const names = accountNames(this.session.accounts(), this.t().accountKinds);
    const entries = this.balances.byAccount();
    return this.spending().map((a) => {
      const entry = entries[a.accountId];
      const name = names.get(a.accountId) ?? shortId(a.accountId);
      const available = entry?.landed ? entry.available : null;
      const blocked: Hindrance = !entry || (!entry.landed && entry.error !== 'not landed yet') ? 'notRead' : !entry.landed ? 'notOnLedger' : entry.pendingTransfers.length > 0 ? 'waiting' : entry.escrows.length > 0 ? 'escrow' : null;
      return { accountId: a.accountId, available, blocked, words: available === null ? name : this.t().license.accountOption(name, this.anos(available)) };
    });
  });

  /** The account that pays: the one the person picked, else the first that can pay the offer, else the first. Null with no spending account. */
  protected readonly account = computed(() => {
    const list = this.accounts();
    const picked = list.find((a) => a.accountId === this.payFrom());
    if (picked) return picked;
    const price = BigInt(this.offer()?.amount ?? '0');
    return list.find((a) => a.blocked === null && a.available !== null && a.available >= price) ?? list[0] ?? null;
  });

  /** What keeps the picked account from paying the offer: Pay is off and a line says why. Null when it can pay. */
  protected readonly hindrance = computed((): Hindrance => {
    const offer = this.offer();
    const account = this.account();
    if (offer === null || account === null) return null;
    if (account.blocked !== null) return account.blocked;
    return account.available === null ? 'notRead' : account.available < BigInt(offer.amount) ? 'notEnough' : null;
  });

  /** True once a wait is in its second minute, by the session's own clock of the minutes: a line then says that it takes longer than usual. */
  protected readonly waitedLong = computed(() => {
    const waiting = this.waiting();
    return waiting !== null && this.session.minute() * 60_000 - waiting.since >= 60_000;
  });

  /** How the last wait ended, in the page's words: green for a payment that added its months, red for the rest. */
  protected readonly outcomeWords = computed((): { ok: boolean; text: string } | null => {
    const outcome = this.store.outcome();
    const words = this.t().license;
    if (outcome === null) return null;
    if (outcome.kind === 'paid') return { ok: true, text: words.paid(this.lang.dateTime(outcome.until)) };
    return { ok: false, text: words[outcome.kind] };
  });

  constructor() {
    void this.load();
  }

  /** An amount in millionths as "3 anos". */
  protected anos(millionths: string | bigint): string {
    return this.t().common.anos(millionthsToAnos(millionths));
  }

  /** A moment as its day, in the app's language: "Feb 28, 2027". Nothing for a text that is no date, as the date of a payment that was not made by this wallet can be. */
  protected dayOf(moment: string | null): string {
    const date = new Date(moment ?? '');
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(this.lang.tag(), { dateStyle: 'medium' });
  }

  /** The line that says where the pod stands: active with the moment its license ends, never paid, or run out with the moment. */
  protected stateWords(license: BusinessLicense): string {
    const words = this.t().license;
    if (license.active && license.paidUntil) return words.active(this.lang.dateTime(license.paidUntil));
    return license.paidUntil ? words.ranOut(this.lang.dateTime(license.paidUntil)) : words.neverPaid;
  }

  /** Refresh: everything of the page read again. */
  protected async refresh(): Promise<void> {
    this.note.set(null);
    this.store.outcome.set(null);
    await this.load();
  }

  /**
   * The accounts from the masterpod into the session, then together the
   * license and the balances, and then a look whether a payment to the
   * fund is waiting on one of the accounts. A read that fails shows in
   * red and leaves what the page had. Returns the license's answer, or
   * null when that read failed.
   */
  private async load(): Promise<BusinessLicense | null> {
    this.busy.set(true);
    try {
      const listed = await this.masterpod.listAnosAccounts(true);
      if (listed.ok) this.session.accounts.set(listed.body.accounts);
      this.accountsError.set(listed.ok ? null : `/list-anos-accounts: ${reasonOf(listed)}`);
      const [license] = await Promise.all([this.store.read(), this.freshBalances()]);
      if (license && !license.offers.some((o) => o.months === this.months())) this.months.set(1);
      this.store.resume();
      return license;
    } finally {
      this.busy.set(false);
    }
  }

  /** The balances read anew. A read of them that is already running is waited for first, for five seconds at the most, because the balances' own refresh returns at once while one runs, and the page wants a read that began after its own start. */
  private async freshBalances(): Promise<void> {
    for (let tries = 0; tries < 50 && this.balances.busy(); tries += 1) await new Promise((done) => setTimeout(done, 100));
    await this.balances.refresh(true);
  }

  /** Pair one of one of this pod's accounts, opened from its keyBlob for one signature. */
  private async pairOne(accountId: string): Promise<PairOne> {
    const item = this.session.accounts().find((a) => a.accountId === accountId);
    const keyBlobKey = this.session.getKeyBlobKey();
    if (!item) throw new Error(this.t().common.notMyAccount);
    if (!keyBlobKey) throw new Error(this.t().common.noKeyBlobKey);
    return this.crypto.pairOneFromKeyBlob(this.crypto.fromHex(item.keyBlob), keyBlobKey);
  }

  /**
   * Pay. First everything is read once more, so that the box shows what
   * holds at this moment: the license, the balances, and whether a
   * payment is already waiting. The box opens only when the masterpod
   * reached a validator, no payment waits, the months picked are still
   * offered at the same amount and the picked account can still pay;
   * otherwise the page shows why. Nothing is sent until Pay is pressed in
   * the box and the passkey has answered for the payment that was built.
   * Nothing happens while a box is open.
   */
  protected async askPay(): Promise<void> {
    const wanted = this.offer();
    const from = this.account();
    if (!wanted || !from || this.busy() || this.dialog.openDialogs.length > 0) return;
    const accountId = from.accountId;
    this.payFrom.set(accountId);
    this.note.set(null);
    this.store.outcome.set(null);
    const fresh = await this.load();
    if (!fresh || !fresh.checked || this.waiting()) return;
    const offer = fresh.offers.find((o) => o.months === wanted.months);
    const words = this.t();
    if (!offer || offer.amount !== wanted.amount) {
      this.note.set(words.license.offerChanged);
      return;
    }
    if (this.account()?.accountId !== accountId || this.hindrance() !== null || this.dialog.openDialogs.length > 0) return;
    const name = accountNames(this.session.accounts(), words.accountKinds).get(accountId);
    const short = shortId(accountId).replace('…', `…${WORD_JOINER}`);
    const amount = this.anos(offer.amount);
    // What the box waits for: pair one and the account's latest transaction id.
    let read = null as { pairOne: PairOne; previous: string } | null;
    const ready = (async () => {
      const pairOne = await this.pairOne(accountId);
      const latest = await this.anosApi.getAccount(pairOne, accountId, true);
      if (!latest.ok || !latest.body.latestTransactionId) throw new Error(words.common.noLatest);
      read = { pairOne, previous: latest.body.latestTransactionId };
    })();
    let made = null as { payment: PaymentToFundTransaction; passkey: SigningPasskey } | null;
    const confirmed = await askConfirm(this.dialog, {
      title: words.license.confirmTitle(amount),
      lines: [
        { label: words.license.confirmFor, value: words.license.confirmForValue(words.license.monthsCount(offer.months)) },
        { label: words.common.from, value: name ? `${name} · ${short}` : short },
        { label: words.license.confirmUntil, value: this.dayOf(offer.until) },
      ],
      notes: [words.license.confirmNote, words.passkeyCheck.note],
      confirmLabel: words.license.payWord,
      passkey: true,
      ready,
      approve: async () => {
        if (!read) throw new Error(words.common.noLatest);
        // The payment is dated now, and the masterpod counts it at the price of its date: a price that has started since the box opened is not the one the box shows.
        if (fresh.nextPrice && Date.now() >= Date.parse(fresh.nextPrice.from)) throw new Error(words.license.priceChanged);
        const payment = this.crypto.buildPaymentToFund(read.pairOne, accountId, read.previous, BigInt(offer.amount), LICENSE_PURPOSE);
        made = { payment, passkey: await askSigningPasskey({ crypto: this.crypto, passkey: this.passkey, session: this.session }, words, [payment.payload]) };
      },
    });
    if (!confirmed || !made) return;
    const { payment, passkey } = made;
    this.busy.set(true);
    try {
      const res = await this.anosApi.paymentToFund(await this.signing.sign(payment, accountId, passkey));
      if (res.ok) {
        this.store.begin(res.body.transactionId, accountId, true);
      } else if (noAnswer(res) || res.status >= 500) {
        // No answer, or a validator's own failure: it may have taken the payment all the same, so it is waited for.
        this.store.begin(payment.payload.transactionId, accountId, false);
      } else {
        this.note.set(this.refusal(reasonOf(res)));
      }
    } catch (err) {
      this.note.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** A refusal of the payment in the wallet's own words where the reason is a known one: the masterpod's reasons (REFUSALS), and the validator's sentence for a masterpod that gave no answer. `reason` is what the validator said with its status in front, as reasonOf gives it ("HTTP 400: ..."), so a known reason is looked for inside it. Any other reason shows as it came. */
  private refusal(reason: string): string {
    const words = this.t().license;
    if (reason.includes('could not confirm')) return words.notConfirmed;
    const known = REFUSALS.find(([said]) => reason.includes(said));
    return known ? words.refusals[known[1]] : words.refused(reason);
  }
}
