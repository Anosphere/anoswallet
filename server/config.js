/**
 * The proxy's settings (wallet spec section 2), every one with a local
 * default so no env file is needed on this machine. Read once at boot. The
 * list variables are comma separated, in validator, keyholder and signing
 * server order; the browser only ever learns the three counts. EDITION
 * (12.1, 13.1, 14.1) picks the wallet, the moderator, the attestor, the
 * business or the analytics edition of the same app, or "anostore", in
 * which this program is no edition of the app: it serves the files of the
 * tools of the anoStore under the anoStore's own domain name and nothing
 * else (createStoreApp in server/app.js). ANOSTORE_URL is that domain
 * name, written as the URL of a tool with a star in the place of the
 * tool's folder name; RP_ID is the relying-party id of the
 * browser's two passkey ceremonies, which the business edition's unit sets
 * to its own address's name. The three lock numbers are the validators' (anossoftware's
 * network/testnet.env on the testnet) and reach the browser through
 * /api/config. SPENDING_REMINDER_ANOS is the limit of the spending account
 * reminder, in whole anos, and reaches the browser the same way.
 * LIVEKIT_URL is the media server's address, to which a page connects for
 * a video call: the masterpod's LIVEKIT_URL. This program reads it for one
 * thing, the page's content security policy, which names that address.
 */

function list(name, fallback) {
  return Object.freeze(
    (process.env[name] ?? fallback)
      .split(',')
      .map((url) => url.trim().replace(/\/+$/, ''))
      .filter((url) => url !== ''),
  );
}

function integer(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  if (!/^[1-9][0-9]*$/.test(value)) throw new Error(`${name} must be a positive integer, got "${value}"`);
  return Number(value);
}

/** A positive integer no larger than 100: a percent. */
function percent(name, fallback) {
  const value = integer(name, fallback);
  if (value > 100) throw new Error(`${name} must be 1 to 100, got "${value}"`);
  return value;
}

function url(name, fallback) {
  return (process.env[name] ?? fallback).replace(/\/+$/, '');
}

/** A variable that must be one of `allowed` when set; `fallback` when it is not. Anything else is refused at boot. */
function oneOf(name, allowed, fallback) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  if (!allowed.includes(value)) throw new Error(`${name} must be one of ${allowed.join(', ')}, got "${value}"`);
  return value;
}

/**
 * The media server's address: ws:// or wss://, a host and maybe a port,
 * with no path; a trailing slash is dropped. Null when the variable is
 * not set or empty: the page's policy then names no media server, and a
 * page cannot connect to one. Anything else is refused at boot.
 */
function mediaUrl(name) {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') return null;
  const address = value.trim().replace(/\/+$/, '');
  if (!/^wss?:\/\/[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?$/.test(address)) {
    throw new Error(`${name} must be ws:// or wss://, a host and maybe a port, with no path`);
  }
  return address;
}

/**
 * Where the files of the tools of the anoStore are served: the URL of a
 * tool with a star in the place of the tool's folder name, such as
 * https://*.example.com, so http:// or https://, a star, a dot, a domain
 * name and maybe a port, with no path; a trailing slash is dropped. The
 * port that the scheme has by itself, 443 for https and 80 for http, is
 * not named: a browser leaves it out of a page's origin, and the wallet's
 * page holds a tool's origin against this text letter for letter. Each
 * tool has a host name of its own under that domain name, its folder's
 * name in front, and with it an origin of its own. `fallback` when the
 * variable is unset. Anything else is refused at boot.
 */
function storeUrl(name, fallback) {
  const address = (process.env[name] ?? fallback).trim().replace(/\/+$/, '');
  if (!/^https?:\/\/\*\.[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?$/.test(address)) {
    throw new Error(`${name} must be http:// or https://, a star, a dot, a domain name in small letters and maybe a port, with no path, such as https://*.example.com`);
  }
  if (/:[0-9]+$/.test(address) && new URL(address.replace('*', 'a')).port === '') {
    throw new Error(`${name} must not name the port that its scheme has by itself, 443 for https and 80 for http: a browser leaves that port out of a page's origin`);
  }
  return address;
}

/** A variable's trimmed value; `fallback` when it is unset. An empty value is refused at boot. */
function text(name, fallback) {
  const value = process.env[name];
  if (value === undefined) return fallback;
  if (value.trim() === '') throw new Error(`${name} must not be empty`);
  return value.trim();
}

const ports = (from, count) => Array.from({ length: count }, (_, i) => `http://localhost:${from + i}`).join(',');

export const config = Object.freeze({
  port: integer('PORT', 4300),
  /** Which app this proxy serves (wallet spec 12.1, 13.1, 14.1): the wallet, the same app with the moderator or the attestor section switched on, the business edition, where a business pod is made and used, or the analytics edition, which is the analytics page and no other page of the wallet. With "anostore" it serves no app: it serves the files of the tools of the anoStore under the anoStore's own domain name, and nothing else. */
  edition: oneOf('EDITION', ['wallet', 'moderator', 'attestor', 'business', 'analytics', 'anostore'], 'wallet'),
  /** Where the files of the tools of the anoStore are served: the URL of a tool with a star in the place of the tool's folder name (storeUrl). A wallet page builds a tool's URL from it, the page's content security policy names it for the iframe of a tool and for a tool's picture, and in the edition "anostore" this program serves a tool's files for the host names that it covers. On this machine the tools are under anostore.localhost, which a browser takes for another site than localhost; on the servers it is the anoStore's own registered domain name, set in network/wallet.env. */
  anostoreUrl: storeUrl('ANOSTORE_URL', 'http://*.anostore.localhost:4305'),
  /** The WebAuthn relying-party id the browser registers and asserts under: the masterpod's RP_ID and, in the business edition, the masterpod's BUSINESS_RP_ID (wallet spec 14.1). localhost in development; on the servers wallet.anocloud.com, and business.wallet.anocloud.com for the business edition, whose unit sets it (deploy/wallet-business.service). */
  rpId: text('RP_ID', 'localhost'),
  masterpodUrl: url('MASTERPOD_URL', 'http://localhost:3100'),
  validatorUrls: list('VALIDATOR_URLS', ports(3001, 5)),
  keyholderUrls: list('KEYHOLDER_URLS', ports(3201, 5)),
  signingServerUrls: list('SIGNING_SERVER_URLS', 'http://localhost:3300'),
  shareThreshold: integer('SHARE_THRESHOLD', 3),
  /** How many of the listed keyholders must store a share for a deposit to go through, in percent (wallet spec 6); the browser rounds up and never goes below shareThreshold. */
  depositFloorPercent: percent('DEPOSIT_FLOOR_PERCENT', 80),
  /** No longer picks the validator (2026-11-10, wallet spec 2 and 8.3): the browser picks one of the listed validators per session, at random, and moves to the next one when it does not answer. The variable stays, and /api/config still answers it, for a tab loaded before that change, which posts to it; the browser's code no longer reads it. */
  defaultValidator: integer('DEFAULT_VALIDATOR', 1),
  /** The time locks on guarded and vault accounts and the offset, in minutes: the validators' numbers (wallet spec 2), answered to the browser by /api/config. The local defaults are this machine's validators'. */
  guardedLockMinutes: integer('GUARDED_LOCK_MINUTES', 1),
  vaultLockMinutes: integer('VAULT_LOCK_MINUTES', 2),
  lockOffsetMinutes: integer('LOCK_OFFSET_MINUTES', 1),
  /** The limit of the spending account reminder, in whole anos, answered to the browser by /api/config: after a login the wallet tells a person once when their spending accounts hold more than this many anos that are free to send. */
  spendingReminderAnos: integer('SPENDING_REMINDER_ANOS', 5000),
  /** The media server's address for video calls, the masterpod's LIVEKIT_URL, or null: the one address beyond this program's own that a wallet page may connect to (pagePolicy in server/app.js). */
  livekitUrl: mediaUrl('LIVEKIT_URL'),
  distDir: process.env.DIST_DIR ?? 'dist/wallet/browser',
  /** How long a backend has to answer, in milliseconds. */
  proxyTimeoutMs: 120_000,
  /** How long a connection kept open to a validator's doorman may sit unused before the proxy closes it, in milliseconds, and how long a new one may take to open (wallet spec 2). It has to stay under the doormen's own 15 seconds (keepalive_timeout in doormansoftware/deploy/nginx/doorman.conf), so the proxy is always the first to close and no call meets a closing connection. A validator whose machine cannot be reached answers 502 after this long. */
  validatorIdleMs: 10_000,
  /** How many unused connections, open and waiting for the next call, the proxy keeps per validator at most; one more that becomes free is closed at once. It is no limit on the calls under way: a call that finds no waiting connection opens a new one. */
  validatorIdleConnections: 32,
});

if (config.defaultValidator > config.validatorUrls.length) {
  throw new Error(`DEFAULT_VALIDATOR ${config.defaultValidator} but only ${config.validatorUrls.length} validators are listed`);
}

if (config.signingServerUrls.length === 0) {
  throw new Error('SIGNING_SERVER_URLS must list at least one signing server');
}
