import { Injectable, computed, inject, signal } from '@angular/core';
import { LogService, reasonOf } from './log.service';

/** The five editions of the app (wallet spec 12.1, 13.1, 14.1): the wallet, the same app with the moderator or the attestor section switched on, the business edition, where a business pod is made and used, or the analytics edition, which is the analytics page and no other page of the wallet (pages/analytics.page.ts). */
export type Edition = 'wallet' | 'moderator' | 'attestor' | 'business' | 'analytics';

/** What GET /api/config answers: the three counts, the threshold, the deposit floor, the edition, the relying-party id, the three lock numbers, the limit of the spending account reminder, and where the files of the tools of the anoStore are served; the browser never sees a backend's address. */
export interface WalletConfig {
  validators: number;
  keyholders: number;
  /** How many signing servers the proxy lists (2026-11-13, wallet spec 2 and 8.3): the signing service picks one per session and asks the other when it does not answer. Optional: a proxy that does not send it has one. */
  signingServers?: number;
  shareThreshold: number;
  /** How many of the keyholders must store a share for a deposit to go through, in percent (wallet spec 6). Optional: a proxy that does not send it means every keyholder must. */
  depositFloorPercent?: number;
  /** The proxy's DEFAULT_VALIDATOR. Still in the answer and no longer read (2026-11-10): the validator API service picks the session's validator itself (wallet spec 8.3). The proxy keeps sending it for a tab loaded before that change, which posts to it. */
  defaultValidator: number;
  edition: Edition;
  /** The relying-party id of both passkey ceremonies: the proxy's RP_ID. */
  rpId: string;
  /** The time locks on guarded and vault accounts and the offset, in minutes: the validators' numbers, from the proxy's env (wallet spec 2). Optional: an older proxy does not send them. */
  guardedLockMinutes?: number;
  vaultLockMinutes?: number;
  lockOffsetMinutes?: number;
  /** The limit of the spending account reminder, in whole anos: the proxy's SPENDING_REMINDER_ANOS. Optional: a proxy that does not send it has no such reminder, and the wallet then reads no balance for it and shows neither its box nor the row Reminders of the Account page. */
  spendingReminderAnos?: number;
  /** Where the files of the tools of the anoStore are served: the URL of a tool with a star in the place of the tool's folder name, such as https://*.example.com: the proxy's ANOSTORE_URL. Each tool has a host name of its own there, its folder's name in the star's place, and with it an origin of its own, which is never the wallet's. Optional: with a proxy that does not send it the wallet can show no tool of the anoStore and no tool's picture. */
  anostoreUrl?: string;
}

/** The wallet's configuration, fetched from the proxy once (wallet spec 8.3). */
@Injectable({ providedIn: 'root' })
export class ConfigService {
  private readonly log = inject(LogService);
  private loading: Promise<WalletConfig> | null = null;

  /** The configuration once loaded. */
  readonly config = signal<WalletConfig | null>(null);

  /** True in the moderator edition (wallet spec 12.1), once the configuration is loaded. */
  readonly moderatorEdition = computed(() => this.config()?.edition === 'moderator');

  /** True in the attestor edition (wallet spec 13.1), once the configuration is loaded. */
  readonly attestorEdition = computed(() => this.config()?.edition === 'attestor');

  /** True in the business edition (wallet spec 14.1), once the configuration is loaded. */
  readonly businessEdition = computed(() => this.config()?.edition === 'business');

  /** True in the analytics edition, once the configuration is loaded. */
  readonly analyticsEdition = computed(() => this.config()?.edition === 'analytics');

  /** Why the last read of the configuration failed; null before a read, while one runs and after a good one. Without the configuration the wallet does not know which edition it is, so the first page shows this reason and Create waits (business.match.ts, wallet spec 14.2). */
  readonly unreadable = signal<string | null>(null);

  /** GET /api/config, once; later calls share the first. A read that failed is made again by the next call, and its reason is kept for the first page (unreadable). */
  load(): Promise<WalletConfig> {
    this.loading ??= this.fetch().then(
      (config) => {
        this.unreadable.set(null);
        return config;
      },
      (err) => {
        this.loading = null;
        this.unreadable.set(err instanceof Error ? err.message : String(err));
        throw err;
      },
    );
    return this.loading;
  }

  private async fetch(): Promise<WalletConfig> {
    const res = await this.log.get<WalletConfig>('/api/config');
    if (!res.ok) throw new Error(`/api/config: ${reasonOf(res)}`);
    this.config.set(res.body);
    return res.body;
  }
}
