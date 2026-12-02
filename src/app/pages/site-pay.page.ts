import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { accountNames } from '../account-names';
import { anosToMillionths, millionthsToAnos } from '../amounts';
import { AvatarComponent } from '../components/avatar.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { PAY_QUANTITY_MAX, PAY_WHAT_MAX_CHARS } from '../constants';
import { SigningPasskey, askSigningPasskey } from '../passkey-check';
import { AnosApiService, noAnswer } from '../services/anos-api.service';
import { BalancesService } from '../services/balances.service';
import { AnosTransferTransaction, CryptoService, PairOne } from '../services/crypto.service';
import { LanguageService } from '../services/language.service';
import { ApiResponse, reasonOf } from '../services/log.service';
import { MasterpodApiService, SiteItem, SitePayButton } from '../services/masterpod-api.service';
import { PasskeyService } from '../services/passkey.service';
import { SessionService } from '../services/session.service';
import { SigningService } from '../services/signing.service';
import { SitePaymentsService } from '../services/site-payments.service';
import { shortId } from '../short-id';
import { refusalOf } from '../sites';

/** Keeps a line from breaking after the character before it: put after the ellipsis of a short id, as the account page does. */
const WORD_JOINER = String.fromCharCode(0x2060);

/** The largest amount a transfer carries, in millionths of an anos: what the validators' chain holds for one. */
const MAX_AMOUNT = 2n ** 63n - 1n;

/** Why the picked account cannot pay now; null when it can. */
type Hindrance = 'notOnLedger' | 'notRead' | 'waiting' | 'escrow' | 'notEnough' | null;

/** What one payment is, as the form holds it: the pay button with the quantity, or the payer's own words, and the amount of the transfer in millionths. */
interface Order {
  button: SitePayButton | null;
  quantity: number;
  what: string;
  amount: bigint;
}

/**
 * The payment screen of a business's site (wallet spec 21; masterpod spec
 * 45), in every edition: at /sites/<the business pod's id>/pay for the
 * open Pay, where the person types the amount and, if they want, what it
 * is for, and at /sites/<the business pod's id>/pay/<a pay button's id>
 * for one of the business's pay buttons, whose words and amount are the
 * business's and cannot be changed here; the person picks how many.
 *
 * The page says whom the person pays, from the masterpod's own facts
 * (/get-site), and as whom: "You pay as", with the person's own picture,
 * name and username, as the business will see them. The business sees
 * who paid; nobody pays here without a name. Then what the payment is
 * for, the amount, and the spending account it leaves: only a spending
 * account sends a plain transfer. An account pays when it is on the
 * ledger, its balance is read, it holds enough, and it has no transfer
 * waiting and no open escrow trade that it sells in; otherwise a line
 * says why.
 *
 * Pay first reads the site and the balances once more, so that the box
 * shows what holds at that moment; a read that fails shows in red and no
 * box opens. Then it asks in the confirmation box
 * (wallet spec 8.9). When the box opens, pair one and the account's
 * latest transaction id are read; the box's button builds the payment, a
 * plain transfer to the account that the business picked, signs it with
 * pair one and asks the device for the passkey that opened the session,
 * for exactly that transfer. After the box a signing server adds the
 * wallet pair. Then the order that this page is here for: the wallet
 * tells the masterpod of the payment (/start-site-payment), which writes
 * it down, as processing, where the business sees it; and ONLY on the
 * answer "ready" does the wallet send the transfer to a validator. A
 * refusal of the masterpod is shown in a sentence, and nothing was sent.
 *
 * Then the site payments service waits for the transfer to be written
 * and tells the masterpod (site-payments.service.ts), also while the
 * person is on another page. While a payment is being sent or is on its
 * way, this page shows where it stands and offers no second one.
 *
 * When the wait ends, its line stands in the place of the form, so that
 * the person sees the end first and no filled-in form under it: "Paid",
 * or what else became of the payment, with the way back to the site and
 * a button for another payment. That is so on the screen of the business
 * that was paid. On another business's screen the end is one line above
 * that business's form, with the name of the business that was paid: an
 * end is told on whichever payment screen is open, or opens next. An end
 * that a screen has drawn, with its site on the screen, is gone the next
 * time a payment screen opens.
 *
 * A send that did not turn into a wait, because the masterpod or a
 * validator refused it or something failed on the way, leaves its
 * sentence with the service and not with this page: so a person who
 * left the screen during the send and came back reads it. It is drawn
 * at the top of the screen, above the form, since the screen stands at
 * its top when the line "The payment is being sent." goes. Another
 * business's screen says only, and once, that the payment to that
 * business did not go through; the sentence itself waits for the screen
 * of its own business.
 *
 * Refresh reads the site and the balances again: an account that could
 * not pay a moment ago, because a transfer of it was waiting or its
 * balance could not be read, can pay after it.
 */
@Component({
  selector: 'app-site-pay-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, MatSelectModule, AvatarComponent],
  template: `
    <section class="page">
      <a class="back" [routerLink]="['/sites', anopodId()]"><mat-icon>arrow_back</mat-icon> {{ t().pay.back }}</a>
      @if (site(); as s) {
        <h1>{{ t().pay.title }}</h1>
        <header class="who">
          <app-avatar [anopodId]="s.anopodId" [username]="s.username" [size]="56" />
          <div class="texts">
            <div class="name">{{ s.name }}</div>
            <div class="line">
              <code>{{ s.username }}</code>
              @if (s.anoCheck) {
                · <span class="word" [class.checked]="s.anoCheck === 'checked'">{{ s.anoCheck === 'checked' ? t().sites.checked : t().sites.pending }}</span>
              }
            </div>
          </div>
        </header>
        @if (busy() || store.sending() || waiting()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (refused(); as text) {
          <p class="error">{{ text }}</p>
        }
        @if (elsewhere(); as o) {
          <p class="end" [class.ok]="o.ok" [class.error]="!o.ok">{{ o.text }}</p>
        }
        @if (waiting(); as w) {
          @if (w.siteId === s.anopodId) {
            <p class="wait">{{ w.written ? t().pay.waitingWritten : w.taken ? t().pay.waitingSent : t().pay.waitingUnsure }}</p>
            <p class="muted">{{ t().pay.waitingFor(anos(w.amount), w.siteName) }}</p>
          } @else {
            <p class="wait">{{ t().pay.waitingElsewhere(anos(w.amount), w.siteName) }}</p>
          }
        } @else if (store.sending()) {
          <p class="wait sending">{{ t().pay.sending }}</p>
        } @else if (ended(); as o) {
          <p class="end" [class.ok]="o.ok" [class.error]="!o.ok">{{ o.text }}</p>
          <div class="buttons">
            <a mat-stroked-button [routerLink]="['/sites', anopodId()]">{{ t().pay.back }}</a>
            <button mat-button type="button" (click)="again()">{{ t().pay.another }}</button>
          </div>
        } @else if (blocked(); as text) {
          @if (!refusedSaysWhy()) {
            <p class="error">{{ text }}</p>
          }
          <p><button mat-button type="button" (click)="refresh()" [disabled]="busy()">{{ t().common.refresh }}</button></p>
        } @else {
          <p>{{ t().pay.what }}</p>
          @if (button(); as b) {
            <div class="for">
              <span class="label">{{ t().pay.forLabel }}</span>
              <span class="value">{{ b.what }}</span>
            </div>
            <div class="for">
              <span class="label">{{ t().pay.each }}</span>
              <span class="value">{{ anos(b.amount) }}</span>
            </div>
            <mat-form-field appearance="outline" class="narrow" subscriptSizing="dynamic">
              <mat-label>{{ t().pay.quantity }}</mat-label>
              <input matInput type="number" inputmode="numeric" min="1" [max]="quantityMax" step="1" name="quantity" [ngModel]="quantity()" (ngModelChange)="quantity.set($event)" />
            </mat-form-field>
            @if (!quantityOk()) {
              <p class="error">{{ t().pay.quantityRule(quantityMax) }}</p>
            }
          } @else {
            <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
              <mat-label>{{ t().pay.whatLabel }}</mat-label>
              <input matInput name="what" [maxlength]="whatMax" [ngModel]="what()" (ngModelChange)="what.set($event)" />
              <mat-hint>{{ t().pay.whatHint }}</mat-hint>
            </mat-form-field>
            <mat-form-field appearance="outline" class="narrow" subscriptSizing="dynamic">
              <mat-label>{{ t().pay.amountLabel }}</mat-label>
              <input matInput inputmode="decimal" name="amount" [ngModel]="amountText()" (ngModelChange)="amountText.set($event)" />
            </mat-form-field>
            @if (amountText().trim() !== '' && order() === null) {
              <p class="error">{{ t().pay.amountRule }}</p>
            }
          }

          <h2>{{ t().pay.payAs }}</h2>
          <div class="who me">
            <app-avatar [anopodId]="session.anopodId() ?? ''" [username]="session.username()" [size]="40" />
            <div class="texts">
              <div class="name">{{ session.firstName() }} {{ session.lastName() }}</div>
              <div class="line"><code>{{ session.username() }}</code></div>
            </div>
          </div>
          <p class="muted">{{ t().pay.seen }}</p>

          @if (spending().length === 0) {
            @if (!accountsError()) {
              <p>{{ t().pay.noSpending }}</p>
              <p><a mat-stroked-button routerLink="/wallet">{{ t().license.toWallet }}</a></p>
            }
          } @else {
            <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
              <mat-label>{{ t().license.payFrom }}</mat-label>
              <mat-select [value]="account()?.accountId ?? null" (valueChange)="payFrom.set($event)">
                @for (a of accounts(); track a.accountId) {
                  <mat-option [value]="a.accountId">{{ a.words }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            @if (order(); as o) {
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
                    <p class="error">{{ t().pay.notEnough(anos(o.amount)) }}</p>
                  }
                }
              }
            }
            <div class="buttons">
              <button mat-flat-button type="button" (click)="askPay()" [disabled]="busy() || order() === null || account() === null || hindrance() !== null">
                {{ order() ? t().license.pay(anos(order()!.amount)) : t().license.payWord }}
              </button>
              <button mat-button type="button" (click)="refresh()" [disabled]="busy()">{{ t().common.refresh }}</button>
            </div>
          }
        }
        @if (accountsError(); as text) {
          <p class="error">{{ text }}</p>
        }
        @if (readError(); as text) {
          <p class="error">{{ t().pay.notRead(text) }}</p>
        }
        @if (note(); as text) {
          <p class="error">{{ text }}</p>
        }
      } @else if (notFound()) {
        <p class="muted">{{ t().pay.notFound }}</p>
      } @else if (readError(); as text) {
        <p class="error">{{ text }}</p>
        <button mat-button type="button" (click)="refresh()">{{ t().common.retry }}</button>
      } @else {
        <p class="muted">{{ t().site.loading }}</p>
      }
    </section>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .page { border: 1px solid var(--mat-sys-outline-variant); border-radius: 12px; padding: 12px 16px 16px; background: var(--mat-sys-surface); }
    .back { display: inline-flex; align-items: center; gap: 4px; color: var(--mat-sys-on-surface-variant); text-decoration: none; font-size: 14px; margin-bottom: 8px; }
    h1 { font-size: 1.4rem; font-weight: 500; margin: 0 0 12px; }
    h2 { font-size: 1rem; font-weight: 500; margin: 20px 0 8px; }
    .who { display: flex; align-items: center; gap: 16px; margin-bottom: 12px; }
    .who.me { gap: 12px; margin-bottom: 4px; }
    .texts { min-width: 0; }
    .name { font-weight: 500; overflow-wrap: anywhere; }
    .line { color: var(--mat-sys-on-surface-variant); overflow-wrap: anywhere; }
    .word { font-weight: 700; }
    .word.checked { color: var(--mat-sys-primary); }
    .for { display: flex; gap: 12px; margin: 4px 0; }
    .label { flex: none; min-width: 88px; color: var(--mat-sys-on-surface-variant); }
    .value { min-width: 0; overflow-wrap: anywhere; font-weight: 500; }
    mat-form-field { display: block; margin: 12px 0 4px; }
    /* 420 px at the most, and the page's whole width where the page is narrower. */
    .wide { max-width: 420px; }
    .narrow { max-width: 200px; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 12px 0 4px; }
    .wait { font-weight: 500; margin: 12px 0 4px; }
    .end { font-weight: 500; margin: 12px 0; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
    .ok { color: var(--mat-sys-primary); }
  `,
})
export class SitePayPage {
  /** The business pod whose site is paid on, from the address. */
  readonly anopodId = input.required<string>();
  /** The pay button, from the address; none for the open Pay. */
  readonly buttonId = input<string>();

  protected readonly session = inject(SessionService);
  private readonly masterpod = inject(MasterpodApiService);
  private readonly anosApi = inject(AnosApiService);
  private readonly balances = inject(BalancesService);
  private readonly crypto = inject(CryptoService);
  private readonly signing = inject(SigningService);
  private readonly passkey = inject(PasskeyService);
  private readonly dialog = inject(MatDialog);
  protected readonly store = inject(SitePaymentsService);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  protected readonly whatMax = PAY_WHAT_MAX_CHARS;
  protected readonly quantityMax = PAY_QUANTITY_MAX;

  /** The site as the masterpod last answered it; null until the first answer. */
  protected readonly site = signal<SiteItem | null>(null);
  /** The masterpod has no business's site for this id. */
  protected readonly notFound = signal(false);
  /** Why the read of the site failed; null when it did not. */
  protected readonly readError = signal<string | null>(null);
  /** Why the list of the pod's accounts could not be read; null when it could. While it is set, a pod with no account in the session is not told that it has none. */
  protected readonly accountsError = signal<string | null>(null);
  /** True while the page reads: Pay is off, and the bar moves. That a payment is being sent is the service's to know (store.sending), so that it outlasts this page. */
  protected readonly busy = signal(false);
  protected readonly waiting = this.store.waiting;

  /** How many of a pay button's thing: 1 until the person changes it. Whatever the number box holds, a text or nothing among it. */
  protected readonly quantity = signal<number | string | null>(1);
  /** The open Pay: what it is for, as typed, and the amount in anos, as typed. */
  protected readonly what = signal('');
  protected readonly amountText = signal('');
  /** The paying account the person picked; null until they pick, and then the page takes the first account that can pay. */
  protected readonly payFrom = signal<string | null>(null);
  /** A line of the page's own, in red, under the buttons: why Pay did not open its box. What became of a send is the service's to keep (store.refusal). */
  protected readonly note = signal<string | null>(null);
  /** The reads counted, so an answer for a site that the page has left is dropped. */
  private reads = 0;

  /** The pay button that the address names, as the site has it now; null for the open Pay, and for a button that is not there. */
  protected readonly button = computed((): SitePayButton | null => {
    const id = this.buttonId();
    return id === undefined ? null : (this.site()?.payButtons?.find((b) => b.buttonId === id) ?? null);
  });

  /** True for a quantity that is a whole number from 1 to PAY_QUANTITY_MAX. */
  protected readonly quantityOk = computed(() => {
    const q = this.quantity();
    return typeof q === 'number' && Number.isInteger(q) && q >= 1 && q <= PAY_QUANTITY_MAX;
  });

  /** Why nobody can pay here with this page as it stands, as a sentence; null when the form can show. */
  protected readonly blocked = computed((): string | null => {
    const site = this.site();
    const words = this.t().pay;
    if (site === null) return null;
    if (site.anopodId === this.session.anopodId()) return words.ownSite;
    if (!site.active) return words.notActive;
    if (!site.payTo) return words.noAccount;
    if (this.buttonId() !== undefined && this.button() === null) return words.buttonGone;
    return null;
  });

  /** The payment as the form holds it, or null while the form does not hold one that can be sent: a quantity that is no whole number from 1 to 99, or an amount that is none. */
  protected readonly order = computed((): Order | null => {
    const button = this.button();
    if (button !== null) {
      if (!this.quantityOk()) return null;
      const quantity = this.quantity() as number;
      return { button, quantity, what: button.what, amount: BigInt(button.amount) * BigInt(quantity) };
    }
    if (this.buttonId() !== undefined) return null;
    const amount = anosToMillionths(this.amountText());
    return amount === null || amount > MAX_AMOUNT ? null : { button: null, quantity: 1, what: this.what().trim(), amount };
  });

  /** The pod's spending accounts whose keys open: only a spending account sends a plain transfer. */
  protected readonly spending = computed(() => this.balances.usableAccounts().filter((a) => a.accountType === 'spending'));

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

  /** The account that pays: the one the person picked, else the first that can pay the order, else the first. Null with no spending account. */
  protected readonly account = computed(() => {
    const list = this.accounts();
    const picked = list.find((a) => a.accountId === this.payFrom());
    if (picked) return picked;
    const amount = this.order()?.amount ?? 0n;
    return list.find((a) => a.blocked === null && a.available !== null && a.available >= amount) ?? list[0] ?? null;
  });

  /** What keeps the picked account from paying the order: Pay is off and a line says why. Null when it can pay. */
  protected readonly hindrance = computed((): Hindrance => {
    const order = this.order();
    const account = this.account();
    if (order === null || account === null) return null;
    if (account.blocked !== null) return account.blocked;
    return account.available === null ? 'notRead' : account.available < order.amount ? 'notEnough' : null;
  });

  /** How the last wait ended, in the page's words: green for a payment that is complete or written, red for one that was not written or whose end the wallet did not see. */
  private endWords(): { mine: boolean; ok: boolean; text: string } | null {
    const outcome = this.store.outcome();
    const site = this.site();
    const words = this.t().pay;
    if (outcome === null || site === null) return null;
    const mine = outcome.siteId === site.anopodId;
    if (outcome.kind === 'complete') return { mine, ok: true, text: words.paid(this.anos(outcome.amount), outcome.siteName) };
    return { mine, ok: outcome.kind === 'notConfirmed', text: mine ? words[outcome.kind] : words.elsewhere(outcome.siteName, words[outcome.kind]) };
  }

  /** The end of the last wait when it was a payment to the business on this screen, which stands in the place of the form; null otherwise, while the site is not on the screen, and while a payment waits or is being sent, whose lines stand there then. The business is told apart by the site's own id as the masterpod answers it, not by the address's text. */
  protected readonly ended = computed((): { ok: boolean; text: string } | null => {
    const end = this.endWords();
    return end !== null && end.mine && this.waiting() === null && !this.store.sending() ? end : null;
  });

  /** The end of the last wait when it was a payment to ANOTHER business: one line above this business's form, which names the business that was paid. Null while a payment waits or is being sent. */
  protected readonly elsewhere = computed((): { ok: boolean; text: string } | null => {
    const end = this.endWords();
    return end !== null && !end.mine && this.waiting() === null && !this.store.sending() ? end : null;
  });

  /** The id of the send whose short line this screen draws as another business's. The service marks such a line as said once it stands, and this keeps it standing on this screen until the screen's address changes. */
  private readonly saidHere = signal<string | null>(null);

  /** The sentence of a send that did not turn into a wait, as the service keeps it. On another business's screen it says only that the payment to that business did not go through: the sentence itself may say what to press, and Pay on this screen pays this business; and it says so on one such screen alone. Null while the site is not on the screen. */
  protected readonly refused = computed((): string | null => {
    const refusal = this.store.refusal();
    const site = this.site();
    if (refusal === null || site === null) return null;
    if (refusal.siteId === site.anopodId) return refusal.text;
    return !refusal.elsewhere || this.saidHere() === refusal.transactionId ? this.t().pay.failedElsewhere(refusal.siteName) : null;
  });

  /** True when the sentence of a send that stands at the top is the reason why nobody can pay here now, with "Nothing was sent." behind it: the page's own line of that reason is then left out, so that the reason stands once. */
  protected readonly refusedSaysWhy = computed((): boolean => {
    const refusal = this.store.refusal();
    const site = this.site();
    const why = this.blocked();
    return refusal !== null && site !== null && why !== null && refusal.siteId === site.anopodId && refusal.text === this.t().pay.nothingSent(why);
  });

  constructor() {
    // The site is read when the page opens and again when the address names another site or another button. An end of a wait, and the sentence of a send that came to nothing, that a payment screen has drawn before are gone then: the person came for a new payment.
    effect(() => {
      this.anopodId();
      this.buttonId();
      untracked(() => {
        if (this.store.outcome()?.shown) this.store.outcome.set(null);
        if (this.store.refusal()?.shown) this.store.refusal.set(null);
        this.saidHere.set(null);
        this.site.set(null);
        this.notFound.set(false);
        this.note.set(null);
        this.emptyForm();
        void this.load();
      });
    });
    // What stands on the screen is marked as drawn: an end and a send's sentence, each once it is drawn, which needs the site on the screen and, for an end, that no payment waits or is being sent.
    effect(() => {
      const end = this.ended() !== null || this.elsewhere() !== null;
      const told = this.refused() !== null;
      untracked(() => {
        const outcome = this.store.outcome();
        if (end && outcome !== null && !outcome.shown) this.store.outcome.set({ ...outcome, shown: true });
        const refusal = this.store.refusal();
        if (!told || refusal === null) return;
        if (refusal.siteId === this.site()?.anopodId) {
          if (!refusal.shown) this.store.refusal.set({ ...refusal, shown: true });
        } else if (!refusal.elsewhere) {
          this.saidHere.set(refusal.transactionId);
          this.store.refusal.set({ ...refusal, elsewhere: true });
        }
      });
    });
  }

  /** The form as it is when the page opens: one of a pay button's thing, no words and no amount. */
  private emptyForm(): void {
    this.quantity.set(1);
    this.what.set('');
    this.amountText.set('');
  }

  /** "Make another payment", under the end of a wait: the end goes, and the form is there again, empty, on a fresh read of the site. */
  protected again(): void {
    this.store.outcome.set(null);
    this.store.refusal.set(null);
    this.note.set(null);
    this.emptyForm();
    void this.load();
  }

  /** An amount in millionths as "3 anos". */
  protected anos(millionths: string | bigint): string {
    return this.t().common.anos(millionthsToAnos(millionths));
  }

  /** Refresh, and Retry after a read of the site that failed: the site and the balances read again. */
  protected refresh(): Promise<SiteItem | null> {
    this.note.set(null);
    return this.load();
  }

  /**
   * The accounts from the masterpod into the session, then together the
   * site and the balances. A read that fails shows in red and leaves what
   * the page had. Returns the site as the masterpod answered it now, or
   * null when that read failed or there is no such business's site.
   */
  private async load(): Promise<SiteItem | null> {
    const read = ++this.reads;
    const anopodId = this.anopodId();
    this.busy.set(true);
    this.readError.set(null);
    try {
      const listed = await this.masterpod.listAnosAccounts(true);
      if (read !== this.reads) return null;
      if (listed.ok) this.session.accounts.set(listed.body.accounts);
      this.accountsError.set(listed.ok ? null : `/list-anos-accounts: ${reasonOf(listed)}`);
      const [answer] = await Promise.all([this.masterpod.getSite(anopodId), this.freshBalances()]);
      if (read !== this.reads) return null;
      if (answer.ok && answer.body.site.kind !== 'personal') {
        const site = answer.body.site as SiteItem;
        this.site.set(site);
        this.notFound.set(false);
        return site;
      }
      if (answer.ok || answer.status === 404 || answer.status === 400) {
        // No business has a site under this id: no pod at all, a business that never paid, or a person's site, which nobody pays on.
        this.site.set(null);
        this.notFound.set(true);
        return null;
      }
      this.readError.set(reasonOf(answer));
      return null;
    } catch (err) {
      if (read === this.reads) this.readError.set(err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      if (read === this.reads) this.busy.set(false);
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
   * holds at this moment: the site, with the account that receives and
   * the pay buttons, and the balances. The box opens only when that read
   * went through, the site can still be paid on, a pay button still has
   * the words and the amount that the form showed, the form still holds
   * what it held when Pay was pressed, and the picked account can still
   * pay; otherwise the page shows why, or, when the person typed on
   * meanwhile, says to press Pay again. Nothing is sent until Pay is
   * pressed in the box and the passkey has answered for the transfer
   * that was built. Then, in this order: a signing server adds its
   * signatures; the masterpod is told (/start-site-payment) and answers
   * ready; the transfer goes to a validator. A validator that refuses
   * the transfer may hold it all the same, from a first copy of the
   * request that the browser sent twice: so the account's lists are read
   * once before the page says that nothing left the account. Nothing
   * happens while a box is open, a payment is being sent or one waits.
   */
  protected async askPay(): Promise<void> {
    const wanted = this.order();
    const from = this.account();
    if (!wanted || !from || this.busy() || this.store.sending() || this.waiting() || this.dialog.openDialogs.length > 0) return;
    const accountId = from.accountId;
    this.payFrom.set(accountId);
    this.note.set(null);
    // The sentence of an earlier send has been read on this screen: a new try takes it away. The end of a wait stays until the screen has drawn it; a new wait takes its place.
    if (this.store.refusal()?.shown) this.store.refusal.set(null);
    const words = this.t();
    const fresh = await this.load();
    if (!fresh || !fresh.payTo || this.blocked() !== null || this.store.sending() || this.waiting()) return;
    const payTo = fresh.payTo;
    if (wanted.button !== null) {
      const now = this.button();
      if (now === null || now.amount !== wanted.button.amount || now.what !== wanted.button.what) {
        this.note.set(words.pay.buttonChanged);
        return;
      }
    }
    // What the person typed while the read ran is not what Pay was pressed for: the next press takes it, and a line says so.
    const held = this.order();
    if (!held || held.amount !== wanted.amount || held.quantity !== wanted.quantity || held.what !== wanted.what) {
      this.note.set(words.pay.pressAgain);
      return;
    }
    if (this.account()?.accountId !== accountId || this.hindrance() !== null || this.dialog.openDialogs.length > 0) return;
    const name = accountNames(this.session.accounts(), words.accountKinds).get(accountId);
    const short = shortId(accountId).replace('…', `…${WORD_JOINER}`);
    const amount = this.anos(wanted.amount);
    const forWords = wanted.button !== null ? words.pay.times(wanted.quantity, wanted.what) : wanted.what;
    // What the box waits for: pair one and the account's latest transaction id.
    let read = null as { pairOne: PairOne; previous: string } | null;
    const ready = (async () => {
      const pairOne = await this.pairOne(accountId);
      const latest = await this.anosApi.getAccount(pairOne, accountId, true);
      if (!latest.ok || !latest.body.latestTransactionId) throw new Error(words.common.noLatest);
      read = { pairOne, previous: latest.body.latestTransactionId };
    })();
    let made = null as { transfer: AnosTransferTransaction; passkey: SigningPasskey } | null;
    const confirmed = await askConfirm(this.dialog, {
      title: words.pay.confirmTitle(amount),
      lines: [
        { label: words.common.to, value: fresh.name },
        ...(forWords ? [{ label: words.pay.forLabel, value: forWords }] : []),
        { label: words.common.from, value: name ? `${name} · ${short}` : short },
        { label: words.pay.payAs, value: `${this.session.firstName()} ${this.session.lastName()}`.trim() || this.session.username() },
      ],
      notes: [words.pay.seen, words.pay.confirmNote, words.passkeyCheck.note],
      confirmLabel: words.license.payWord,
      passkey: true,
      ready,
      approve: async () => {
        if (!read) throw new Error(words.common.noLatest);
        const transfer = this.crypto.buildAnosTransferTransaction(read.pairOne, accountId, read.previous, payTo, wanted.amount, 'anosTransfer', new Date());
        made = { transfer, passkey: await askSigningPasskey({ crypto: this.crypto, passkey: this.passkey, session: this.session }, words, [transfer.payload]) };
      },
    });
    if (!confirmed || !made) return;
    const { transfer, passkey } = made;
    const payment = { transactionId: transfer.payload.transactionId, accountId, siteId: fresh.anopodId, siteName: fresh.name, amount: wanted.amount.toString() };
    this.store.sending.set(true);
    try {
      const signed = await this.signing.sign(transfer, accountId, passkey);
      // The masterpod first: it writes the payment down, where the business sees it, and only on its "ready" is anything sent to a validator. A pay button goes with the words that the box showed: the masterpod refuses a button whose words the business changed meanwhile.
      const started = await this.masterpod.startSitePayment({
        anopodIdTo: fresh.anopodId,
        transactionId: payment.transactionId,
        accountId,
        accountIdTo: payTo,
        amount: payment.amount,
        ...(wanted.button !== null ? { buttonId: wanted.button.buttonId, quantity: wanted.quantity, what: wanted.what } : wanted.what ? { what: wanted.what } : {}),
      });
      if (!started.ok || started.body.ready !== true) {
        const refusal = this.startRefusal(started);
        await this.load();
        // When the fresh read says why nobody can pay here now, that sentence is the reason, with the word that nothing was sent; a refusal's own sentence may tell the person to press Pay again, which they then cannot.
        const blocked = this.blocked();
        this.store.tell(payment, blocked !== null ? words.pay.nothingSent(blocked) : refusal);
        return;
      }
      const res = await this.anosApi.anosTransfer(signed);
      if (res.ok) {
        this.store.begin(payment, true);
      } else if (noAnswer(res) || res.status >= 500) {
        // No answer, or a validator's own failure: it may have taken the transfer all the same, so it is waited for.
        this.store.begin(payment, false);
      } else {
        // A refusal. The validator may hold the transfer all the same, from a first copy of this request: one read of the account's lists says so.
        const where = await this.store.find(payment);
        if (where === 'held') this.store.begin(payment, true);
        else if (where === 'unknown') this.store.begin(payment, false);
        else this.store.tell(payment, words.pay.refused(reasonOf(res)));
      }
      if (this.waiting() !== null) this.emptyForm();
    } catch (err) {
      // What a send that came to nothing says is kept in the service, not in this page: the person may have left this screen meanwhile, and the screen that is open then draws it.
      this.store.tell(payment, err instanceof Error ? err.message : String(err));
    } finally {
      this.store.sending.set(false);
    }
  }

  /** The masterpod's refusal of a payment's start, in the wallet's own words where the reason is a known one; any other shows as it came. Nothing was sent to a validator. */
  private startRefusal(res: ApiResponse<unknown>): string {
    const words = this.t().pay;
    // No answer, also after the call's own time limit: the masterpod may have written the payment down all the same, so the sentence does not say that it was not started.
    if (noAnswer(res)) return words.startUnanswered;
    switch (refusalOf(res)) {
      case 'business not active':
        return words.notActive;
      case 'pay account changed':
        return words.accountChanged;
      case 'pay button changed':
        return words.buttonChanged;
      case 'too many payments this hour':
        return words.tooMany;
      case 'your own site':
        return words.ownSite;
      case 'site not found':
        return words.notFound;
      default:
        return words.notStarted(reasonOf(res));
    }
  }
}
