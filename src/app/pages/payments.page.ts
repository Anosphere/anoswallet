import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { accountNames } from '../account-names';
import { anosToMillionths, millionthsToAnos } from '../amounts';
import { AvatarComponent } from '../components/avatar.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { CopyButtonComponent } from '../components/copy-button.component';
import { PAY_BUTTONS_MAX, PAY_QUANTITY_MAX, PAY_WHAT_MAX_CHARS, SITE_PAYMENTS_PAGE } from '../constants';
import { BalancesService } from '../services/balances.service';
import { LanguageService } from '../services/language.service';
import { ApiResponse, reasonOf } from '../services/log.service';
import { MasterpodApiService, SitePayButton, SitePaymentItem } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { shortId } from '../short-id';
import { refusalOf } from '../sites';

/** The largest amount of a pay button, in millionths of an anos: PAY_QUANTITY_MAX of it still fit one transfer. The masterpod's limit (its spec, section 45). */
const BUTTON_MAX_AMOUNT = (2n ** 63n - 1n) / BigInt(PAY_QUANTITY_MAX);

/**
 * A business pod's Payments page (wallet spec 21; masterpod spec 45), at
 * /payments, reached from the menu's entry Payments, right after License,
 * from the business's own site and from the notification of a payment.
 * It is no page for a personal anoPod.
 *
 * People pay a business on its site, with anos. This page is where the
 * business sets that up and sees who paid. Three parts, all from one
 * answer of the masterpod, /list-site-payments, which the page asks for
 * when it opens and by Refresh; nothing is read on a timer. Refresh
 * stands at the top, where the bar moves and a read that failed shows.
 *
 * The account that receives. The business picks one of its own accounts
 * that are on the ledger, of any type; until it has, nobody can pay on
 * its site. "No account" takes the pick away.
 *
 * The pay buttons. Each is what a payment is for, in a few words, and
 * what one of it costs. They stand on the business's site, where a person
 * taps one and picks how many. The business makes, changes and deletes
 * them here, up to PAY_BUTTONS_MAX; while its license is not paid it can
 * only delete.
 *
 * The payments, the newest first, SITE_PAYMENTS_PAGE at a time: who paid,
 * with picture, name and username, what for and how many, the amount,
 * when, the id of the payment's transfer, and where the payment stands.
 * A payment shows as "Processing" from the moment the payer's wallet has
 * told the masterpod, before any anos have moved, and as "Complete" once
 * the validators say that its transfer is written; the masterpod looks
 * for that by itself, so the page only has to be read again. A payment
 * that is not complete after ten minutes leaves the list. A complete
 * payment stands where it was completed and shows that moment, so one
 * that is completed late is the first of the list then. What the payer
 * typed with the open Pay shows once the payment is complete.
 *
 * A refusal is drawn where its button was pressed: the picker's under
 * the picker, a pay button's in that button's row, the new button's
 * under its form. A pay button that the masterpod no longer has, at a
 * Save, keeps its row, struck through, with no buttons and with the line
 * that says so, where the person pressed, until the masterpod's list of
 * the buttons comes anew: at the page's next read, or with the answer
 * of an Add, a Save or a Delete. The picker
 * always shows what the masterpod holds: a pick that was refused goes
 * back to the one before.
 *
 * A payment that is processing shows when it began, with the word for
 * it; a complete one shows when it was completed.
 */
@Component({
  selector: 'app-payments-page',
  imports: [FormsModule, RouterLink, MatCardModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatProgressBarModule, AvatarComponent, CopyButtonComponent],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().payments.title }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        <p>{{ t().payments.what }}</p>
        <p><button mat-stroked-button type="button" (click)="load()" [disabled]="busy()">{{ t().common.refresh }}</button></p>
        @if (busy()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (readError(); as text) {
          <p class="error">{{ text }}</p>
        }
        @if (loaded()) {
          @if (!active()) {
            <p class="inactive">{{ t().payments.notActive }}</p>
            <p><a mat-stroked-button routerLink="/license">{{ t().sites.toLicense }}</a></p>
          }

          <h3>{{ t().payments.accountTitle }}</h3>
          <p class="muted">{{ t().payments.accountWhat }}</p>
          <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
            <mat-label>{{ t().payments.arriveIn }}</mat-label>
            <mat-select [value]="picked()" (valueChange)="pick($event)" [disabled]="busy()">
              <mat-option [value]="null">{{ t().payments.noAccount }}</mat-option>
              @for (a of accounts(); track a.accountId) {
                <mat-option [value]="a.accountId">{{ a.words }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          @if (payTo() === null) {
            <p class="muted">{{ t().payments.noAccountYet }}</p>
          }
          @if (accountError(); as text) {
            <p class="error">{{ text }}</p>
          }

          <h3>{{ t().payments.buttonsTitle }}</h3>
          <p class="muted">{{ t().payments.buttonsWhat }}</p>
          @for (b of buttons(); track b.buttonId) {
            <div class="button" [class.gone]="gone().has(b.buttonId)">
              @if (editing() === b.buttonId) {
                <div class="form">
                  <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
                    <mat-label>{{ t().payments.whatLabel }}</mat-label>
                    <input matInput name="editWhat" [maxlength]="whatMax" [ngModel]="editWhat()" (ngModelChange)="editWhat.set($event)" />
                  </mat-form-field>
                  <mat-form-field appearance="outline" class="narrow" subscriptSizing="dynamic">
                    <mat-label>{{ t().payments.amountLabel }}</mat-label>
                    <input matInput inputmode="decimal" name="editAmount" [ngModel]="editAmount()" (ngModelChange)="editAmount.set($event)" />
                  </mat-form-field>
                </div>
                @if (editAmount().trim() !== '' && !amountOk(editAmount())) {
                  <p class="error">{{ t().pay.amountRule }}</p>
                }
                <div class="buttons">
                  <button mat-flat-button type="button" (click)="saveEdit(b)" [disabled]="busy() || !canSave(editWhat(), editAmount())">{{ t().common.save }}</button>
                  <button mat-button type="button" (click)="editing.set(null)" [disabled]="busy()">{{ t().common.cancel }}</button>
                </div>
              } @else {
                <div class="line">
                  <span class="words">{{ b.what }}</span>
                  <span class="amount">{{ anos(b.amount) }}</span>
                </div>
                @if (!gone().has(b.buttonId)) {
                  <div class="buttons">
                    @if (active()) {
                      <button mat-button type="button" (click)="startEdit(b)" [disabled]="busy()">{{ t().site.edit }}</button>
                    }
                    <button mat-button type="button" (click)="remove(b)" [disabled]="busy()">{{ t().site.delete }}</button>
                  </div>
                }
              }
              @if (gone().has(b.buttonId)) {
                <p class="error">{{ t().payments.buttonGone }}</p>
              } @else if (buttonError(); as e) {
                @if (e.at === b.buttonId) {
                  <p class="error">{{ e.text }}</p>
                }
              }
            </div>
          } @empty {
            <p class="muted">{{ t().payments.noButtons }}</p>
          }
          @if (!active()) {
            <p class="muted">{{ t().payments.buttonsNotActive }}</p>
          } @else if (standing() >= buttonsMax) {
            <p class="muted">{{ t().payments.buttonsFull(buttonsMax) }}</p>
          } @else {
            <div class="form">
              <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
                <mat-label>{{ t().payments.whatLabel }}</mat-label>
                <input matInput name="newWhat" [maxlength]="whatMax" [ngModel]="newWhat()" (ngModelChange)="newWhat.set($event)" />
              </mat-form-field>
              <mat-form-field appearance="outline" class="narrow" subscriptSizing="dynamic">
                <mat-label>{{ t().payments.amountLabel }}</mat-label>
                <input matInput inputmode="decimal" name="newAmount" [ngModel]="newAmount()" (ngModelChange)="newAmount.set($event)" />
              </mat-form-field>
            </div>
            @if (newAmount().trim() !== '' && !amountOk(newAmount())) {
              <p class="error">{{ t().pay.amountRule }}</p>
            }
            <p><button mat-stroked-button type="button" (click)="add()" [disabled]="busy() || !canSave(newWhat(), newAmount())">{{ t().payments.addButton }}</button></p>
          }
          @if (newButtonError(); as text) {
            <p class="error">{{ text }}</p>
          }

          <h3>{{ t().payments.listTitle }}</h3>
          <p class="muted">{{ t().payments.listWhat }}</p>
          @for (p of payments(); track p.transactionId) {
            <div class="payment" [class.processing]="p.state === 'processing'">
              <app-avatar [anopodId]="p.from.anopodId" [username]="p.from.username" [size]="40" />
              <div class="texts">
                <div class="who">{{ p.from.firstName }} {{ p.from.lastName }} <code>{{ p.from.username }}</code></div>
                @if (forWords(p); as words) {
                  <div class="for">{{ words }}</div>
                }
                <div class="meta">{{ p.completedAt ? lang.dateTime(p.completedAt) : t().payments.began(lang.dateTime(p.createdAt)) }}</div>
                <div class="meta"><code>{{ short(p.transactionId) }}</code> <app-copy-button [text]="p.transactionId" [label]="t().common.copyTransactionId" /></div>
              </div>
              <div class="money">
                <div class="amount">{{ anos(p.amount) }}</div>
                <div class="state" [class.done]="p.state === 'complete'">{{ p.state === 'complete' ? t().payments.complete : t().payments.processing }}</div>
              </div>
            </div>
          } @empty {
            <p class="muted">{{ t().payments.none }}</p>
          }
          @if (more()) {
            <p><button mat-button type="button" (click)="loadOlder()" [disabled]="busy()">{{ t().site.showOlder }}</button></p>
          }
          @if (listError(); as text) {
            <p class="error">{{ text }}</p>
          }
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    p { max-width: 640px; }
    h3 { margin: 20px 0 4px; }
    .inactive { padding: 8px 12px; border-radius: 8px; background: var(--mat-sys-error-container); color: var(--mat-sys-on-error-container); }
    mat-form-field { display: block; }
    .form { display: flex; gap: 8px; align-items: flex-start; flex-wrap: wrap; margin-top: 8px; }
    /* 280 px at the least, or the form's whole width where the form is narrower, as the License page's form has it. */
    .wide { min-width: min(280px, 100%); flex: 1; max-width: 420px; }
    /* Wide enough for its label, "What one costs, in anos", at a phone's width. */
    .narrow { width: 240px; max-width: 100%; }
    .button { border-top: 1px solid var(--mat-sys-outline-variant); padding: 8px 0 0; max-width: 640px; }
    .line { display: flex; gap: 16px; align-items: baseline; justify-content: space-between; }
    .gone .line { text-decoration: line-through; color: var(--mat-sys-on-surface-variant); padding-bottom: 8px; }
    .words { min-width: 0; overflow-wrap: anywhere; }
    .amount { flex: none; white-space: nowrap; font-weight: 500; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 4px 0 8px; }
    /* On a narrow screen the amount and the state go under the texts, to the right, so that the payer's name keeps its room. */
    .payment { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: flex-start; border-top: 1px solid var(--mat-sys-outline-variant); padding: 10px 0; max-width: 640px; }
    .texts { flex: 1 1 180px; min-width: 0; }
    .who { font-weight: 500; overflow-wrap: anywhere; }
    .who code { font-weight: 400; color: var(--mat-sys-on-surface-variant); }
    .for { overflow-wrap: anywhere; }
    .meta { font-size: 12px; color: var(--mat-sys-on-surface-variant); overflow-wrap: anywhere; }
    .money { flex: none; margin-left: auto; text-align: right; }
    .state { font-size: 12px; color: var(--mat-sys-error); }
    .state.done { color: var(--mat-sys-primary); }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class PaymentsPage {
  private readonly session = inject(SessionService);
  private readonly masterpod = inject(MasterpodApiService);
  private readonly balances = inject(BalancesService);
  private readonly dialog = inject(MatDialog);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  protected readonly whatMax = PAY_WHAT_MAX_CHARS;
  protected readonly buttonsMax = PAY_BUTTONS_MAX;

  /** A first answer of the masterpod has come, so the three parts may show. */
  protected readonly loaded = signal(false);
  /** The account the business is paid into, as the masterpod last answered it; null for none. */
  protected readonly payTo = signal<string | null>(null);
  /** What the picker shows: `payTo`, but for the moment in which a new pick is on its way to the masterpod. A pick that is refused, or that gets no answer, goes back to `payTo`, so the picker never shows an account that the masterpod does not hold. */
  protected readonly picked = signal<string | null>(null);
  /** The business's pay buttons, in the order they were made. */
  protected readonly buttons = signal<SitePayButton[]>([]);
  /** The payments on the screen, the newest first. */
  protected readonly payments = signal<SitePaymentItem[]>([]);
  /** The last read of payments came back full, so older ones may be there. */
  protected readonly more = signal(false);
  /** A read or a button's call is on its way: the page's buttons wait, and the bar moves. */
  protected readonly busy = signal(false);
  /** Why the page's read failed; the picker's refusal; a pay button's refusal, with the id of the button whose row it is drawn in, or "new" for the form of a new one; and why Show older failed. */
  protected readonly readError = signal<string | null>(null);
  protected readonly accountError = signal<string | null>(null);
  protected readonly buttonError = signal<{ at: string; text: string } | null>(null);
  protected readonly listError = signal<string | null>(null);

  /** The new pay button, as the form holds it. */
  protected readonly newWhat = signal('');
  protected readonly newAmount = signal('');
  /** The pay button that is being changed, by its id, and what its two boxes hold. */
  protected readonly editing = signal<string | null>(null);
  protected readonly editWhat = signal('');
  protected readonly editAmount = signal('');

  /** Whether the business's license is paid at this moment, from the status that the shell reads. */
  protected readonly active = computed(() => this.session.business()?.active === true);

  /** The accounts the business can be paid into, as the picker shows them: its own accounts that are on the ledger, of any type, by name. An account that is picked and not among them, because its balance could not be read just now, stands in the list too, by its name, or by its short id when the session has no name for it, so the picker shows what is picked. */
  protected readonly accounts = computed(() => {
    const names = accountNames(this.session.accounts(), this.t().accountKinds);
    const entries = this.balances.byAccount();
    const list = this.session
      .accounts()
      .filter((a) => entries[a.accountId]?.landed)
      .map((a) => ({ accountId: a.accountId, words: names.get(a.accountId) ?? shortId(a.accountId) }));
    const picked = this.payTo();
    if (picked !== null && !list.some((a) => a.accountId === picked)) list.push({ accountId: picked, words: names.get(picked) ?? shortId(picked) });
    return list;
  });

  /** The new button's own refusal, drawn under its form. */
  protected readonly newButtonError = computed((): string | null => {
    const error = this.buttonError();
    return error !== null && error.at === 'new' ? error.text : null;
  });

  /** The pay buttons that the masterpod no longer has, as a Save found out: each keeps its row, struck through, with no buttons and with the line that says so, where the person pressed, until the masterpod's list of the buttons comes anew. */
  protected readonly gone = signal<ReadonlySet<string>>(new Set());

  /** How many pay buttons the business has: the rows of the list but for the ones that are gone. */
  protected readonly standing = computed(() => this.buttons().filter((b) => !this.gone().has(b.buttonId)).length);

  constructor() {
    void this.load();
  }

  /** An amount in millionths as "3 anos". */
  protected anos(millionths: string | bigint): string {
    return this.t().common.anos(millionthsToAnos(millionths));
  }

  /** The id of a payment's transfer in short form. */
  protected short(id: string): string {
    return shortId(id);
  }

  /** What a payment is for, as its row says it: "2 × Noodle soup" for a pay button, the payer's own words for the open Pay, and nothing when there are none or they are not handed out yet. */
  protected forWords(payment: SitePaymentItem): string | null {
    if (payment.what === null) return null;
    return payment.byButton ? this.t().pay.times(payment.quantity, payment.what) : payment.what;
  }

  /** True for what a pay button can cost: an amount above zero of which PAY_QUANTITY_MAX still fit one transfer. */
  protected amountOk(amount: string): boolean {
    const millionths = anosToMillionths(amount);
    return millionths !== null && millionths <= BUTTON_MAX_AMOUNT;
  }

  /** True for a pay button that can be saved: words that are not blank, and an amount that a button can cost. */
  protected canSave(what: string, amount: string): boolean {
    return what.trim() !== '' && this.amountOk(amount);
  }

  /** The balances read anew. A read of them that is already running is waited for first, for five seconds at the most, because the balances' own refresh returns at once while one runs, and the picker wants a read that began after the page's own start. */
  private async freshBalances(): Promise<void> {
    for (let tries = 0; tries < 50 && this.balances.busy(); tries += 1) await new Promise((done) => setTimeout(done, 100));
    await this.balances.refresh(true);
  }

  /**
   * Everything of the page read again: the accounts from the masterpod
   * into the session and their balances, so that the picker knows which
   * accounts are on the ledger, and the masterpod's answer of
   * /list-site-payments with the first SITE_PAYMENTS_PAGE payments. When
   * the page opens and by Refresh.
   */
  protected async load(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.readError.set(null);
    this.accountError.set(null);
    this.buttonError.set(null);
    this.listError.set(null);
    try {
      const listed = await this.masterpod.listAnosAccounts(true);
      if (listed.ok) this.session.accounts.set(listed.body.accounts);
      const [answer] = await Promise.all([this.masterpod.listSitePayments({ limit: SITE_PAYMENTS_PAGE }), this.freshBalances()]);
      if (!answer.ok) {
        this.readError.set(`/list-site-payments: ${reasonOf(answer)}`);
        return;
      }
      this.payTo.set(answer.body.payTo);
      this.picked.set(answer.body.payTo);
      this.gone.set(new Set());
      this.buttons.set(answer.body.buttons);
      this.payments.set(answer.body.payments);
      this.more.set(answer.body.payments.length >= SITE_PAYMENTS_PAGE);
      this.editing.update((id) => (id !== null && answer.body.buttons.some((b) => b.buttonId === id) ? id : null));
      this.loaded.set(true);
    } catch (err) {
      this.readError.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** Show older: the next SITE_PAYMENTS_PAGE payments below the oldest one on the screen, added under it. */
  protected async loadOlder(): Promise<void> {
    const before = this.payments().at(-1)?.seq;
    if (this.busy() || before === undefined) return;
    this.busy.set(true);
    this.listError.set(null);
    try {
      const answer = await this.masterpod.listSitePayments({ before, limit: SITE_PAYMENTS_PAGE });
      if (!answer.ok) {
        this.listError.set(reasonOf(answer));
        return;
      }
      const shown = new Set(this.payments().map((p) => p.transactionId));
      this.payments.update((list) => [...list, ...answer.body.payments.filter((p) => !shown.has(p.transactionId))]);
      this.more.set(answer.body.payments.length >= SITE_PAYMENTS_PAGE);
    } catch (err) {
      this.listError.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** One button's call: the page's buttons wait while it runs. A refusal shows as its sentence where `fail` puts it. */
  private async act(fail: (text: string) => void, call: () => Promise<ApiResponse<unknown>>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.accountError.set(null);
    this.buttonError.set(null);
    try {
      const res = await call();
      if (!res.ok) fail(this.refusal(res));
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** A refusal in the wallet's own words where the reason is a known one; any other shows as it came. */
  private refusal(res: ApiResponse<unknown>): string {
    const words = this.t().payments;
    switch (refusalOf(res)) {
      case 'license not paid':
        return words.buttonsNotActive;
      case 'pay button limit reached':
        return words.buttonsFull(PAY_BUTTONS_MAX);
      case 'pay button not found':
        return words.buttonGone;
      case 'account not found':
        return words.accountGone;
      default:
        return reasonOf(res);
    }
  }

  /** The picker's choice: the account the business is paid into from now on, or none. The picker shows the choice while it is on its way, and afterwards what the masterpod holds: the choice, or, when it was refused or got no answer, the account of before. */
  protected async pick(accountId: string | null): Promise<void> {
    this.picked.set(accountId);
    await this.act(
      (text) => this.accountError.set(text),
      async () => {
        const res = await this.masterpod.setSitePayAccount(accountId);
        if (res.ok) this.payTo.set(res.body.payTo);
        return res;
      },
    );
    this.picked.set(this.payTo());
  }

  /** Add: the new pay button, with its words as typed, the blanks at both ends taken off, and its amount in millionths. A good answer empties the form. */
  protected add(): Promise<void> {
    const amount = anosToMillionths(this.newAmount());
    const what = this.newWhat().trim();
    if (amount === null || what === '') return Promise.resolve();
    return this.act(
      (text) => this.buttonError.set({ at: 'new', text }),
      async () => {
        const res = await this.masterpod.createSitePayButton(what, amount.toString());
        if (res.ok) {
          this.buttons.set(res.body.buttons);
          this.newWhat.set('');
          this.newAmount.set('');
        }
        return res;
      },
    );
  }

  /** Edit on a pay button: its words and its amount go into two boxes in its place. */
  protected startEdit(button: SitePayButton): void {
    this.editWhat.set(button.what);
    this.editAmount.set(millionthsToAnos(button.amount));
    this.editing.set(button.buttonId);
    this.buttonError.set(null);
  }

  /** Save on a pay button that is being changed. A button that the masterpod no longer has keeps its row, struck through and with no buttons, until the masterpod's list of the buttons comes anew. */
  protected saveEdit(button: SitePayButton): Promise<void> {
    const amount = anosToMillionths(this.editAmount());
    const what = this.editWhat().trim();
    if (amount === null || what === '') return Promise.resolve();
    return this.act(
      (text) => this.buttonError.set({ at: button.buttonId, text }),
      async () => {
        const res = await this.masterpod.editSitePayButton(button.buttonId, what, amount.toString());
        if (res.ok) {
          this.buttons.set(res.body.buttons);
          this.editing.set(null);
        } else if (res.status === 404) {
          this.gone.update((ids) => new Set(ids).add(button.buttonId));
          this.editing.set(null);
        }
        return res;
      },
    );
  }

  /** Delete on a pay button: the confirmation box first, then /delete-site-pay-button. A button that is gone already leaves the list. */
  protected async remove(button: SitePayButton): Promise<void> {
    const words = this.t().payments;
    const yes = await askConfirm(this.dialog, { title: words.deleteTitle, lines: [], notes: [words.deleteText(button.what)], confirmLabel: this.t().site.delete, danger: true });
    if (!yes) return;
    await this.act(
      (text) => this.buttonError.set({ at: button.buttonId, text }),
      async () => {
        const res = await this.masterpod.deleteSitePayButton(button.buttonId);
        if (res.ok) this.buttons.set(res.body.buttons);
        else if (res.status === 404) this.buttons.update((list) => list.filter((b) => b.buttonId !== button.buttonId));
        return res.ok || res.status !== 404 ? res : { ...res, ok: true };
      },
    );
  }
}
