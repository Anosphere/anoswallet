import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { ConfigService } from './services/config.service';
import { SessionService } from './services/session.service';

/**
 * The two matchers of the business edition (wallet spec 14.2). A route that
 * carries one stands in front of the personal route with the same path in
 * app.routes.ts, and the router takes it when its matcher says yes; when it
 * says no, the router goes on to the personal route. So the personal pages
 * are the ones they were. Two routes carry a matcher with no personal
 * route behind them: /license, a business pod's License page, and
 * /payments, its Payments page. When the matcher says no, the path is
 * no page.
 */

/**
 * Yes at the business address: this proxy's edition is "business". It
 * waits for the configuration (GET /api/config, read once), so the page is
 * the right one from its first draw. When the configuration cannot be
 * read, nobody knows which Create page this address has, and a passkey
 * made on the wrong one opens nothing: the answer is then the first page,
 * where the next tap reads the configuration again.
 */
export const businessEditionMatch: CanMatchFn = async () => {
  const config = inject(ConfigService);
  const router = inject(Router);
  try {
    return (await config.load()).edition === 'business';
  } catch {
    return router.parseUrl('/');
  }
};

/**
 * Yes when the anoPod of this session is a business pod: its status
 * carries `business` (masterpod spec 39.6). A session is open a moment
 * before its first status is there (a log-in reads the profile and the
 * status after it opens the session), and the menu shows in that moment.
 * For that moment the edition answers: at the business address every
 * session is a business pod's, since no personal passkey logs in there,
 * and at the three other addresses none is. A session cannot be open
 * before the configuration is read, because both passkey steps read it.
 * The matcher asks nothing of the masterpod, so a tap on the menu's entry
 * never waits on it.
 */
export const businessPodMatch: CanMatchFn = () => isBusinessSession(inject(SessionService), inject(ConfigService));

/**
 * The rule of businessPodMatch as a function: true when the anoPod of this
 * session is a business pod, by its status when one is there and by the
 * edition in the moment before. The menu and the Notifications page ask
 * it for a word: a business pod is approved by the moderators and no seed
 * vouches for it, so its entry and its filter read "Approval" where a
 * person's read "Vouching" (wallet spec 14.3). It reads signals, so a
 * computed that calls it follows them.
 */
export function isBusinessSession(session: SessionService, config: ConfigService): boolean {
  return session.status() === null ? config.businessEdition() : session.business() !== null;
}
