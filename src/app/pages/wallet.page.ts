import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { accountNames } from '../account-names';
import { millionthsToAnos } from '../amounts';
import { BalanceCardComponent } from '../components/balance-card.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { CopyButtonComponent } from '../components/copy-button.component';
import { ACCOUNT_POLL_MS } from '../constants';
import { AccountCreationService, CreationStepState } from '../services/account-creation.service';
import { AccountBalance, BalancesService } from '../services/balances.service';
import { ConfigService } from '../services/config.service';
import { ACCOUNT_TYPES, AccountType, CreateAccountTransaction } from '../services/crypto.service';
import { LanguageService } from '../services/language.service';
import { reasonOf } from '../services/log.service';
import { MasterpodApiService } from '../services/masterpod-api.service';
import { AnosAccountItem, SessionService } from '../services/session.service';
import { DepositError } from '../services/shares.service';
import { SpendingReminderService } from '../services/spending-reminder.service';
import { shortId } from '../short-id';

interface Step {
  label: string;
  state: 'todo' | CreationStepState;
}

/**
 * The wallet page (wallet spec 8.2, Wallet): the balance card on top
 * (balance-card.component over balances.service; until the Home screen's
 * change, wallet spec 18, Home showed the same card), then a
 * button to the Noted transactions page (2026-11-07); then the accounts
 * from /list-anos-accounts as cards, each named by its type
 * (account-names.ts), with its balance in large type once it is on the
 * ledger, what is available and held while something is held, its state
 * while it is not on the ledger, the id in short form with a copy button
 * (8.5) and Resubmit for a creation that never reached the validator; then
 * Open a new account: the box "Type", whose four entries are the account
 * types' full names ("Guarded account"), the buttons, the six-step
 * progress list and, as the last thing of the page, one line for each
 * account type that says what the type is for and how long a transfer
 * out of it waits, the two locks worded from the lock numbers of
 * /api/config. When the box of the spending account reminder sent the
 * person here to open an account (spending-reminder.service,
 * takeNewAccount), the page opens with "Guarded account" picked and
 * with this part brought onto the screen. The six steps run in
 * account-creation.service (since 2026-11-08 the steps run there, so the
 * recovery's finish opens accounts the same way; this page keeps the
 * stepper through the service's step callback). Create anos account, and
 * Retry, first ask in the confirmation box (2026-11-10, wallet spec 8.9),
 * and since 2026-11-19 the box's button asks for the passkey that opened
 * the session before any step runs (passkey-check.ts);
 * Resubmit does not, since it makes no new account. The balances are read
 * when the page opens and by Refresh, every account; every 5 seconds
 * while an account is not on the ledger yet or any anos are held or
 * pending, those accounts are read again, the ones not on the ledger yet
 * and the ones with anos held or pending, and every account once when one
 * of them changed (balances.service's poll, 2026-11-11). A lost account
 * (its keyBlob does not open under the key blob key: the keys went with
 * an old passkey, 2026-11-08) shows the lock-off icon and "Lost with the
 * old passkey" in place of the balance and, when /list-my-break-glass-moves
 * lists a move for it, the move's state under it (balances.service).
 */
@Component({
  selector: 'app-wallet-page',
  imports: [FormsModule, RouterLink, MatCardModule, MatButtonModule, MatListModule, MatIconModule, MatFormFieldModule, MatSelectModule, MatProgressBarModule, CopyButtonComponent, BalanceCardComponent],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().wallet.title }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        @if (listError(); as text) {
          <p class="error">{{ text }}</p>
        }
        <app-balance-card />
        <p><a mat-stroked-button routerLink="/wallet/notes"><mat-icon>sticky_note_2</mat-icon> {{ t().notes.pageTitle }}</a></p>

        <h3>{{ t().wallet.accountsTitle }}</h3>
        <div class="cards">
          @for (account of session.accounts(); track account.accountId) {
            <mat-card appearance="outlined" class="account">
              <a class="main" [routerLink]="['/wallet', account.accountId]">
                <span class="name">
                  <mat-icon>{{ account.accountType === 'vault' ? 'lock' : account.accountType === 'guarded' ? 'shield' : account.accountType === 'assisted' ? 'group' : 'account_balance_wallet' }}</mat-icon>
                  {{ names().get(account.accountId) }}
                </span>
                @if (balances.byAccount()[account.accountId]; as entry) {
                  @if (entry.lost) {
                    <span class="lost"><mat-icon>no_encryption</mat-icon> {{ t().wallet.lost }}</span>
                    @if (moveWords(account.accountId); as words) {
                      <span class="small muted">{{ words }}</span>
                    }
                  } @else if (entry.landed) {
                    <span class="balance">{{ balanceWords(entry) }}</span>
                    @if (heldWords(entry); as held) {
                      <span class="small muted">{{ held }}</span>
                    }
                    @if (entry.partial) {
                      <span class="small muted">{{ t().wallet.partial }}</span>
                    }
                  } @else if (!account.submittedAt) {
                    <span class="muted">{{ t().wallet.notSubmitted }}</span>
                  } @else if (entry.error === 'not landed yet') {
                    <span class="muted">{{ t().wallet.waitingForLedger }}</span>
                  } @else {
                    <span class="error">{{ entry.error }}</span>
                  }
                } @else {
                  <span class="muted">{{ t().common.reading }}</span>
                }
              </a>
              <div class="footer">
                <code>{{ shortId(account.accountId) }}</code>
                <app-copy-button [text]="account.accountId" [label]="t().common.copyAccountId" />
                @if (!account.submittedAt) {
                  <button mat-stroked-button type="button" (click)="resubmit(account)" [disabled]="busy()">{{ t().wallet.resubmit }}</button>
                }
              </div>
            </mat-card>
          } @empty {
            <p class="muted">{{ t().wallet.noAccounts }}</p>
          }
        </div>

        <h3 #openTitle>{{ t().wallet.openTitle }}</h3>
        <div class="row">
          <mat-form-field appearance="outline">
            <mat-label>{{ t().common.type }}</mat-label>
            <mat-select [value]="accountType()" (valueChange)="accountType.set($event)" [disabled]="busy()">
              @for (type of accountTypes; track type) {
                <mat-option [value]="type">{{ t().accountKinds[type] }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <button mat-flat-button type="button" (click)="askCreate()" [disabled]="busy()">{{ failedBeforeRegister() ? t().common.retry : t().wallet.createAccount }}</button>
          <button mat-button type="button" (click)="load()" [disabled]="busy()">{{ t().common.refresh }}</button>
        </div>
        @if (steps().length > 0) {
          <mat-list dense>
            @for (step of steps(); track step.label) {
              <mat-list-item>
                <mat-icon matListItemIcon>{{ icon(step.state) }}</mat-icon>
                <span matListItemTitle>{{ step.label }}</span>
              </mat-list-item>
            }
          </mat-list>
        }
        @if (busy()) {
          <mat-progress-bar mode="indeterminate"></mat-progress-bar>
        }
        @if (error(); as text) {
          <p class="error">{{ text }}</p>
        }
        @if (kindLines(); as lines) {
          <div class="kinds">
            @for (line of lines; track line.type) {
              <p><strong>{{ t().wallet.kindHead(t().accountKinds[line.type]) }}</strong> {{ line.words }}</p>
            }
          </div>
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; margin: 8px 0 16px; }
    .main { display: flex; flex-direction: column; gap: 4px; padding: 16px 16px 8px; color: inherit; text-decoration: none; }
    .name { display: flex; align-items: center; gap: 8px; font-weight: 500; }
    .balance { font-size: 28px; font-weight: 500; line-height: 1.2; margin-top: 4px; }
    .lost { display: flex; align-items: center; gap: 8px; margin-top: 4px; color: var(--mat-sys-on-surface-variant); }
    .small { font-size: 13px; }
    .footer { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; padding: 0 8px 8px 16px; }
    .footer code { flex: 1; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
    code { font-size: 12px; }
    h3 { scroll-margin-top: 8px; }
    .kinds { margin-top: 16px; color: var(--mat-sys-on-surface-variant); }
    .kinds p { margin: 0 0 8px; }
    .kinds strong { font-weight: 500; color: var(--mat-sys-on-surface); }
  `,
})
export class WalletPage {
  protected readonly session = inject(SessionService);
  protected readonly balances = inject(BalancesService);
  private readonly masterpod = inject(MasterpodApiService);
  private readonly creation = inject(AccountCreationService);
  private readonly dialog = inject(MatDialog);
  private readonly config = inject(ConfigService);
  private readonly reminder = inject(SpendingReminderService);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  /** The heading "Open a new account": the page is brought to it when the box of the spending account reminder sent the person here to open an account. */
  private readonly openTitle = viewChild<ElementRef<HTMLElement>>('openTitle');

  protected readonly accountTypes = ACCOUNT_TYPES;
  protected readonly millionthsToAnos = millionthsToAnos;
  protected readonly shortId = shortId;
  protected readonly accountType = signal<AccountType>('spending');
  protected readonly steps = signal<Step[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly listError = signal<string | null>(null);
  protected readonly failedBeforeRegister = signal(false);

  /** The accounts' names by id, "Spending account 1" and so on (account-names.ts). */
  protected readonly names = computed(() => accountNames(this.session.accounts(), this.t().accountKinds));

  /** The four lines under "Open a new account", one for each account type in the order of the box "Type": what the type is for and how long a transfer out of it waits. The two locks are worded from the lock numbers of the configuration, "7 days" and "30 days" on the network, so a line never names a time that the validators do not keep. Null until the configuration has the two numbers; the lines are not drawn then. */
  protected readonly kindLines = computed((): { type: AccountType; words: string }[] | null => {
    const c = this.config.config();
    const guarded = c?.guardedLockMinutes;
    const vault = c?.vaultLockMinutes;
    if (typeof guarded !== 'number' || typeof vault !== 'number') return null;
    const lines = this.t().wallet.kindLines;
    const words: Record<AccountType, string> = { spending: lines.spending, guarded: lines.guarded(this.t().minutes(guarded)), vault: lines.vault(this.t().minutes(vault)), assisted: lines.assisted };
    return ACCOUNT_TYPES.map((type) => ({ type, words: words[type] }));
  });

  constructor() {
    // The box of the spending account reminder sent the person here to open an account: "Guarded account" is picked, and once the page is drawn its part "Open a new account" is brought onto the screen. Asked once: a later opening of the page picks nothing and moves nothing.
    if (this.reminder.takeNewAccount()) {
      this.accountType.set('guarded');
      afterNextRender(() => this.openTitle()?.nativeElement.scrollIntoView());
    }
    void this.load();
    // Every 5 seconds while an account is not on the ledger yet or any anos
    // are held or pending, those accounts are read again: the ones that are
    // not on the ledger yet and the ones with anos held or pending, and every
    // account once when one of them changed (balances.service, poll;
    // 2026-11-11).
    const timer = setInterval(() => {
      if (this.balances.needsPoll() && !this.busy() && !this.balances.busy()) void this.balances.poll();
    }, ACCOUNT_POLL_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected icon(state: Step['state']): string {
    return { todo: 'radio_button_unchecked', doing: 'pending', done: 'check_circle', failed: 'error' }[state];
  }

  /** A landed account's balance, "125 anos". */
  protected balanceWords(entry: AccountBalance): string {
    return this.t().common.anos(millionthsToAnos(entry.balance ?? 0n));
  }

  /** The line under a lost account's card: the state of its break-glass move (balances.service, moveOf), with the new account's name once moved; null while no move is listed for it. */
  protected moveWords(accountId: string): string | null {
    const move = this.balances.moveOf(accountId);
    if (!move) return null;
    return this.t().wallet.moveState(move.stage, move.signOffs, this.names().get(move.accountIdTo) ?? shortId(move.accountIdTo));
  }

  /** The small line under the balance while something is held: what is available, then the held part named by its kind (one at a time, by the validator's rule). */
  protected heldWords(entry: AccountBalance): string | null {
    if (entry.held <= 0n) return null;
    const words = this.t().wallet;
    const parts: string[] = [];
    if (entry.escrow > 0n) parts.push(words.inEscrow(millionthsToAnos(entry.escrow)));
    if (entry.assisted > 0n) parts.push(words.inAssisted(millionthsToAnos(entry.assisted)));
    if (entry.locked > 0n) parts.push(words.waitingOutLock(millionthsToAnos(entry.locked)));
    if (entry.pending > 0n) parts.push(words.pending(millionthsToAnos(entry.pending)));
    return `${words.available(millionthsToAnos(entry.available))} · ${parts.join(' · ')}`;
  }

  /** The accounts from the masterpod, then the balances of every one. */
  protected async load(): Promise<void> {
    this.listError.set(null);
    const res = await this.masterpod.listAnosAccounts(true);
    if (!res.ok) {
      this.listError.set(`/list-anos-accounts: ${reasonOf(res)}`);
      return;
    }
    this.session.accounts.set(res.body.accounts);
    await this.balances.refresh();
  }

  private setStep(index: number, state: Step['state']): void {
    this.steps.update((steps) => steps.map((step, i) => (i === index ? { ...step, state } : step)));
  }

  /** The step callback for account-creation.service: the list follows the steps, and a failure before step 4 (the masterpod row) means Retry starts over with fresh keys. */
  private readonly onStep = (step: number, state: CreationStepState): void => {
    this.setStep(step, state);
    if (state === 'failed' && step < 3) this.failedBeforeRegister.set(true);
  };

  /** The button under "Open a new account", as Create anos account and as Retry (wallet spec 8.2, Wallet, and 8.9; 2026-11-10). The key blob goes under the key blob key, so both keys of the session are asked for first, and a missing one shows its sentence with no box. Then the confirmation box names the type from the select; Cancel makes nothing, and its Create anos account button asks the device for the passkey that opened the session (2026-11-19, passkey-check.ts; the box's second note says so) and, when that passes, starts the six steps with that type. A passkey check that does not pass leaves the box open and makes nothing. Nothing happens while a box is already open. Resubmit does not come here: it makes no new account, signs nothing new and asks for no passkey. */
  protected async askCreate(): Promise<void> {
    if (this.dialog.openDialogs.length > 0) return;
    if (!this.session.getEncryptionKey()) {
      this.error.set(this.t().common.noKeyInRamSentence);
      return;
    }
    if (!this.session.getKeyBlobKey()) {
      this.error.set(this.t().common.noKeyBlobKey);
      return;
    }
    const type = this.accountType();
    const confirmed = await askConfirm(this.dialog, {
      title: this.t().wallet.confirmCreateTitle(type),
      lines: [],
      notes: [this.t().wallet.confirmCreateNote, this.t().passkeyCheck.note],
      confirmLabel: this.t().wallet.createAccount,
      passkey: true,
    });
    if (!confirmed) return;
    await this.create(type);
  }

  /** The six steps of 8.2 Wallet and the wait for the ledger, in account-creation.service (2026-11-08), for the type the confirmation box showed. A failure before step 4 shows Retry (fresh keys); at 5 or 6 the row is unsubmitted and its card shows Resubmit. */
  private async create(type: AccountType): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.failedBeforeRegister.set(false);
    this.steps.set(this.t().wallet.steps.map((label) => ({ label, state: 'todo' })));
    try {
      await this.creation.createAccount(type, this.onStep);
    } catch (err) {
      this.error.set(err instanceof DepositError ? this.t().wallet.retryFresh(err.message) : err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** Resubmit: the stored creation to the validator, then the mark (steps 5 and 6, account-creation.service submitCreation). */
  protected async resubmit(account: AnosAccountItem): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.steps.set(this.t().wallet.steps.map((label, i) => ({ label, state: i < 4 ? 'done' : 'todo' })));
    try {
      await this.creation.submitCreation(account.creation as unknown as CreateAccountTransaction, this.onStep);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }
}
