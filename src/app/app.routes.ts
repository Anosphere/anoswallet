import { Routes } from '@angular/router';
import { AccountAlertsPage } from './pages/account-alerts.page';
import { AccountHomePage } from './pages/account-home.page';
import { AccountLedgerIdPage } from './pages/account-ledger-id.page';
import { AccountPage } from './pages/account.page';
import { AccountPasskeysPage } from './pages/account-passkeys.page';
import { AccountProtectPage } from './pages/account-protect.page';
import { AccountRecoveryHomePage } from './pages/account-recovery-home.page';
import { AccountRecoveryPage } from './pages/account-recovery.page';
import { AccountRemindersPage } from './pages/account-reminders.page';
import { AnalyticsPage } from './pages/analytics.page';
import { AnoBoxPage } from './pages/anobox.page';
import { AnoPodPage } from './pages/anopod.page';
import { AnoCirclePage } from './pages/anocircle.page';
import { AnoCutPage } from './pages/anocut.page';
import { AnoCloudToolPeoplePage } from './pages/anocloudtool-people.page';
import { AnoSharePage } from './pages/anoshare.page';
import { AnoStorePage } from './pages/anostore.page';
import { AnoStoreSavesPage } from './pages/anostore-saves.page';
import { AnoStoreToolPage } from './pages/anostore-tool.page';
import { AnoToolPage } from './pages/anotool.page';
import { AnoToolsPage } from './pages/anotools.page';
import { AssistedTransferPage } from './pages/assisted-transfer.page';
import { AttestingDisputeCasePage } from './pages/attesting-dispute-case.page';
import { AttestingRecoveryCasePage } from './pages/attesting-recovery-case.page';
import { AttestingTradeCasePage } from './pages/attesting-trade-case.page';
import { AttestingPage } from './pages/attesting.page';
import { BusinessCreatePage } from './pages/business-create.page';
import { BusinessPodsPage } from './pages/business-pods.page';
import { BusinessVouchingPage } from './pages/business-vouching.page';
import { CallPage } from './pages/call.page';
import { CasesPage } from './pages/cases.page';
import { ChatNewPage } from './pages/chat-new.page';
import { ChatPage } from './pages/chat.page';
import { ChatRequestsPage } from './pages/chat-requests.page';
import { ChatRoomPage } from './pages/chat-room.page';
import { CreatePage } from './pages/create.page';
import { GoLivePage } from './pages/go-live.page';
import { DaoNewPage } from './pages/dao-new.page';
import { DaoProposalPage } from './pages/dao-proposal.page';
import { DaoPage } from './pages/dao.page';
import { EscrowTradePage } from './pages/escrow-trade.page';
import { EventFormPage } from './pages/event-form.page';
import { EventPage } from './pages/event.page';
import { EventsPage } from './pages/events.page';
import { GuardianNewPage } from './pages/guardian-new.page';
import { GuardianProposalPage } from './pages/guardian-proposal.page';
import { GuardiansPage } from './pages/guardians.page';
import { HelpRequestsPage } from './pages/help-requests.page';
import { HelpPage } from './pages/help.page';
import { HomePage } from './pages/home.page';
import { IdentityPage } from './pages/identity.page';
import { JoyHomePage } from './pages/joy-home.page';
import { JoyMemoryPage } from './pages/joy-memory.page';
import { JoyPage } from './pages/joy.page';
import { KeeperPage } from './pages/keeper.page';
import { KeepersHomePage } from './pages/keepers-home.page';
import { KeepersPage } from './pages/keepers.page';
import { KeepersUploadPage } from './pages/keepers-upload.page';
import { LicensePage } from './pages/license.page';
import { LandingPage } from './pages/landing.page';
import { ListingNewPage } from './pages/listing-new.page';
import { ListingPage } from './pages/listing.page';
import { LogPage } from './pages/log.page';
import { MarketplacePage } from './pages/marketplace.page';
import { ModerationCasePage } from './pages/moderation-case.page';
import { ModerationPage } from './pages/moderation.page';
import { MyCasePage } from './pages/my-case.page';
import { MyListingsPage } from './pages/my-listings.page';
import { MyRecoveryCasePage } from './pages/my-recovery-case.page';
import { NotedTransactionsPage } from './pages/noted-transactions.page';
import { NotificationsPage } from './pages/notifications.page';
import { PersonalSitePage } from './pages/personal-site.page';
import { RecoverCasePage } from './pages/recover-case.page';
import { RecoverOpenPage } from './pages/recover-open.page';
import { RecoverPage } from './pages/recover.page';
import { SeedPage } from './pages/seed.page';
import { SetupPage } from './pages/setup.page';
import { SharedKeeperPage } from './pages/shared-keeper.page';
import { SharedKeepersPage } from './pages/shared-keepers.page';
import { PaymentsPage } from './pages/payments.page';
import { SiteAboutPage } from './pages/site-about.page';
import { SiteFollowersPage } from './pages/site-followers.page';
import { SitePayPage } from './pages/site-pay.page';
import { SitePage } from './pages/site.page';
import { SitesPage } from './pages/sites.page';
import { ToolMakerPage } from './pages/tool-maker.page';
import { TransactionHistoryPage } from './pages/transaction-history.page';
import { VouchingPage } from './pages/vouching.page';
import { WalletPage } from './pages/wallet.page';
import { analyticsEditionMatch } from './analytics.match';
import { attestingGuard } from './attesting.guard';
import { businessEditionMatch, businessPodMatch } from './business.match';
import { moderationGuard } from './moderation.guard';
import { recoveryGuard } from './recovery.guard';
import { closesTool, opensTool } from './services/anotool-opening.service';
import { toToolMaker } from './services/tool-maker.service';
import { sessionGuard } from './session.guard';

/**
 * The routes of wallet spec 8.1, 12.2 and 13.2. Every page but the
 * landing and the three Recover pages needs a session; /recover/case
 * needs a recovery session instead; the two Moderation pages need a
 * session and the moderator edition; the four Attesting pages a session
 * and the attestor edition; the three Cases pages a session. Since the
 * business pods (wallet spec 14.2) two paths have a second route in
 * front of their own, each with a matcher of business.match.ts: /create
 * shows the business pod's Create page in the business edition, and
 * /vouching shows the business pod's vouching page when the anoPod of
 * the session is a business pod. Two routes more carry that matcher,
 * with no personal route behind them: /license, a business pod's
 * License page, and /payments, its Payments page, which are no pages
 * for a personal anoPod. And /business-pods, the moderators' page,
 * needs a session and the moderator edition, as the two Moderation
 * pages do. The two pages of the business sites (wallet spec 16),
 * /sites and /sites/<the business pod's id>, need a session and are the
 * same in every edition. So does /anobox, the anoBox (wallet spec 17),
 * and so does the page of a personal site (wallet spec 19),
 * /sites/personal/<the personal anoPod's id>. A site's owner has two
 * pages more under the site's own address, which lead everybody else on
 * to the site: /sites/personal/<the personal anoPod's id>/followers,
 * the followers page of a personal site, and the About page, at
 * /sites/personal/<the personal anoPod's id>/about for a person and at
 * /sites/<the business pod's id>/about for a business; the personal one
 * tells the page so with its data. The same holds for the streamer's
 * page of a live stream (the plan is forclaude/live-streams-plan-1.md),
 * at /sites/personal/<the personal anoPod's id>/live and at
 * /sites/<the business pod's id>/live. Since paying on a business site
 * (wallet spec 21) a business's site has the payment screen under it,
 * /sites/<the business pod's id>/pay for the open Pay and /sites/<the
 * business pod's id>/pay/<a pay button's id> for a pay button, in every
 * edition; and /payments, a business pod's Payments page, carries the
 * matcher of /license and is no page for a personal anoPod. The thirteen
 * pages of the anoPod tab need a session and are the same in every
 * edition: /anopod, what a person's anoPod holds for them, as two
 * icons; under it the four pages of keepers, the photos that a person
 * keeps for a long time: /anopod/keepers-home, /anopod/upload,
 * /anopod/keepers and /anopod/keepers/<a keeper's id>; and the five
 * pages of anoTools, the small apps of a person's own that live in
 * their anoPod: /anopod/tools, /anopod/tools/<a tool's id>, the tool
 * maker, at /anopod/tools/new for a new tool, at
 * /anopod/tools/new/anocloudtool for a new one that several people use
 * together, and at /anopod/tools/<a tool's id>/change for a change of a
 * kept one, and /anopod/tools/<a tool's id>/people, the people in such
 * a tool. One address more shows no page of its own: /anopod/tools/maker
 * leads on to the tool maker's address for the thing that the pod's
 * last message there was about. And the three pages of the anoStore,
 * where a member finds a tool that an approved maker made, and adds it:
 * /anopod/store, the tools of the anoStore, /anopod/store/<the id of a
 * tool of the anoStore>, one of them, with "Add", and /anopod/tools/<a
 * tool's id>/saves, the earlier saves of a tool that was added from
 * there. The menu offers the anoPod page to a personal anoPod alone.
 * The masterpod refuses a business pod every request of the thirteen pages.
 * And the two pages of the help requests: /help, where a member asks
 * the moderators for help, needs a session and is the same in every
 * edition, and /help-requests, the moderators' page of the pending and
 * the current help requests, needs a session and the moderator edition,
 * as /business-pods does.
 *
 * One address is a page in the analytics edition alone: /analytics, the
 * analytics page (analytics.match.ts). It is that edition's only page:
 * its proxy leads every other address of a page to /analytics, so none
 * of the pages above is opened there. Where a comment of this program
 * says "every edition", it speaks of the four editions of the wallet
 * itself.
 */
export const routes: Routes = [
  { path: '', component: LandingPage, title: 'Wallet' },
  { path: 'recover', component: RecoverPage, title: 'Recover account' },
  { path: 'recover/open', component: RecoverOpenPage, title: 'Locked out' },
  { path: 'recover/case', component: RecoverCasePage, canActivate: [recoveryGuard], title: 'My recovery' },
  { path: 'create', component: BusinessCreatePage, canMatch: [businessEditionMatch], title: 'Create your business pod' },
  { path: 'create', component: CreatePage, title: 'Create your anoPod' },
  { path: 'vouching', component: BusinessVouchingPage, canMatch: [businessPodMatch], canActivate: [sessionGuard], title: 'Get approved' },
  { path: 'vouching', component: VouchingPage, canActivate: [sessionGuard], title: 'Vouching' },
  { path: 'identity', component: IdentityPage, canActivate: [sessionGuard], title: 'Public ledger id' },
  { path: 'setup', component: SetupPage, canActivate: [sessionGuard], title: 'Setup' },
  { path: 'account', component: AccountHomePage, canActivate: [sessionGuard], title: 'Your account' },
  { path: 'account/recovery', component: AccountRecoveryHomePage, canActivate: [sessionGuard], title: 'Account recovery' },
  { path: 'account/recovery/selfie', component: AccountRecoveryPage, canActivate: [sessionGuard], data: { start: 'selfie' }, title: 'Recovery selfie' },
  { path: 'account/recovery/details', component: AccountRecoveryPage, canActivate: [sessionGuard], data: { start: 'details' }, title: 'Recovery details' },
  { path: 'account/protect', component: AccountProtectPage, canActivate: [sessionGuard], title: 'Protect your passkey' },
  { path: 'account/passkeys', component: AccountPasskeysPage, canActivate: [sessionGuard], title: 'Passkeys' },
  { path: 'account/ledger-id', component: AccountLedgerIdPage, canActivate: [sessionGuard], title: 'Public ledger id' },
  { path: 'account/alerts', component: AccountAlertsPage, canActivate: [sessionGuard], title: 'Security alerts' },
  { path: 'account/reminders', component: AccountRemindersPage, canActivate: [sessionGuard], title: 'Reminders' },
  { path: 'security/bucket-one', redirectTo: 'account/recovery/selfie', pathMatch: 'full' },
  { path: 'security/bucket-two', redirectTo: 'account/recovery/details', pathMatch: 'full' },
  { path: 'home', component: HomePage, canActivate: [sessionGuard], title: 'Home' },
  { path: 'wallet', component: WalletPage, canActivate: [sessionGuard], title: 'Wallet' },
  { path: 'anopod', component: AnoPodPage, canActivate: [sessionGuard], title: 'anoPod' },
  { path: 'anopod/keepers-home', component: KeepersHomePage, canActivate: [sessionGuard], title: 'Keepers' },
  { path: 'anopod/upload', component: KeepersUploadPage, canActivate: [sessionGuard], title: 'Upload keepers' },
  { path: 'anopod/keepers', component: KeepersPage, canActivate: [sessionGuard], title: 'Your keepers' },
  { path: 'anopod/keepers/:keeperId', component: KeeperPage, canActivate: [sessionGuard], title: 'Keeper' },
  { path: 'anopod/share', component: AnoSharePage, canActivate: [sessionGuard], title: 'anoShare' },
  { path: 'anopod/share/circles/:circleId', component: AnoCirclePage, canActivate: [sessionGuard], title: 'anoCircle' },
  { path: 'anopod/share/people/:anopodId', component: SharedKeepersPage, canActivate: [sessionGuard], title: 'Shared keepers' },
  { path: 'anopod/share/keepers/:sharedId', component: SharedKeeperPage, canActivate: [sessionGuard], title: 'Shared keeper' },
  { path: 'anopod/tools', component: AnoToolsPage, canActivate: [sessionGuard], title: 'anoTools' },
  // The tool maker for a new tool stands in front of anopod/tools/:toolId: the router takes the first match, and that route would otherwise take "new" for a tool's id.
  { path: 'anopod/tools/new', component: ToolMakerPage, canActivate: [sessionGuard], title: 'Tool maker' },
  { path: 'anopod/tools/new/anocloudtool', component: ToolMakerPage, canActivate: [sessionGuard], data: { cloud: true }, title: 'Tool maker' },
  // The address of the notification that Joy has answered in the tool maker: its guard leads on to the tool maker's address for the thing that the pod's last message there was about. It stands in front of anopod/tools/:toolId for the reason that "new" does.
  { path: 'anopod/tools/maker', component: ToolMakerPage, canActivate: [sessionGuard, toToolMaker], title: 'Tool maker' },
  { path: 'anopod/tools/:toolId', component: AnoToolPage, canActivate: [sessionGuard, opensTool], canDeactivate: [closesTool], title: 'anoTool' },
  { path: 'anopod/tools/:toolId/change', component: ToolMakerPage, canActivate: [sessionGuard], title: 'Tool maker' },
  { path: 'anopod/tools/:toolId/people', component: AnoCloudToolPeoplePage, canActivate: [sessionGuard], title: 'People in an anoCloudTool' },
  { path: 'anopod/tools/:toolId/saves', component: AnoStoreSavesPage, canActivate: [sessionGuard], title: 'Earlier saves' },
  { path: 'anopod/store', component: AnoStorePage, canActivate: [sessionGuard], title: 'anoStore' },
  { path: 'anopod/store/:storeToolId', component: AnoStoreToolPage, canActivate: [sessionGuard], title: 'anoStore' },
  { path: 'license', component: LicensePage, canMatch: [businessPodMatch], canActivate: [sessionGuard], title: 'Business license' },
  { path: 'payments', component: PaymentsPage, canMatch: [businessPodMatch], canActivate: [sessionGuard], title: 'Payments' },
  { path: 'wallet/notes', component: NotedTransactionsPage, canActivate: [sessionGuard], title: 'Noted transactions' },
  { path: 'wallet/:accountId', component: AccountPage, canActivate: [sessionGuard], title: 'Account' },
  { path: 'wallet/:accountId/escrow/:transactionId', component: EscrowTradePage, canActivate: [sessionGuard], title: 'Escrow trade' },
  { path: 'wallet/:accountId/assisted/:transactionId', component: AssistedTransferPage, canActivate: [sessionGuard], title: 'Assisted transfer' },
  { path: 'wallet/:accountId/history', component: TransactionHistoryPage, canActivate: [sessionGuard], title: 'Transaction history' },
  {
    path: 'chat',
    component: ChatPage,
    canActivate: [sessionGuard],
    title: 'Chat',
    children: [
      { path: 'requests', component: ChatRequestsPage, title: 'Chat requests' },
      { path: 'new', component: ChatNewPage, title: 'New chat' },
      { path: ':chatRoomId', component: ChatRoomPage, title: 'Chat' },
    ],
  },
  // The page of a video call in a chat stands outside the chat's own pages: in the call it has the whole screen.
  { path: 'call/:chatRoomId', component: CallPage, canActivate: [sessionGuard], title: 'Video call' },
  { path: 'anobox', component: AnoBoxPage, canActivate: [sessionGuard], title: 'anoBox' },
  { path: 'sites', component: SitesPage, canActivate: [sessionGuard], title: 'Sites' },
  { path: 'sites/personal/:anopodId', component: PersonalSitePage, canActivate: [sessionGuard], title: 'Site' },
  { path: 'sites/personal/:anopodId/followers', component: SiteFollowersPage, canActivate: [sessionGuard], title: 'Followers' },
  { path: 'sites/personal/:anopodId/about', component: SiteAboutPage, canActivate: [sessionGuard], data: { personal: true }, title: 'About' },
  // The streamer's page of a live stream of a site: while the live stream runs it has the whole screen.
  { path: 'sites/personal/:anopodId/live', component: GoLivePage, canActivate: [sessionGuard], data: { personal: true }, title: 'Live stream' },
  { path: 'sites/:anopodId', component: SitePage, canActivate: [sessionGuard], title: 'Site' },
  { path: 'sites/:anopodId/about', component: SiteAboutPage, canActivate: [sessionGuard], title: 'About' },
  { path: 'sites/:anopodId/live', component: GoLivePage, canActivate: [sessionGuard], title: 'Live stream' },
  { path: 'sites/:anopodId/pay', component: SitePayPage, canActivate: [sessionGuard], title: 'Pay' },
  { path: 'sites/:anopodId/pay/:buttonId', component: SitePayPage, canActivate: [sessionGuard], title: 'Pay' },
  // The events: the list, the form of a new event, the page of an event, and the creator's change of one. events/new stands in front of events/:eventId: the router takes the first match.
  { path: 'events', component: EventsPage, canActivate: [sessionGuard], title: 'Events' },
  { path: 'events/new', component: EventFormPage, canActivate: [sessionGuard], title: 'New event' },
  { path: 'events/:eventId', component: EventPage, canActivate: [sessionGuard], title: 'Event' },
  { path: 'events/:eventId/edit', component: EventFormPage, canActivate: [sessionGuard], title: 'Edit event' },
  // The four pages of the Joy tab: the Joy screen with its icons, the chat with Joy and the page of her memory file, and anoCut, the wallet's video editor.
  { path: 'joy', component: JoyHomePage, canActivate: [sessionGuard], title: 'Joy' },
  { path: 'joy/chat', component: JoyPage, canActivate: [sessionGuard], title: 'joyChat' },
  { path: 'joy/memory', component: JoyMemoryPage, canActivate: [sessionGuard], title: "Joy's memory" },
  { path: 'joy/anocut', component: AnoCutPage, canActivate: [sessionGuard], title: 'anoCut' },
  { path: 'marketplace', component: MarketplacePage, canActivate: [sessionGuard], title: 'Marketplace' },
  { path: 'marketplace/new', component: ListingNewPage, canActivate: [sessionGuard], title: 'New listing' },
  { path: 'marketplace/mine', component: MyListingsPage, canActivate: [sessionGuard], title: 'Your listings' },
  { path: 'marketplace/:listingId', component: ListingPage, canActivate: [sessionGuard], title: 'Listing' },
  { path: 'dao', component: DaoPage, canActivate: [sessionGuard], title: 'DAO' },
  { path: 'dao/new', component: DaoNewPage, canActivate: [sessionGuard], title: 'New proposal' },
  // The Guardians routes sit between dao/new and dao/:proposalId: the router takes the first match, and dao/:proposalId would otherwise swallow dao/guardians (2026-11-08).
  { path: 'dao/guardians', component: GuardiansPage, canActivate: [sessionGuard], title: 'Guardians' },
  { path: 'dao/guardians/new', component: GuardianNewPage, canActivate: [sessionGuard], title: 'New fund proposal' },
  { path: 'dao/guardians/:transactionId', component: GuardianProposalPage, canActivate: [sessionGuard], title: 'Fund proposal' },
  { path: 'dao/:proposalId', component: DaoProposalPage, canActivate: [sessionGuard], title: 'Proposal' },
  { path: 'notifications', component: NotificationsPage, canActivate: [sessionGuard], title: 'Notifications' },
  { path: 'seed', component: SeedPage, canActivate: [sessionGuard], title: 'Vouch requests' },
  { path: 'moderation', component: ModerationPage, canActivate: [moderationGuard], title: 'Moderation' },
  { path: 'moderation/:caseId', component: ModerationCasePage, canActivate: [moderationGuard], title: 'Case' },
  { path: 'business-pods', component: BusinessPodsPage, canActivate: [moderationGuard], title: 'Business pods' },
  { path: 'help-requests', component: HelpRequestsPage, canActivate: [moderationGuard], title: 'Help requests' },
  { path: 'help', component: HelpPage, canActivate: [sessionGuard], title: 'Help' },
  { path: 'attesting', component: AttestingPage, canActivate: [attestingGuard], title: 'Attesting' },
  { path: 'attesting/trade/:caseId', component: AttestingTradeCasePage, canActivate: [attestingGuard], title: 'Trade case' },
  { path: 'attesting/dispute/:caseId', component: AttestingDisputeCasePage, canActivate: [attestingGuard], title: 'Dispute case' },
  { path: 'attesting/recovery/:caseId', component: AttestingRecoveryCasePage, canActivate: [attestingGuard], title: 'Recovery case' },
  { path: 'cases', component: CasesPage, canActivate: [sessionGuard], title: 'Cases' },
  // The person's recovery case (2026-11-12) sits in front of cases/:caseId: the more specific path first.
  { path: 'cases/recovery/:caseId', component: MyRecoveryCasePage, canActivate: [sessionGuard], title: 'My recovery case' },
  { path: 'cases/:caseId', component: MyCasePage, canActivate: [sessionGuard], title: 'My case' },
  { path: 'log', component: LogPage, canActivate: [sessionGuard], title: 'Log' },
  // The analytics page, the one page of the analytics edition: in the four other editions the matcher says no, and the address is no page.
  { path: 'analytics', component: AnalyticsPage, canMatch: [analyticsEditionMatch], title: 'Analytics' },
  { path: '**', redirectTo: '' },
];
