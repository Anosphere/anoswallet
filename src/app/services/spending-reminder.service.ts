import { Injectable, computed, effect, inject } from '@angular/core';
import { MILLIONTHS_PER_ANOS, SPENDING_REMINDER_EVERY_MS } from '../constants';
import { BalancesService } from './balances.service';
import { ConfigService } from './config.service';
import { SessionService } from './session.service';
import { SettingsService } from './settings.service';

/** What the reminder's box shows: the anos that are free to send in the pod's spending accounts, added up, in millionths, and how many spending accounts were counted. */
export interface SpendingReminderFound {
  available: bigint;
  accounts: number;
}

/** How often the look asks whether a read of the balances that somebody else started has ended, in milliseconds. */
const BUSY_WAIT_MS = 100;

/**
 * The spending account reminder. A spending account sends at once, so
 * anos that a person means to keep are safer in a guarded, a vault or an
 * assisted account. After a login the wallet tells a person once when
 * their spending accounts hold more than the limit that is free to send
 * (`limit`: spendingReminderAnos of /api/config, in whole anos). Home asks for the
 * look each time it opens, right after its read of the wallet settings,
 * and shows the box (spending-reminder.component). The person turns the
 * reminder off on the Reminders page (account-reminders.page).
 *
 * The switch and the clock are two fields of the wallet settings
 * (settings.service), which the masterpod stores encrypted and whole, so
 * both hold on every phone and computer of the pod: spendingReminder is
 * 'off' or absent, and spendingReminderAt is when a wallet last read the
 * balances for the reminder. No server can remind anybody: the masterpod
 * sees no balance, and a validator knows no anoPod.
 *
 * One look a login. A look ends in one of these ways, and after each of
 * them no other look is made until the next login: the reminder is off;
 * the pod has no spending account; the last read of the balances for the
 * reminder is less than SPENDING_REMINDER_EVERY_MS old; the balances were
 * read and the sum is not above the limit; the box was shown. In the
 * first three nothing is read from a validator. In the last two the time
 * is written to the settings right then, also when no box came: so for
 * one anoPod, on all its devices together, the balances are read for the
 * reminder once in that time at the most, whatever the person holds. A
 * person who gets above the limit an hour after such a read is reminded
 * a day later.
 *
 * A look that could not end is made again at the next opening of Home in
 * the same login, and writes nothing: the settings could not be read (a
 * settings object that was not read says nothing about the switch, so
 * nothing is decided by it), a spending account could not be read whole,
 * or the person had left Home when the balances came back and the sum is
 * above the limit.
 *
 * What is counted: `available` of the balance entries (balances.service),
 * the balance less what is held, of the pod's spending accounts that are
 * on the ledger. A lost account counts nothing, and neither does one that
 * is not on the ledger yet. The box comes when the sum is more than the
 * limit, not at the limit itself.
 */
@Injectable({ providedIn: 'root' })
export class SpendingReminderService {
  private readonly session = inject(SessionService);
  private readonly config = inject(ConfigService);
  private readonly settings = inject(SettingsService);
  private readonly balances = inject(BalancesService);

  /** The reminder's limit in whole anos, as /api/config names it. Null while the configuration is not loaded, and from a proxy that names none or no whole number above zero: there is no reminder then, so no look is made, the Account page has no row Reminders and the Reminders page no tick box. */
  readonly limit = computed(() => {
    const anos = this.config.config()?.spendingReminderAnos;
    return typeof anos === 'number' && Number.isSafeInteger(anos) && anos > 0 ? anos : null;
  });

  /** The pod whose look of this login has ended; null while none has. */
  private settledFor: string | null = null;
  /** The look that runs, while one does: an opening of Home meanwhile gets that look's answer and starts no second read. */
  private running: Promise<SpendingReminderFound | null> | null = null;
  /** Set by the box's button "To the Wallet page" for a person who has no guarded, vault or assisted account yet. The Wallet page takes it once when it opens, picks "Guarded account" in the box "Type" and brings its part "Open a new account" onto the screen. A person who has such an account gets the Wallet page from its top. */
  private newAccount = false;

  constructor() {
    // A session that ended takes this login's mark with it, so the next login looks again, also in a page that was not loaded anew.
    effect(() => {
      if (this.session.anopodId() === null) {
        this.settledFor = null;
        this.newAccount = false;
      }
    });
  }

  /**
   * The look. Home calls it each time it opens, after its read of the
   * wallet settings and of the pod's accounts. It answers what the box is
   * to show when the spending accounts hold more than the limit, and null
   * in every other case. It opens no box and, when it answers a sum,
   * writes nothing: Home says so when the box has come up (shown). The
   * class comment says how a look ends and when it is made again. While a
   * look runs, a second call gets the same answer: Home is made anew each
   * time it is opened, and the one that is on the screen when the answer
   * comes is the one that shows the box.
   */
  look(): Promise<SpendingReminderFound | null> {
    this.running ??= this.lookOnce().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** One look, from the settings in the page's memory to the sum. */
  private async lookOnce(): Promise<SpendingReminderFound | null> {
    const pod = this.session.anopodId();
    const limit = this.limit();
    if (pod === null || limit === null || this.settledFor === pod) return null;
    if (!this.settings.known()) return null;
    const settings = this.settings.settings();
    const spending = this.session.accounts().some((a) => a.accountType === 'spending' && !this.balances.isLost(a.accountId));
    if (settings?.spendingReminder === 'off' || !spending || !due(settings?.spendingReminderAt)) {
      this.settledFor = pod;
      return null;
    }
    await this.balances.refresh(true);
    // refresh returns at once while another read of the balances runs (Home's own, for the line of a fund proposal): the entries are whole only once that one has ended.
    while (this.balances.busy()) await new Promise((resolve) => setTimeout(resolve, BUSY_WAIT_MS));
    if (this.session.anopodId() !== pod) return null;
    const found = this.count();
    if (found === null) return null;
    if (found.available > BigInt(limit) * MILLIONTHS_PER_ANOS) return found;
    this.settle(pod);
    return null;
  }

  /** Home says that the box has come up: this login's look has ended and the time is written, so the next box comes a day later at the earliest, whatever the person taps on this one. */
  shown(): void {
    const pod = this.session.anopodId();
    if (pod !== null) this.settle(pod);
  }

  /** The box's button "To the Wallet page" was tapped: notes how the Wallet page is to open (newAccount). The button only opens that page. It makes no account and moves no anos. */
  toWallet(): void {
    this.newAccount = !this.session.accounts().some((a) => a.accountType !== 'spending' && !this.balances.isLost(a.accountId));
  }

  /** The Wallet page asks once, when it opens, whether the reminder's box sent the person there to open an account. */
  takeNewAccount(): boolean {
    const taken = this.newAccount;
    this.newAccount = false;
    return taken;
  }

  /** The spending accounts' `available` added up, and how many were counted; null when one of them could not be read whole, since a sum with a hole in it says nothing. A lost account, one that never reached a validator and one that is not on the ledger yet hold nothing and are passed over. */
  private count(): SpendingReminderFound | null {
    const entries = this.balances.byAccount();
    let available = 0n;
    let accounts = 0;
    for (const account of this.session.accounts()) {
      if (account.accountType !== 'spending') continue;
      const entry = entries[account.accountId];
      if (entry?.lost || !account.submittedAt) continue;
      if (!entry) return null;
      if (!entry.landed) {
        if (entry.error === 'not landed yet') continue;
        return null;
      }
      if (entry.partial) return null;
      available += entry.available;
      accounts += 1;
    }
    return { available, accounts };
  }

  /** This login's look has ended with a read of the balances: the time of now goes into the wallet settings, from the copy that Home has just read. Nobody waits for the write. One that fails shows nothing on the page and is in the console, and the next login then looks again. */
  private settle(pod: string): void {
    this.settledFor = pod;
    void this.settings.save({ spendingReminderAt: new Date().toISOString() }).catch((err: unknown) => console.error(err instanceof Error ? err.message : String(err)));
  }
}

/** True when the balances are to be read for the reminder: no time is stored, it does not parse, it is SPENDING_REMINDER_EVERY_MS old or older, or it lies ahead of this device's clock. A time ahead is taken as old: a device with a wrong clock must not keep the reminder away for good. */
function due(at: string | undefined): boolean {
  const last = at === undefined ? NaN : Date.parse(at);
  const now = Date.now();
  return !(last <= now && now - last < SPENDING_REMINDER_EVERY_MS);
}
