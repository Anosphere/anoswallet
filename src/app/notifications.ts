/**
 * The notifications in the wallet (wallet spec 4.22 and 8.2): what the
 * Notifications page and Home's list of the newest notifications
 * (wallet spec 18) share and what needs no service: the five groups of
 * the kinds, each group's icon, a row's sentence, and the words for a
 * row's time. Until the Home screen's change all of it stood in
 * pages/notifications.page.ts.
 */

/** The five groups of the kinds; the Notifications page has one filter for each, and All. */
export type NotificationGroup = 'security' | 'chat' | 'cases' | 'vouching' | 'sites';

/** The five groups, which hold thirty-seven of the fifty-nine kinds (2026-11-25; wallet spec 4.22; the last three of Vouching are a business pod's, wallet spec 14.4, and in a business pod's wallet that group's filter reads Approval; the group Sites is the business sites' four kinds, wallet spec 16.6, the personal sites' three, wallet spec 19, the two of the comments under a post, wallet spec 20, the one of a payment on a business's site, wallet spec 21, and the two of a video in a post: videoPostSaved, which tells a pod that its video is posted on its site, and videoPostRefused, which tells it that its video was not posted). Which kinds make a group is the wallet's list: the masterpod knows no groups and is sent these kind names. A kind that is in no group shows under All only. Twenty-two kinds are in none: videoKeeperSaved and videoKeeperRefused, which tell a person that their video is among their keepers or was not saved, anotoolEntriesEnding, which tells a person that the oldest entries of one of their anoTools will be deleted in 30 days, toolMakerAnswered, which tells a person that Joy has answered them in the tool maker while their wallet was not connected, the five of the anoCloudTools: an invitation, the yes or the no to one, that the person was taken out of one, and that one was deleted, and the eight of anoShare: an invitation to see what a member shares, the yes or the no to one, that a member shared new keepers, that a keeper which the person shared has new comments, and that a video which the person shared is shared, was stopped by the picture check, or could not be shared, and the three of the events (the plan is forclaude/events-plan-1.md): that an event which the person is coming to has begun, was moved to another time, or was cancelled, and the two of anoCut, the wallet's video editor: anocutReady, which tells a person that their edited video is ready, and anocutFailed, which tells them that it could not be made. Their rows stand under All, with the bell. The group Chat also holds helpChatStarted, which tells a member that a moderator has started the chat of their help request. */
export const NOTIFICATION_GROUPS: Record<NotificationGroup, string[]> = {
  security: ['passkeyAdded', 'transferWaiting', 'recoveryMoveWaiting', 'recoveryCaseOpened', 'alertSettingsChanged'],
  chat: ['chatInvite', 'inviteAccepted', 'inviteDeclined', 'joinRequest', 'joinApproved', 'joinDeclined', 'helpChatStarted'],
  cases: ['tradeCaseOpened', 'disputeCaseOpened', 'caseScheduled', 'caseDecided', 'caseDismissed', 'recoveryCaseScheduled'],
  vouching: ['vouchRequest', 'vouchApproved', 'vouchDeclined', 'vouched', 'businessVouchApproved', 'businessVouchDeclined', 'businessPodApproved'],
  sites: ['businessReportUpheld', 'businessReportDismissed', 'sitePostTakenDown', 'anoCheckRestarted', 'siteFollowRequest', 'siteFollowApproved', 'siteFollowRejected', 'sitePostCommented', 'siteCommentAnswered', 'sitePaymentReceived', 'videoPostSaved', 'videoPostRefused'],
};

/** The icon of each group: a shield with a lock for Security, and for the four others the icon that the side menu has for Chat, Cases, Vouch requests and Sites. */
export const NOTIFICATION_ICONS: Record<NotificationGroup, string> = { security: 'shield_lock', chat: 'chat', cases: 'folder_shared', vouching: 'verified_user', sites: 'web' };

/** The group of a kind, null for a kind the wallet does not know. */
export function notificationGroupOf(kind: string): NotificationGroup | null {
  for (const group of Object.keys(NOTIFICATION_GROUPS) as NotificationGroup[]) if (NOTIFICATION_GROUPS[group].includes(kind)) return group;
  return null;
}

/** The icon of a row: its group's, and a bell for a kind the wallet does not know. */
export function notificationIconOf(kind: string): string {
  const group = notificationGroupOf(kind);
  return group ? NOTIFICATION_ICONS[group] : 'notifications';
}

/** A row's sentence (i18n: notifications). The five kinds of the anoCloudTools name who did it and the tool's title, which the masterpod wrote into the row, and four kinds of anoShare name who did it; every other kind has a sentence of its own, and a kind that the wallet does not know shows as it is. The three kinds of the events name the event: the masterpod's row holds the event's id alone, and `eventName` gives the name for it, from the event room in the chat list of the page that draws the row (events.service's nameOf). For a pod that is no longer in that room it gives null, and the row has the kind's own sentence, which names no event. */
export function notificationLabel(
  row: { kind: string; referenceId?: string; username?: string; title?: string },
  words: { labels: Record<string, string>; toolLabels: Record<string, (who: string, title: string) => string>; shareLabels: Record<string, (who: string) => string>; eventLabels: Record<string, (name: string) => string> },
  eventName: (eventId: string) => string | null = () => null,
): string {
  const ofEvent = Object.hasOwn(words.eventLabels, row.kind) ? words.eventLabels[row.kind] : undefined;
  if (ofEvent !== undefined) {
    const name = row.referenceId === undefined ? null : eventName(row.referenceId);
    return name === null ? (words.labels[row.kind] ?? row.kind) : ofEvent(name);
  }
  const ofTool = Object.hasOwn(words.toolLabels, row.kind) ? words.toolLabels[row.kind] : undefined;
  if (ofTool !== undefined) return ofTool(row.username ?? '', row.title ?? '');
  const ofShare = Object.hasOwn(words.shareLabels, row.kind) ? words.shareLabels[row.kind] : undefined;
  return ofShare === undefined ? (words.labels[row.kind] ?? row.kind) : ofShare(row.username ?? '');
}

/** The words for a row's time, as a page hands them (i18n: notifications). */
export interface NotificationTimeWords {
  justNow: string;
  minutesAgo: (n: number) => string;
  hoursAgo: (n: number) => string;
}

/** The time under a row's sentence (2026-11-25): "Just now" in the first minute, then "5 min ago", then "3 h ago" up to 24 hours, and after that as the chat list words a day, which the caller hands as `day` (chat.service's shortWhen): "Yesterday", the weekday within six days, else the date. A page that draws it reads the clock's minute (session.minute), so the words are drawn again each minute and at midnight. */
export function notificationWhen(iso: string, words: NotificationTimeWords, day: (iso: string) => string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return words.justNow;
  if (ms < 3_600_000) return words.minutesAgo(Math.floor(ms / 60_000));
  if (ms < 86_400_000) return words.hoursAgo(Math.floor(ms / 3_600_000));
  return day(iso);
}
