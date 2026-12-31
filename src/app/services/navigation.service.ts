import { Injectable, computed, inject } from '@angular/core';
import { isBusinessSession } from '../business.match';
import { ANOBOX_NEW_MAX } from '../constants';
import { ConfigService } from './config.service';
import { EventsService } from './events.service';
import { LanguageService } from './language.service';
import { SessionService } from './session.service';
import { WorkBadgeService } from './work-badge.service';

/** One entry of the side navigation and one Home tile; `badge` is a count drawn at its right (Chat: the unread rooms; Notifications: the unread notifications; wallet spec 8.2; Moderation, Business pods and Attesting: how many things wait on the page, from work-badge.service.ts; since the anoBox, wallet spec 17.1, the anoBox too: the posts that arrived since the pod last opened it, which the masterpod counts to ANOBOX_NEW_MAX at the most, so the count can be the text "99+"; and Help requests: how many members wait for a moderator, which the masterpod counts and sends with the status). */
export interface NavItem {
  path: string;
  label: string;
  icon: string;
  badge?: number | string;
  /** True draws a dot in the place of a count: the entry Events carries it from one hour before an event that this pod made or is coming to, and while such an event runs (events.service's near). */
  dot?: boolean;
}

/** The number of new posts in the anoBox as the menu, Home's tile and the heading of Home's anoBox list draw it: the number itself, and "99+" from ANOBOX_NEW_MAX on, where the masterpod stops counting. */
export function anoBoxCount(anoBoxNew: number): number | string {
  return anoBoxNew >= ANOBOX_NEW_MAX ? `${ANOBOX_NEW_MAX - 1}+` : anoBoxNew;
}

/**
 * The navigation (wallet spec 8.1): the one list the side panel and the
 * Home tiles both draw, so they cannot drift apart. Which entries it holds
 * follows the status: vouching until vouched (for a business pod that
 * entry reads Approval: the moderators approve it and no seed vouches for
 * it, wallet spec 14.3); identity and setup until
 * setup is complete; Home first, then wallet, for a personal anoPod the
 * anoPod page (what the pod keeps for its person: for now keepers, the
 * photos that a person keeps for a long time), for a business pod License
 * (wallet spec 15) and Payments (wallet spec 21), cases, chat, anoBox (where the posts of the sites a
 * pod follows arrive, wallet spec 17), Sites (the sites of business pods,
 * wallet spec 16, and since wallet spec 19 the personal sites), Events (the
 * list of events, each a video call at a set time that every member can
 * find and join; the plan is forclaude/events-plan-1.md), Joy (the wallet's
 * AI, since 2026-11-24; wallet spec 4.18: the entry opens the Joy screen,
 * whose icons lead to anoCut, the wallet's video editor, and to the chat
 * with Joy), marketplace, DAO
 * and account once it is, and Help after it, where a member asks the
 * moderators for help, in every edition; Moderation and, since the
 * business pods (wallet spec 14.3), Business pods, and Help requests, in
 * the moderator edition and Attesting in
 * the attestor edition (wallet spec 12.1, 13.1); Notifications; Vouch
 * requests when the pod is a seed; Log. The labels come from the
 * dictionary, so the side panel and the Home tiles follow the language
 * (wallet spec 8.8).
 */
@Injectable({ providedIn: 'root' })
export class NavigationService {
  private readonly session = inject(SessionService);
  private readonly config = inject(ConfigService);
  private readonly lang = inject(LanguageService);
  private readonly workBadge = inject(WorkBadgeService);
  private readonly events = inject(EventsService);

  readonly items = computed<NavItem[]>(() => {
    const nav = this.lang.words().nav;
    const status = this.session.status();
    if (!this.session.hasSession()) return [];
    const items: NavItem[] = [];
    if (!status?.vouched) items.push({ path: '/vouching', label: isBusinessSession(this.session, this.config) ? nav.approval : nav.vouching, icon: 'how_to_reg' });
    if (!status?.setupComplete) {
      items.push({ path: '/identity', label: nav.identity, icon: 'badge' }, { path: '/setup', label: nav.setup, icon: 'key' });
    } else {
      items.push(
        { path: '/home', label: nav.home, icon: 'home' },
        { path: '/wallet', label: nav.wallet, icon: 'account_balance_wallet' },
        // A personal anoPod's own page, right after Wallet: what the pod keeps for its person, which for now is keepers, the photos that a person keeps for a long time. A business pod has no such entry.
        ...(this.session.business() === null ? [{ path: '/anopod', label: nav.anopod, icon: 'inventory_2' }] : []),
        // A business pod's license, right after Wallet (wallet spec 15). A personal anoPod has no such entry, and neither has a business pod while the masterpod's status says nothing of a license (a masterpod of before).
        ...(this.session.business()?.active !== undefined ? [{ path: '/license', label: nav.license, icon: 'card_membership' }] : []),
        // A business pod's payments, right after License (wallet spec 21): who paid it on its site, the account it is paid into, and its pay buttons. A personal anoPod has no such entry.
        ...(this.session.business()?.active !== undefined ? [{ path: '/payments', label: nav.payments, icon: 'payments' }] : []),
        { path: '/cases', label: nav.cases, icon: 'folder_shared' },
        { path: '/chat', label: nav.chat, icon: 'chat', badge: this.session.unreadRoomCount() },
        { path: '/anobox', label: nav.anobox, icon: 'inbox', badge: anoBoxCount(this.session.anoBoxNew()) },
        { path: '/sites', label: nav.sites, icon: 'web' },
        // Events, between Sites and Joy. Its dot says that an event which this pod made or is coming to begins within the hour, or is running.
        { path: '/events', label: nav.events, icon: 'event', dot: this.events.near().length > 0 },
        { path: '/joy', label: nav.joy, icon: 'auto_awesome' },
        { path: '/marketplace', label: nav.marketplace, icon: 'storefront' },
        { path: '/dao', label: nav.dao, icon: 'how_to_vote' },
        { path: '/account', label: nav.account, icon: 'manage_accounts' },
        // Help: a member asks the moderators for help. In every edition, for every pod that has finished its setup, since a help chat needs the pod's chat keys.
        { path: '/help', label: nav.help, icon: 'help' },
      );
    }
    if (this.config.moderatorEdition()) {
      items.push(
        { path: '/moderation', label: nav.moderation, icon: 'gavel', badge: this.workBadge.moderationCount() },
        { path: '/business-pods', label: nav.businessPods, icon: 'business_center', badge: this.workBadge.businessCount() },
        // The moderators' page of the help requests. Its number is how many members wait, as the masterpod counts them: it is no count of what this device has seen.
        { path: '/help-requests', label: nav.helpRequests, icon: 'support_agent', badge: this.session.helpPending() },
      );
    }
    if (this.config.attestorEdition()) items.push({ path: '/attesting', label: nav.attesting, icon: 'fact_check', badge: this.workBadge.attestingCount() });
    items.push({ path: '/notifications', label: nav.notifications, icon: 'notifications', badge: this.session.unread() });
    if (status?.isSeed || status?.isSuperSeed) items.push({ path: '/seed', label: nav.vouchRequests, icon: 'verified_user' });
    items.push({ path: '/log', label: nav.log, icon: 'receipt_long' });
    return items;
  });
}
