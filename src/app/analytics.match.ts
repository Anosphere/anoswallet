import { inject } from '@angular/core';
import { CanMatchFn } from '@angular/router';
import { ConfigService } from './services/config.service';

/**
 * The matcher of the analytics edition: yes when this proxy's edition is
 * "analytics". The one route that carries it is /analytics, the analytics
 * page, which is that edition's only page: the proxy of that edition
 * leads every other address of a page to /analytics (server/app.js), so
 * no other page of the wallet is opened there.
 *
 * It waits for the configuration (GET /api/config, read once), so the
 * analytics page is the right one from its first draw. The first page's
 * address carries no matcher, so the first page of the four other
 * editions is drawn as early as it was. In those editions the answer is
 * no, and /analytics is no page. When the configuration cannot be read,
 * the answer is no too: the wallet's first page then stands at this
 * address and says why, in the analytics edition too, until the page is
 * loaded again.
 */
export const analyticsEditionMatch: CanMatchFn = async () => {
  try {
    return (await inject(ConfigService).load()).edition === 'analytics';
  } catch {
    return false;
  }
};
