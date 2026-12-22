import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { CASES_POLL_MS } from '../constants';
import { AssistedTransferItem, DisputedEscrowItem } from './anos-api.service';
import { AttestingService } from './attesting.service';
import { ConfigService } from './config.service';
import { BusinessVouchRequestItem, MasterpodApiService } from './masterpod-api.service';
import { SessionService } from './session.service';

/** What counts as one thing on the Business pods page (wallet spec 14.3): one request of one business pod. A pod that asks again after a decline is a new thing, so the id holds the moment of the request. */
export function businessRequestId(request: BusinessVouchRequestItem): string {
  return `${request.anopodId}:${request.requestedAt}`;
}

/** The two statuses a case is counted in: open or in review. */
const OPEN_STATUSES: ('open' | 'inReview')[] = ['open', 'inReview'];

/** The case ids of the cases that are open or in review. */
export function openCaseIds(cases: { caseId: string; status: string }[]): string[] {
  const open: string[] = OPEN_STATUSES;
  return cases.filter((c) => open.includes(c.status)).map((c) => c.caseId);
}

/**
 * The ids of the things on the Attesting page (decision 25 of
 * forclaude/wallet-case-chats-plan-1.md), one rule for the timer here and
 * for the page's own load: the transaction id of every assisted transfer
 * the validators hold, the transaction id of every disputed escrow they
 * hold, and the case id of every recovery case that is open or in review.
 */
export function attestingWorkIds(trades: AssistedTransferItem[], disputes: DisputedEscrowItem[], recoveries: { caseId: string; status: string }[]): string[] {
  return [...transactionIds(trades, disputes), ...openCaseIds(recoveries)];
}

/**
 * The numbers on the Attesting, the Moderation and the Business pods
 * entries of the menu: how many things wait on each page. The masterpod
 * and the validators say what waits, so a number is the same on every
 * device, and the wallet writes nothing down for it, in the browser's
 * storage or anywhere else. A number stands while its things wait: it does
 * not go when the page is opened, and it goes down when a thing is
 * finished.
 *
 * A thing on the Attesting page is a row of its three lists: an assisted
 * transfer the validators hold, a disputed escrow the validators hold, a
 * recovery case that is open or in review. A thing on the Moderation page is
 * a recovery case that is open or in review. A thing on the Business pods
 * page, of the moderator edition too, is a business pod's open request or
 * an open report about a business. The service holds, in the page's
 * memory and as its reads last brought them, the ids of the things on the
 * Attesting and the Moderation pages and of the open requests, and for
 * the open reports the masterpod's own count of them
 * (`open` of /list-business-reports), since the list beside that count
 * holds the oldest 50 at the most. A page's number is how many ids it has,
 * and for the Business pods page the requests' ids and that count together.
 *
 * The lists are read every 15 seconds (CASES_POLL_MS) and once as soon as a
 * session with setup complete is there, each in its own edition only and not
 * while the address is on that page or on a case's own page under it: the
 * page reads its lists itself, and its load hands over what it read
 * (seeAttesting, seeModeration, seeBusiness and seeReports). So a number is
 * right as soon as its page has read, and at most 15 seconds old on every
 * other page; on a case's own page it stays as it was when that page was
 * opened. A read that fails leaves its part as it was and shows nothing.
 */
@Injectable({ providedIn: 'root' })
export class WorkBadgeService {
  private readonly session = inject(SessionService);
  private readonly config = inject(ConfigService);
  private readonly router = inject(Router);
  private readonly attesting = inject(AttestingService);
  private readonly masterpod = inject(MasterpodApiService);

  /** The ids of the things on the Attesting page, as last read by the timer here or handed over by the page. */
  readonly attestingIds = signal<string[]>([]);
  /** The ids of the things on the Moderation page, the same way. */
  readonly moderationIds = signal<string[]>([]);
  /** The ids of the open requests on the Business pods page, the same way. */
  readonly businessIds = signal<string[]>([]);
  /** How many reports about a business are open, the same way: the masterpod's own count of them, which also counts the ones beyond the 50 that its list holds. It is kept apart from the requests' ids, so a read of one list that fails leaves the other's part as it was. */
  readonly reportsOpen = signal(0);

  /** How many things wait on the page: the number on its menu entry. */
  readonly attestingCount = computed(() => this.attestingIds().length);
  readonly moderationCount = computed(() => this.moderationIds().length);
  readonly businessCount = computed(() => this.businessIds().length + this.reportsOpen());

  /** The recovery cases' part of attestingIds, kept apart so a read of the lists or of the cases that fails leaves its own part as it was. */
  private recoveryIds: string[] = [];
  /** True while a read runs, so the timer never starts a second one beside it. */
  private reading = false;

  constructor() {
    // What waits on the pages starts empty with every pod, and when the session closes.
    effect(() => {
      this.session.anopodId();
      untracked(() => {
        this.attestingIds.set([]);
        this.moderationIds.set([]);
        this.businessIds.set([]);
        this.reportsOpen.set(0);
        this.recoveryIds = [];
      });
    });
    // One read as soon as a session with setup complete is there, for every pod that opens; then one every CASES_POLL_MS.
    effect(() => {
      if (this.session.anopodId() !== null && this.session.setupComplete()) untracked(() => void this.read());
    });
    const timer = setInterval(() => void this.read(), CASES_POLL_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /** The Attesting page's own load hands over the ids it read: they become the page's ids. */
  seeAttesting(ids: string[]): void {
    // What is no transaction of the validators' two lists is a recovery case.
    const transactions = new Set(transactionIds(this.attesting.trades(), this.attesting.disputes()));
    this.recoveryIds = ids.filter((id) => !transactions.has(id));
    this.attestingIds.set(ids);
  }

  /** The Moderation page's own load hands over the ids of the cases it read that are open or in review: they become the page's ids. The page hands them over only from a read whose status filter showed both statuses, which is a read of every case that waits. */
  seeModeration(ids: string[]): void {
    this.moderationIds.set(ids);
  }

  /** The Business pods page's own load hands over the ids of the open requests it read: they become the page's request ids. The count of the open reports comes by seeReports, below. */
  seeBusiness(ids: string[]): void {
    this.businessIds.set(ids);
  }

  /** The Business pods page's own load hands over how many reports are open, as the masterpod counted them in the answer the page read. */
  seeReports(open: number): void {
    this.reportsOpen.set(open);
  }

  /** One read of the edition's lists, quiet: nothing without a session whose setup is complete, nothing while the address is on the page itself, and nothing shown when it fails. */
  private async read(): Promise<void> {
    if (this.reading || !this.session.hasSession() || !this.session.setupComplete()) return;
    this.reading = true;
    try {
      if (this.config.attestorEdition() && !this.router.url.startsWith('/attesting')) await this.readAttesting();
      if (this.config.moderatorEdition() && !this.router.url.startsWith('/moderation')) await this.readModeration();
    } catch {
      // The ids stay as they were.
    }
    try {
      if (this.config.moderatorEdition() && !this.router.url.startsWith('/business-pods')) await this.readBusiness();
    } catch {
      // The ids stay as they were.
    }
    try {
      if (this.config.moderatorEdition() && !this.router.url.startsWith('/business-pods')) await this.readReports();
    } catch {
      // The count stays as it was.
    } finally {
      this.reading = false;
    }
  }

  /**
   * The attestor edition: the staked account as the Attesting page picks it
   * (AttestingService.loadAccounts) and, with one picked, the validators'
   * two lists (loadLists) and the recovery cases that are open or in review
   * (/list-break-glass-cases), each in its own try. The lists are kept by
   * AttestingService, which leaves them as they were when its read fails;
   * the recovery cases are kept here.
   */
  private async readAttesting(): Promise<void> {
    const anopodId = this.session.anopodId();
    await this.attesting.loadAccounts();
    if (this.attesting.accountId() === '') return;
    let recoveryIds: string[] | null = null;
    try {
      await this.attesting.loadLists(true);
    } catch {
      // The two lists stay as they were.
    }
    try {
      const res = await this.masterpod.listBreakGlassCases(OPEN_STATUSES, true);
      if (res.ok) recoveryIds = res.body.cases.map((c) => c.caseId);
    } catch {
      // The recovery cases stay as they were.
    }
    if (this.session.anopodId() !== anopodId) return;
    if (recoveryIds !== null) this.recoveryIds = recoveryIds;
    this.attestingIds.set([...transactionIds(this.attesting.trades(), this.attesting.disputes()), ...this.recoveryIds]);
  }

  /** The moderator edition: the recovery cases that are open or in review (/list-recovery-cases). */
  private async readModeration(): Promise<void> {
    const anopodId = this.session.anopodId();
    const res = await this.masterpod.listRecoveryCases(OPEN_STATUSES, true);
    if (!res.ok || this.session.anopodId() !== anopodId) return;
    this.moderationIds.set(res.body.cases.map((c) => c.caseId));
  }

  /** The moderator edition: the business pods' open requests (/list-business-vouch-requests). */
  private async readBusiness(): Promise<void> {
    const anopodId = this.session.anopodId();
    const res = await this.masterpod.listBusinessVouchRequests(true);
    if (!res.ok || this.session.anopodId() !== anopodId) return;
    this.businessIds.set(res.body.requests.map(businessRequestId));
  }

  /** The moderator edition: how many reports about a business are open (/list-business-reports, its `open`). */
  private async readReports(): Promise<void> {
    const anopodId = this.session.anopodId();
    const res = await this.masterpod.listBusinessReports(true);
    if (!res.ok || this.session.anopodId() !== anopodId) return;
    this.reportsOpen.set(res.body.open);
  }
}

/** The transaction ids of the validators' two lists: every assisted transfer (the list carries the break-glass moves too, which are not counted) and every disputed escrow. */
function transactionIds(trades: AssistedTransferItem[], disputes: DisputedEscrowItem[]): string[] {
  return [...trades.filter((trade) => trade.type === 'assistedAnosTransfer').map((trade) => trade.transactionId), ...disputes.map((escrow) => escrow.transactionId)];
}
