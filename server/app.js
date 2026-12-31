import express from 'express';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { resolve } from 'node:path';
import { createProxyMiddleware } from 'http-proxy-middleware';

/**
 * The wallet's proxy (wallet spec section 2): the one origin the browser
 * talks to. /api/config tells the browser how many validators, keyholders
 * and signing servers there are, which edition this is (12.1), the
 * relying-party id, the three lock numbers, the deposit floor (wallet
 * spec 2) and the limit of the spending account reminder; everything else under
 * /api is forwarded to a backend with its prefix stripped, bodies
 * streamed, the backend's status and body returned unchanged; the rest is
 * the Angular build. Nothing is logged but 502s.
 *
 * The headers do not go through as received (2026-11-19, wallet spec 2).
 * Out to a backend go three of the browser's headers, the body's type, its
 * length and the Origin, and no other (KEPT_REQUEST_HEADERS). Back to the
 * browser come the backend's status, its body and one header, the length
 * (KEPT_ANSWER_HEADERS): the content type is written here, JSON or plain
 * text (ownAnswerHeaders), and every answer under /api carries this
 * program's own three headers (API_HEADERS). Connection is the proxy
 * library's own on every call: "close", or "keep-alive" on a call to a
 * validator (below).
 *
 * Every answer of this program carries the page's three safety headers,
 * the Angular build's files and the answers under /api alike
 * (PAGE_HEADERS; 2026-11-19, wallet spec 2), but for two kinds: the file
 * that an anoTool's frame loads carries two of them and no
 * X-Frame-Options, because the wallet's own page shows that one file in
 * a frame, and so does a file of a tool of the anoStore, whose page a
 * wallet page shows in a frame too (createStoreApp). The page
 * also gets its
 * content security policy (pagePolicy), which says where a wallet page
 * may take its scripts, style rules, fonts and pictures from; whether a
 * browser holds a page to it or only reports is said where createApp
 * sets it. The frame's file gets a policy of its own in its place
 * (framePolicy).
 *
 * One address this program answers itself, in front of the build's
 * files: GET /anotool-frame.html, the file that an anoTool's frame loads.
 * It is the build's file of that name with the build's anotool-kit.js
 * put into it (frameFile); the lines are where createApp answers it.
 *
 * The files under /anotool-libraries/ are the build's own too, and they
 * are handed out with a word of their own about keeping them: the
 * ready-made libraries that an anoTool's script can use, which a wallet
 * page fetches and hands into the tool's frame. The lines are where
 * createApp mounts them.
 *
 * Every proxy is mounted at the root with a pathFilter, so it sees the full
 * path (an app.use('/prefix') mount would strip the prefix before the
 * rewrite ran).
 *
 * The connections to the validators stay open (2026-11-11, wallet spec 2).
 * A call to a validator goes to its doorman on a connection that is open
 * and waiting when there is one, so it does not open a connection and set
 * up the encryption again. The proxy closes a connection that sat unused
 * for config.validatorIdleMs, 10 seconds, before the doorman closes it
 * after its own 15, and keeps at most config.validatorIdleConnections, 32,
 * unused ones per validator. For this the Connection header, on a call to
 * a validator, is set to keep-alive.
 * nginx in front of this proxy sends "Connection: close" with every call,
 * and passed on it would tell the doorman to close after its answer. The
 * masterpod, the keyholders and the signing servers get a new connection
 * for every call of an edition of the app. In its edition "anostore"
 * this program keeps its connections to the masterpod open
 * (createStoreApp).
 *
 * One address outside /api is asked of a backend too:
 * GET /stickers/<set>/<number>, the picture of a sticker, which a person
 * sends in a chat or as a comment under a post of a site. It is asked of
 * the masterpod and handed to the browser as a picture that the browser
 * keeps; the lines are where createApp mounts it.
 *
 * Three answers under /api go to the browser as a stream and with a type
 * of their own. The first (2026-11-24, wallet spec 4.18) is the masterpod's
 * answer to POST /api/masterpod/ask-joy, a message to Joy, the wallet's
 * AI. The second is its answer to POST
 * /api/masterpod/press-anotool-button when the pressed button of an
 * anoTool asks an AI model. The third is its answer to POST
 * /api/masterpod/ask-tool-maker, a message of a member in the tool
 * maker, where Joy makes an anoTool. The lines are handed on as the
 * masterpod writes them, so the browser shows an answer while it is being
 * written (ownStreamHeaders). Every other press of an anoTool's button is
 * answered as JSON, and goes on as every answer under /api does.
 *
 * A second address outside /api is asked of the masterpod (wallet spec
 * 4.27): GET /site-pictures/<post id>/<number>, one picture of a post on a
 * business pod's site. It goes the stickers' way, with a list of types and
 * a time of its own; the lines are where createApp mounts it. Since the
 * personal sites (wallet spec 19) the same address hands on a picture of
 * a personal site's post, which the masterpod answers as bytes of no
 * picture type: the picture encrypted to the site's key. The page fetches
 * those with its own code and opens them (connect-src 'self' lets it).
 *
 * A third address outside /api is asked of the masterpod: GET
 * /video-play/<a play's 64 hex characters>, a range of a video that a
 * member plays. The player that is built into a browser asks it, with a
 * Range header and no signature, and the play's 32 random bytes are what
 * lets a request in. The request's Range goes to the masterpod and the
 * masterpod's 206 comes back with its range and its length; the lines
 * are where createApp mounts it.
 *
 * A fourth address outside /api is asked of the masterpod: GET
 * /anocut-play/<a play's 64 hex characters>, a range of the video that
 * anoCut, the wallet's video editor, made for a member. It goes the way
 * of a video's play, with the play's bytes in a header of its own. The
 * browser's player asks it while the member watches the video, and the
 * wallet's own code asks it, range after range, when the member
 * downloads the video (connect-src 'self' lets it); the lines are where
 * createApp mounts it.
 *
 * The files of the tools of the anoStore are not served under an address
 * of the wallet. A tool of the anoStore is one folder of files that an
 * approved maker made and that a member adds in the wallet, and its
 * files are served under the anoStore's own domain name, each tool under
 * a host name of its own (config.anostoreUrl). This program serves them
 * when it is started with EDITION=anostore, and then it serves nothing
 * else: no page of the wallet and nothing under /api (createStoreApp).
 * Started as an edition of the app, it answers every address under
 * /anostore with a 404, so that no file of a tool can ever have the
 * wallet's origin.
 */

/**
 * The page's safety headers, on every answer of this program (wallet spec
 * 2). The values are the monitor's (monitorsoftware/server/app.js): the
 * browser does not guess a file's type, no other site's page may show the
 * wallet inside itself, and the browser tells no other site which wallet
 * page a person came from. Strict-Transport-Security is not here: nginx
 * adds it, where TLS is (deploy/nginx/wallet.conf). Two kinds of answer
 * go without X-Frame-Options: the file that an anoTool's frame loads,
 * which the wallet's own page shows in a frame (frameFile), and a file
 * of a tool of the anoStore, which this program serves in its edition
 * "anostore" alone (createStoreApp, with headers of its own:
 * STORE_HEADERS).
 */
const PAGE_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
});

/**
 * The page's content security policy (wallet spec 2): the monitor's, with
 * blob: added for pictures. Scripts run only from this program's own
 * files. 'unsafe-inline' for styles is what Angular Material needs. The
 * two Google hosts are the fonts. Pictures are the build's own files,
 * data: addresses (a selfie inside an answer and, since 2026-11-22, a
 * public room's picture) and blob: addresses (a picture opened in the
 * browser: images.ts, the camera, the recovery page, and on Joy's
 * page a picture that Joy made, since 2026-11-25, and a picture that
 * a member sends her, since 2026-11-26; and, since the business sites,
 * a picture picked for a new post, wallet spec 16.3; and, since the
 * personal sites, a picture of a personal site's post that the page
 * fetched and opened, wallet spec 19.3). Two more kinds
 * come from this program's own address, as the build's files do, so
 * 'self' covers them: a sticker's picture (/stickers) and, since the
 * business sites, a post's (/site-pictures, wallet spec 4.27). One kind
 * comes from another address: the picture of a tool of the anoStore,
 * the file icon.png of the tool's folder, which is served under the
 * tool's own host name (`anostoreUrl`, which names every tool's). Every
 * call goes to
 * /api on this address, but for two: the update check's read of the page
 * itself (wallet spec 8.1) and, since the personal sites, the page's own
 * fetch of an encrypted picture under /site-pictures (wallet spec 19.3).
 * The page's own code also reads the video that anoCut made, range after
 * range, under /anocut-play, when a member downloads it.
 * script-src 'self' needs a build that writes no
 * script into the page itself: inlineCritical is false in angular.json.
 * It also holds for a worker, since no rule here names workers: the
 * worker that encrypts a video call, and a personal site's live stream,
 * is a file of the build.
 *
 * One address beyond this program's own can stand in connect-src: the
 * media server's (config.livekitUrl), to which a page connects for a
 * video call and for a live stream of a site. It stands there twice,
 * once as it is, for the WebSocket, and once with http in the place of
 * ws, for the plain request that the library of the calls and the live
 * streams sends there when a connection has failed. Chrome does
 * not let the WebSocket's entry stand for both. With no media server
 * set, connect-src names this program's own address alone.
 *
 * media-src names what a player in a page may play: a play of a video,
 * which comes from this program's own address (/video-play, and
 * /anocut-play for the video that anoCut made), and an
 * address of the browser's own for a video that a member has just
 * picked, from which the page reads the video's length before a byte of
 * it is sent, and from which the Upload keepers page shows the video's
 * pictures while the member chooses the moment of its thumbnail.
 *
 * frame-src names what a frame in a wallet page may show: a file of
 * this program's own address, and a page of a tool of the anoStore under
 * the tool's own host name (`anostoreUrl`), and nothing else. An anoTool
 * is shown in a frame, and it can hold a script that a member had Joy
 * write. This rule is what stops that frame from sending itself to
 * another site, and from opening the phone's other apps: the one place
 * outside this program's own address that such a script can send its
 * frame to is a page of a tool of the anoStore. The wallet's page hears
 * whatever page stands in an anoTool's frame by the kit's messages
 * alone (src/app/anotool-frame.ts): the messages of anostore.js get no
 * answer there, and a tool's page that is written to send the kit's
 * own messages is answered as the anoTool's own page is. A tool of the
 * anoStore is its maker's program, and it can connect to the internet,
 * which an anoTool's own page cannot. A tool of the anoStore is shown
 * in a frame too, with the file index.html of its own folder as the
 * frame's page, and a tool that sends its own page to another site is
 * left with an empty page.
 * No later change may name more for frames than these two.
 */
function pagePolicy(livekitUrl, anostoreUrl) {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    `img-src 'self' data: blob: ${anostoreUrl}`,
    "media-src 'self' blob:",
    `frame-src 'self' ${anostoreUrl}`,
    livekitUrl === null ? "connect-src 'self'" : `connect-src 'self' ${livekitUrl} ${livekitUrl.replace(/^ws/, 'http')}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

/** The tag by which the build's anotool-frame.html loads the kit, the wallet's own code for an anoTool's page, as a second file. */
const KIT_TAG = '<script src="/anotool-kit.js"></script>';

/**
 * The content security policy of the file that an anoTool's frame loads.
 * An anoTool can hold a script that a member had Joy write, and this
 * policy and the frame's sandbox are what holds that script. The word
 * sandbox, without allow-same-origin, makes the page in the frame belong
 * to no address, also when somebody opens the file in a tab of its own:
 * so it is a stranger to the wallet's page, and reaches neither that
 * page nor what the browser keeps for the wallet's address. The page may
 * load, run and reach only what is named here. Two scripts run: the
 * kit, which stands in the file itself and is named by the SHA-256 hash
 * of its text (`kitHash`), and what the kit starts from a blob: address,
 * which is the tool's own script. The word 'self' is not used: in a page
 * that belongs to no address it names nothing in some browsers. No
 * address is named for a request, a form, a further frame or a worker,
 * and a picture can only be one that the wallet's page handed in as
 * bytes. Only the wallet's own page may show the file in a frame
 * (frame-ancestors).
 */
function framePolicy(kitHash) {
  return [
    'sandbox allow-scripts',
    "default-src 'none'",
    `script-src 'sha256-${kitHash}' blob:`,
    "style-src 'unsafe-inline'",
    'img-src blob: data:',
    "connect-src 'none'",
    "form-action 'none'",
    "frame-src 'none'",
    "worker-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'self'",
  ].join('; ');
}

/**
 * What this program sends as the file that an anoTool's frame loads:
 * the build's anotool-frame.html with the kit's text, the build's
 * anotool-kit.js, put into the file itself in the place of the tag that
 * loads it (KIT_TAG), and the policy that names that text by its hash. A
 * browser keeps a frame's file and asks whether it has changed, but
 * Chrome fetches a second file anew at every opening when a page that
 * belongs to no address asks for it: so the kit travels inside the one
 * file. The tag is cut out and the text put in its place with split and
 * join, never with a pattern replacement, which would read the dollar
 * signs of the kit's text as marks.
 *
 * Returns a function that gives { body, policy }, made anew when the
 * build's two files have changed, or null when the file cannot be made:
 * the build has no such files, the frame's file does not hold the tag
 * exactly once, or the kit's text cannot stand inside a script element
 * as it is. That is a text that holds the letters of an end tag of a
 * script or of the start of an HTML comment, either of which would end
 * the element early, or a carriage return or a NUL character, each of
 * which a browser reads as another character than the hash was worked
 * out from.
 */
function frameFile(dist) {
  const page = resolve(dist, 'anotool-frame.html');
  const kit = resolve(dist, 'anotool-kit.js');
  let made = null;
  let madeFrom = '';
  return () => {
    let from;
    try {
      from = [page, kit].map((file) => `${statSync(file).mtimeMs}:${statSync(file).size}`).join(' ');
    } catch {
      return null;
    }
    if (from === madeFrom) return made;
    const html = readFileSync(page, 'utf8');
    const text = readFileSync(kit, 'utf8').replace(/^﻿/, '');
    madeFrom = from;
    made = null;
    if (html.split(KIT_TAG).length !== 2 || /<\/script|<!--|\r|\0/i.test(text)) {
      console.log(`the anoTool frame's file cannot be made from ${page} and ${kit}`);
      return null;
    }
    made = {
      body: html.split(KIT_TAG).join(`<script>${text}</script>`),
      policy: framePolicy(createHash('sha256').update(text, 'utf8').digest('base64')),
    };
    return made;
  };
}

/**
 * The headers of every answer under /api, this program's own and a
 * backend's (wallet spec 2). An answer under /api is data for the wallet's
 * own code and never a page: the browser may not guess its type, may not
 * keep it, and, should a person open such an address, runs nothing in it
 * and gives it none of the wallet's rights (sandbox).
 */
const API_HEADERS = Object.freeze({
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox",
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
});

/**
 * The request headers that are left on a call before it is forwarded
 * (wallet spec 2). A backend gets three of the browser's headers: the
 * body's type, its length, and the Origin. Every other one stops here,
 * the cookies, the address of the page the person is on (Referer) and
 * the name of their browser among them. Connection stays for the proxy
 * library, which never passes it on as it came: it writes "close", or
 * "keep-alive" on a call to a validator (the comment of forward).
 */
const KEPT_REQUEST_HEADERS = new Set(['content-type', 'content-length', 'origin', 'connection']);

/** The one header of a backend's answer that goes back to the browser as it came. */
const KEPT_ANSWER_HEADERS = new Set(['content-length']);

/**
 * Called with a backend's answer before the proxy library copies its
 * headers to the browser: takes every header off it but the length, and
 * writes the content type itself, JSON when the backend said JSON and
 * plain text for anything else. So a backend cannot set a cookie, send
 * the browser to another address, or have its answer drawn as a page
 * under the wallet's address. The status and the body are not touched.
 */
function ownAnswerHeaders(proxyRes) {
  const json = /^application\/json\s*(;|$)/i.test(proxyRes.headers['content-type'] ?? '');
  for (const name of Object.keys(proxyRes.headers)) {
    if (!KEPT_ANSWER_HEADERS.has(name)) delete proxyRes.headers[name];
  }
  proxyRes.headers['content-type'] = json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8';
}

/**
 * The address of a sticker's picture at this program (2026-11-23, wallet
 * spec 4.16), with nothing before it and nothing after it: the set's
 * name, small letters, digits and hyphens, and the sticker's number, two
 * digits, as the masterpod has them (its spec, section 28).
 */
const STICKER_PATH = /^\/stickers\/[a-z0-9-]{1,32}\/[0-9]{2}$/;

/**
 * What a sticker's picture says to the browser about keeping it (wallet
 * spec 4.16): for a year, with no question in that time whether it has
 * changed. A picture never changes under its number; a sticker that is
 * drawn again gets a new number.
 */
const STICKER_KEEP = 'public, max-age=31536000, immutable';

/**
 * Called with the masterpod's answer to a sticker's picture, as
 * ownAnswerHeaders is under /api. Only one answer is handed on as a
 * picture: a 200 that the masterpod calls image/webp. It goes on as
 * image/webp with its length and STICKER_KEEP, and with no other header
 * of the masterpod's. Every other answer, a sticker that is not there
 * among them, goes on with its status and its body as JSON or plain
 * text, marked "no-store": the browser does not keep it and asks again
 * the next time the picture is to show.
 */
function ownPictureHeaders(proxyRes) {
  const picture = proxyRes.statusCode === 200 && /^image\/webp\s*(;|$)/i.test(proxyRes.headers['content-type'] ?? '');
  ownAnswerHeaders(proxyRes);
  if (picture) proxyRes.headers['content-type'] = 'image/webp';
  proxyRes.headers['cache-control'] = picture ? STICKER_KEEP : 'no-store';
}

/**
 * The address of a picture of a site's post at this program (wallet spec
 * 4.27), with nothing before it and nothing after it: the post's id, 64
 * small hex characters, and the picture's number in the post, 1 to 4, as
 * the masterpod has them (its spec, section 41).
 */
const SITE_PICTURE_PATH = /^\/site-pictures\/[0-9a-f]{64}\/[1-4]$/;

/**
 * What a post's picture says to the browser about keeping it (wallet spec
 * 4.27): for thirty days, with no question in that time whether it has
 * changed. A picture never changes under its address. A post that is
 * deleted or taken down is no longer handed out by the masterpod, and a
 * browser that already has one of its pictures keeps it for this long at
 * the most.
 */
const SITE_PICTURE_KEEP = 'public, max-age=2592000, immutable';

/**
 * What a library's file says to the browser about keeping it: for a
 * year, with no question in that time whether it has changed. A
 * library's file never changes under its name, which holds the
 * library's version: a new version is a new file.
 */
const LIBRARY_KEEP = 'public, max-age=31536000, immutable';

/** The three types a post's picture can have, as the masterpod stores them, and the one type under which it answers a picture of a personal site's post, which is encrypted to the site's key (wallet spec 19; masterpod spec 43.5): the one list of types that this program hands on under /site-pictures. */
const SITE_PICTURE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'];

/**
 * Called with the masterpod's answer to a post's picture, as
 * ownPictureHeaders is for a sticker's. Only one answer is handed on as a
 * picture: a 200 that the masterpod calls by one of the four types. It
 * goes on under that type with its length and SITE_PICTURE_KEEP, and with
 * no other header of the masterpod's. Every other answer, a picture that
 * is not there among them, goes on with its status and its body as JSON
 * or plain text, marked "no-store". An encrypted picture is kept by the
 * browser as a plain one is: what it keeps is the encrypted bytes.
 */
function ownSitePictureHeaders(proxyRes) {
  // The type's name alone, without what may follow a semicolon. The second half takes a hyphen: application/octet-stream has one.
  const named = /^([a-z]+\/[a-z-]+)\s*(;|$)/i.exec(proxyRes.headers['content-type'] ?? '');
  const type = proxyRes.statusCode === 200 && named !== null && SITE_PICTURE_TYPES.includes(named[1].toLowerCase()) ? named[1].toLowerCase() : null;
  ownAnswerHeaders(proxyRes);
  if (type !== null) proxyRes.headers['content-type'] = type;
  proxyRes.headers['cache-control'] = type !== null ? SITE_PICTURE_KEEP : 'no-store';
}

/**
 * Called with the masterpod's answer to a message for Joy, the wallet's AI
 * (2026-11-24, wallet spec 4.18), with its answer to a press of an
 * anoTool's button, and with its answer to a message in the tool maker,
 * as ownAnswerHeaders is for every other answer under /api. The masterpod
 * writes the answer to a message for Joy, the answer to a press of a
 * button that asks an AI model, and the answer to a message in the tool
 * maker as a stream: lines
 * of JSON, sent one by one while the answer is being written, with status
 * 200 and the type application/x-ndjson. Only such an answer is handed on
 * as a stream: its type goes on as "application/x-ndjson; charset=utf-8",
 * and it carries "X-Accel-Buffering: no", which tells nginx in front of
 * this program to hand each piece to the browser as it comes. Without it
 * nginx collects an answer before it sends it, and the words would show
 * all at once at the end. nginx keeps that header to itself. This program
 * holds nothing back either way: a forward hands on each piece as it
 * arrives. Every other answer on those three paths, a refusal and the
 * answer to a press that asks no model among them, goes on as every answer
 * under /api does, JSON or plain text.
 */
function ownStreamHeaders(proxyRes) {
  const lines = proxyRes.statusCode === 200 && /^application\/x-ndjson\s*(;|$)/i.test(proxyRes.headers['content-type'] ?? '');
  ownAnswerHeaders(proxyRes);
  if (!lines) return;
  proxyRes.headers['content-type'] = 'application/x-ndjson; charset=utf-8';
  proxyRes.headers['x-accel-buffering'] = 'no';
}

/**
 * The address of a play of a video at this program, with nothing before
 * it and nothing after it: the play's 32 random bytes as 64 small hex
 * characters, as the masterpod made them.
 */
const VIDEO_PLAY_PATH = /^\/video-play\/([0-9a-f]{64})$/;

/**
 * The address of a play of the video that anoCut made, at this program,
 * with nothing before it and nothing after it: the play's 32 random bytes
 * as 64 small hex characters, as the masterpod made them.
 */
const ANOCUT_PLAY_PATH = /^\/anocut-play\/([0-9a-f]{64})$/;

/**
 * For how long this program holds its answer back when the masterpod
 * hands no range out, in milliseconds: the play is not there or its time
 * is over (404), or the masterpod or its bucket did not answer. Safari's
 * player tells its page nothing of such an answer and asks the same
 * address again at once, about 280 times a second, whatever the answer
 * is. Held back, the answer brings one request every few seconds, until
 * the wallet's page has taken the address from the player.
 */
const VIDEO_HOLD_MS = 10_000;

/** Answers a request of a play with a status and no body, VIDEO_HOLD_MS from now. A caller that has gone meanwhile is answered nothing. */
function answerHeldBack(res, status) {
  setTimeout(() => {
    if (!res.headersSent && !res.writableEnded) res.status(status).end();
  }, VIDEO_HOLD_MS);
}

/** The headers of the masterpod's answer to a play that go on to the browser, and no other. */
const VIDEO_ANSWER_HEADERS = ['content-length', 'content-range', 'accept-ranges'];

/**
 * Called with the masterpod's answer to a request of a play, which this
 * program hands on itself. A 206 goes on as video/mp4 with its range and
 * its length, each piece as it arrives: nginx is told to collect nothing
 * of it (X-Accel-Buffering: no), so no byte of a video lies in a file of
 * nginx's. A 416, for a range that the video has not, goes on at once
 * with the video's length. Every other answer goes on with its status
 * and no body after VIDEO_HOLD_MS: a 404, the masterpod's word for a
 * play that is not there or whose time is over, and a 503 among them. No
 * answer is kept by a browser (Cache-Control: no-store, set where the
 * address is mounted).
 */
function ownVideoAnswer(proxyRes, req, res) {
  const status = proxyRes.statusCode;
  if (status === 206) {
    res.status(206);
    res.set('Content-Type', 'video/mp4');
    for (const name of VIDEO_ANSWER_HEADERS) {
      if (proxyRes.headers[name] !== undefined) res.set(name, proxyRes.headers[name]);
    }
    res.set('X-Accel-Buffering', 'no');
    proxyRes.pipe(res);
    return;
  }
  // The masterpod's body, if it sent one, is read to its end and not handed on.
  proxyRes.resume();
  if (status === 416) {
    if (proxyRes.headers['content-range'] !== undefined) res.set('Content-Range', proxyRes.headers['content-range']);
    res.status(416).end();
    return;
  }
  answerHeldBack(res, status);
}

/**
 * The path of a file of a tool of the anoStore under the tool's own host
 * name: the file's path inside the tool's folder, as the masterpod has
 * it. A question mark and what follows it are not part of the path.
 */
const STORE_FILE_PATH = /^\/((?:[a-z0-9][a-z0-9._-]*\/)*[a-z0-9][a-z0-9._-]*)$/;

/**
 * What the page of a tool of the anoStore may do: the values of the
 * sandbox attribute of the iframe that a wallet page shows it in
 * (src/app/anostore-frame.ts), and of the sandbox rule in the policy of
 * each of the tool's files. A page gets only what both allow, so the two
 * are the same words. With allow-same-origin the page has the origin of
 * its own URL, which is the tool's own host name under the anoStore's
 * domain name and never a name of the wallet: so the same-origin policy
 * keeps it away from the wallet's page and from what the browser keeps
 * for the wallet's origin, and the browser keeps the tool's files as it
 * keeps any site's.
 */
const ANOSTORE_SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals allow-forms allow-pointer-lock allow-orientation-lock';

/**
 * What a file of a tool of the anoStore says to the browser about keeping
 * it: the browser may keep the file, and before each use it asks whether
 * the file has changed. A tool of the anoStore can be updated, so a file
 * can change under its URL. The browser asks with the file's ETag, and
 * for a file that has not changed the answer is 304 with no body.
 */
const ANOSTORE_KEEP = 'no-cache';

/**
 * The headers of every answer of this program in its edition "anostore":
 * two of the page's three safety headers. X-Frame-Options is not among
 * them, because a wallet page shows a tool in an iframe and a tool's
 * page may show another file of its folder in an iframe of its own.
 */
const STORE_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
});

/** How many connections to the masterpod this program keeps open at the most in its edition "anostore", for the files of all tools together. A request that finds all of them at work waits for one to be free. */
const STORE_CONNECTIONS = 32;

/** How long a connection to the masterpod that this program keeps open in its edition "anostore" may sit unused before the program closes it, in milliseconds, and how long a new one may take to open. It has to stay under the 30 seconds after which a doorman in front of the masterpod closes a connection on which nothing came (timeout client in the doormen's haproxy.cfg), so that this program is always the first to close and no request meets a closing connection. */
const STORE_IDLE_MS = 10_000;

/** The type that a file of a tool of the anoStore is sent with, by its ending. A file with another ending is sent as application/octet-stream. */
const ANOSTORE_TYPES = Object.freeze({
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  md: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  otf: 'font/otf',
  wasm: 'application/wasm',
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  pdf: 'application/pdf',
});

/** The type of the file at `path`, by its ending. */
function storeFileType(path) {
  const ending = /\.([a-z0-9]+)$/.exec(path);
  return (ending !== null && ANOSTORE_TYPES[ending[1]]) || 'application/octet-stream';
}

/**
 * Called with the masterpod's answer to a file of a tool of the anoStore,
 * which this program hands on itself. A 200 and a 206 go on with the
 * file's type, which this program writes by the file's ending, with the
 * length and the range as the masterpod said them, with the file's ETag
 * as the masterpod said it, and with ANOSTORE_KEEP; the bytes go on as
 * they arrive. When the masterpod's answer breaks off before it is
 * whole, as it does when the file was updated while it was being sent,
 * the browser's answer is cut at once, so that the browser has a
 * download that broke off and does not wait for bytes that never come.
 * A 304, the masterpod's answer to a browser that asked
 * whether the file has changed when it has not, goes on with the ETag
 * and ANOSTORE_KEEP and no body. A 416, for a range that the file has
 * not, goes on with the file's length. Every other answer goes on as a
 * 404 for a file that is not there and as a 502 for anything else, with
 * no body, and is not kept by a browser (Cache-Control: no-store, set
 * where the files are mounted). An answer that is no file goes out
 * without Access-Control-Allow-Origin.
 */
function ownStoreFileAnswer(proxyRes, req, res) {
  const status = proxyRes.statusCode;
  if (status === 200 || status === 206 || status === 304) {
    res.status(status);
    res.set('Cache-Control', ANOSTORE_KEEP);
    if (proxyRes.headers.etag !== undefined) res.set('ETag', proxyRes.headers.etag);
    if (status === 304) {
      proxyRes.resume();
      res.end();
      return;
    }
    res.set('Content-Type', storeFileType(req.anostoreFile.path));
    for (const name of ['content-length', 'content-range', 'accept-ranges']) {
      if (proxyRes.headers[name] !== undefined) res.set(name, proxyRes.headers[name]);
    }
    // pipe ends the browser's answer only when the masterpod's ends whole.
    proxyRes.once('close', () => {
      if (!proxyRes.complete) res.destroy();
    });
    proxyRes.pipe(res);
    return;
  }
  // The masterpod's body, if it sent one, is read to its end and not handed on.
  proxyRes.resume();
  res.removeHeader('Access-Control-Allow-Origin');
  if (status === 416 && proxyRes.headers['content-range'] !== undefined) res.set('Content-Range', proxyRes.headers['content-range']);
  res.status(status === 416 || status === 404 ? status : 502).end();
}

/** 502 { error: "<who> unavailable" } when a backend does not answer. */
function unavailable(who) {
  return (err, req, res) => {
    console.log(`502 ${who} unavailable: ${req.method} ${req.originalUrl}: ${err.message}`);
    if (!res.headersSent) res.status(502).json({ error: `${who} unavailable` });
    else res.end();
  };
}

/**
 * A proxy to `target` for the paths `prefix` matches (a RegExp anchored at
 * the start), the matched prefix cut off and `replacement` put in its place
 * ('' by default, so /api/masterpod/unlock becomes /unlock); `method`, when
 * given, limits it to that method (the two signing server routes). With
 * changeOrigin the Host header, and with it the TLS server name, become the
 * target's, so the masterpod's certificate for api.anocloud.com and the
 * doormen's certificates for their addresses verify; the browser's Origin
 * header is forwarded as received. Of the browser's other headers only the
 * body's type and its length go with it (KEPT_REQUEST_HEADERS).
 *
 * `agent`, when given (the validators), is the agent the calls go out
 * through, one of the two createApp makes. It keeps a connection open after
 * a call, for the next call to the same address; it closes a connection
 * that sat unused for config.validatorIdleMs, and gives a new one that long
 * to open; it keeps at most config.validatorIdleConnections unused ones per
 * address. With it the outgoing Connection header is set to keep-alive.
 * http-proxy copies the incoming headers onto the outgoing call, and nginx
 * in front of this proxy sends "Connection: close" with every call, so the
 * agent alone would keep nothing open: the far end would still be told to
 * close after its answer. Without an agent (the masterpod, the keyholders,
 * the signing servers) http-proxy opens a new connection for every call and
 * sends "Connection: close".
 *
 * `answerHeaders` is what is called with the backend's answer before its
 * headers go to the browser: ownAnswerHeaders, unless another is given
 * (2026-11-24: ownStreamHeaders for a message to Joy; it is given for a
 * press of an anoTool's button and for a message in the tool maker too).
 */
function forward(config, target, who, prefix, replacement = '', method = null, agent = null, answerHeaders = ownAnswerHeaders) {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    proxyTimeout: config.proxyTimeoutMs,
    timeout: config.proxyTimeoutMs,
    pathFilter: (path, req) => prefix.test(path) && (method === null || req.method === method),
    pathRewrite: (path) => path.replace(prefix, replacement) || '/',
    on: { error: unavailable(who), proxyRes: answerHeaders },
    ...(agent === null ? {} : { agent, headers: { connection: 'keep-alive' } }),
  });
}

/** 404 for a numbered backend the list does not have: /api/anos/9/... */
function unknownNumber(kind, who, count) {
  return (req, res, next) => {
    const match = new RegExp(`^/api/${kind}/([0-9]+)(?:/|$)`).exec(req.path);
    if (match && !(Number(match[1]) >= 1 && Number(match[1]) <= count)) {
      res.status(404).json({ error: `unknown ${who}` });
      return;
    }
    next();
  };
}

/** The address of the analytics page, the one page of the analytics edition (src/app/analytics.match.ts). In that edition every other address of a page leads to it. */
const ANALYTICS_PAGE = '/analytics';

/**
 * The host names of the tools of the anoStore, from the setting that
 * names them (config.anostoreUrl, such as https://*.example.com): a
 * pattern that takes a host name of that form and gives the name of the
 * tool's folder, the host name's first part. The folder's name is in the
 * masterpod's form, 1 to 40 small letters, digits and hyphens with a
 * letter or a digit first. The setting's scheme and port are not looked
 * at here: nginx in front of this program hands on the host name alone.
 */
function storeHosts(anostoreUrl) {
  const domain = new URL(anostoreUrl.replace('*', 'a')).hostname.slice(2);
  return new RegExp(`^([a-z0-9][a-z0-9-]{0,39})\\.${domain.replace(/\./g, '\\.')}$`);
}

/**
 * What this program sends as anostore.js, the anoStore's own script,
 * which is the same for every tool: the build's file of that name, with
 * an ETag that is the SHA-256 of its bytes, so that both wallet servers
 * hand out the same ETag for the same build. Returns a function that
 * gives { body, etag }, made anew when the build's file has changed, or
 * null when the build has no such file.
 */
function storeScript(file) {
  let made = null;
  let madeFrom = '';
  return () => {
    let from;
    try {
      const { mtimeMs, size } = statSync(file);
      from = `${mtimeMs}:${size}`;
    } catch {
      return null;
    }
    if (from !== madeFrom) {
      const body = readFileSync(file);
      made = { body, etag: `"${createHash('sha256').update(body).digest('hex')}"` };
      madeFrom = from;
    }
    return made;
  };
}

/**
 * This program in its edition "anostore": it serves the files of the
 * tools of the anoStore, and nothing else. A tool of the anoStore is one
 * folder of files that an approved maker made, which the masterpod holds
 * in its database. Each tool has a host name of its own, its folder's
 * name in front of the anoStore's domain name (config.anostoreUrl), and
 * with it an origin of its own, which is never the wallet's.
 *
 * GET <the tool's host name>/<path> is asked of the masterpod as
 * /anostore-file/<the folder's name>/<path>, a read that needs no login:
 * a tool's files are the same for everybody. The folder's name is read
 * from the request's Host header, which this program checks itself: a
 * host name that is not a tool's is answered 404. Three of the browser's
 * headers go with the ask: Range, for a sound or a video file that a
 * player asks for in parts; If-None-Match, by which a browser that has
 * kept a file asks whether it has changed; and If-Range. The answer is
 * handed on by ownStoreFileAnswer: a file goes out with its ETag, which
 * is the SHA-256 of its bytes, and with ANOSTORE_KEEP, and a file that
 * has not changed is answered 304 with no body. This program keeps no
 * file and writes none.
 *
 * A tool's file is not a page of the wallet. It goes out with two of the
 * page's safety headers (STORE_HEADERS); with a policy whose one rule is
 * sandbox (ANOSTORE_SANDBOX), so that a tool's page may load, run and
 * reach anything of its own and has the tool's own origin, also when
 * somebody opens a file's URL in a tab; and with
 * Access-Control-Allow-Origin: *, because a tool's files are public and
 * a page that a tool shows in a sandboxed iframe of its own is a
 * stranger to them. For the path anostore.js this program sends the
 * build's own file, the same for every tool, whatever file of that name
 * the tool's folder holds. Whatever else is asked, a path of another
 * form, a method other than GET or HEAD and an ask that brings a body,
 * is a 404 with no body that the browser does not keep. No page of the
 * wallet and nothing under /api is served here.
 *
 * The connections to the masterpod stay open, as those to the validators
 * do in the app's editions (the comment of forward): a tool's page asks
 * for each of its files at every opening, hundreds of requests at one
 * moment for a large tool, and each would otherwise open a connection
 * and set up the encryption anew. A connection that sat unused for
 * STORE_IDLE_MS is closed, and at most STORE_CONNECTIONS are open at one
 * moment: a request beyond those waits for one to be free, so a rush of
 * first openings of a large tool asks the masterpod for no more files at
 * one moment than that.
 */
function createStoreApp(config) {
  const app = express();
  app.disable('x-powered-by');

  const hosts = storeHosts(config.anostoreUrl);
  const script = storeScript(resolve(config.distDir, 'anostore.js'));
  const agent = new (config.masterpodUrl.startsWith('https:') ? https : http).Agent({
    keepAlive: true,
    timeout: STORE_IDLE_MS,
    maxSockets: STORE_CONNECTIONS,
    maxFreeSockets: STORE_CONNECTIONS,
  });

  app.use((req, res, next) => {
    res.set(STORE_HEADERS);
    res.set('Cache-Control', 'no-store');
    const host = hosts.exec(String(req.headers.host ?? '').toLowerCase().replace(/:[0-9]+$/, ''));
    const length = req.headers['content-length'];
    const bodiless = req.headers['transfer-encoding'] === undefined && (length === undefined || length === '0');
    const file = host !== null && (req.method === 'GET' || req.method === 'HEAD') && bodiless ? STORE_FILE_PATH.exec(req.originalUrl.split('?')[0]) : null;
    if (file === null) {
      res.status(404).end();
      return;
    }
    res.set('Content-Security-Policy', `sandbox ${ANOSTORE_SANDBOX}`);
    res.set('Access-Control-Allow-Origin', '*');
    if (file[1] === 'anostore.js') {
      const own = script();
      if (own === null) {
        res.status(404).type('text/plain').send('no anostore.js in this build');
        return;
      }
      // The browser keeps it and asks each time whether it has changed: it changes with a build of the wallet.
      res.set('Cache-Control', ANOSTORE_KEEP);
      res.set('ETag', own.etag);
      res.type('text/javascript; charset=utf-8').send(own.body);
      return;
    }
    const kept = {};
    for (const name of ['range', 'if-none-match', 'if-range']) {
      if (typeof req.headers[name] === 'string') kept[name] = req.headers[name];
    }
    for (const name of Object.keys(req.headers)) {
      if (name !== 'connection') delete req.headers[name];
    }
    Object.assign(req.headers, kept);
    req.anostoreFile = { folder: host[1], path: file[1] };
    next();
  });
  app.use(
    createProxyMiddleware({
      target: config.masterpodUrl,
      changeOrigin: true,
      proxyTimeout: config.proxyTimeoutMs,
      timeout: config.proxyTimeoutMs,
      pathRewrite: (path, req) => `/anostore-file/${req.anostoreFile.folder}/${req.anostoreFile.path}`,
      selfHandleResponse: true,
      agent,
      headers: { connection: 'keep-alive' },
      on: {
        error: (err, req, res) => {
          console.log(`502 masterpod unavailable: ${req.method} ${req.anostoreFile.folder} ${req.originalUrl}: ${err.message}`);
          if (!res.headersSent) {
            res.removeHeader('Access-Control-Allow-Origin');
            res.status(502).end();
          } else res.end();
        },
        proxyRes: ownStoreFileAnswer,
      },
    }),
  );
  return app;
}

export function createApp(config) {
  // Started with EDITION=anostore, this program is no edition of the app:
  // it serves the files of the tools of the anoStore and nothing else.
  if (config.edition === 'anostore') return createStoreApp(config);

  const app = express();
  app.disable('x-powered-by');

  // The page's safety headers on every answer (PAGE_HEADERS), and with
  // them the page's content security policy (pagePolicy), in force: the
  // browser blocks what the policy does not allow. Under /api the lines
  // below write API_HEADERS's own policy over it.
  const policy = pagePolicy(config.livekitUrl, config.anostoreUrl);
  app.use((req, res, next) => {
    res.set(PAGE_HEADERS);
    res.set('Content-Security-Policy', policy);
    next();
  });

  // The file that an anoTool's frame loads (frameFile), answered here and
  // not from the build's files: with its own policy in the place of the
  // page's, and with no X-Frame-Options, because the wallet's own page
  // shows this one file in a frame. The browser keeps it and asks each
  // time whether it has changed (no-cache); the mark that it asks with,
  // the ETag, is worked out from the file's bytes, so both wallet servers
  // hand out the same mark for the same build. A build without the two
  // files is a 404 here; so is a build whose two files cannot be put
  // together, and that one writes a line into the log.
  const frame = frameFile(resolve(config.distDir));
  app.get('/anotool-frame.html', (req, res) => {
    const file = frame();
    if (file === null) {
      res.status(404).type('text/plain').send('no anoTool frame in this build');
      return;
    }
    res.removeHeader('X-Frame-Options');
    res.set('Content-Security-Policy', file.policy);
    res.set('Cache-Control', 'no-cache');
    res.type('html').send(file.body);
  });

  // The headers of every answer under /api (API_HEADERS).
  app.use('/api', (req, res, next) => {
    res.set(API_HEADERS);
    next();
  });

  // No express.json in front of the proxies: bodies stream through as they
  // are, so a 70 MB bucket request passes untouched.
  app.get('/api/config', (req, res) => {
    res.json({
      validators: config.validatorUrls.length,
      keyholders: config.keyholderUrls.length,
      signingServers: config.signingServerUrls.length,
      shareThreshold: config.shareThreshold,
      depositFloorPercent: config.depositFloorPercent,
      defaultValidator: config.defaultValidator,
      edition: config.edition,
      rpId: config.rpId,
      guardedLockMinutes: config.guardedLockMinutes,
      vaultLockMinutes: config.vaultLockMinutes,
      lockOffsetMinutes: config.lockOffsetMinutes,
      spendingReminderAnos: config.spendingReminderAnos,
      anostoreUrl: config.anostoreUrl,
    });
  });
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  // What is forwarded takes only the kept request headers with it. The two
  // routes above are answered before this and read no header.
  app.use('/api', (req, res, next) => {
    for (const name of Object.keys(req.headers)) {
      if (!KEPT_REQUEST_HEADERS.has(name)) delete req.headers[name];
    }
    next();
  });

  // The validators' two agents (the comment of forward), one for http
  // addresses and one for https addresses, made once and shared by every
  // call of this process.
  const kept = { keepAlive: true, timeout: config.validatorIdleMs, maxFreeSockets: config.validatorIdleConnections };
  const httpAgent = new http.Agent(kept);
  const httpsAgent = new https.Agent(kept);

  // A message to Joy (2026-11-24, wallet spec 4.18), in front of the
  // masterpod's other paths: POST /api/masterpod/ask-joy is forwarded as
  // they are, to /ask-joy, and its answer goes to the browser as the stream
  // the masterpod writes (ownStreamHeaders). The proxy library's two time
  // limits end a call on which nothing moved for config.proxyTimeoutMs,
  // and the masterpod sends an empty line every 10 seconds while an
  // answer is under way, so an answer that takes minutes is not cut.
  // A press of an anoTool's button, POST
  // /api/masterpod/press-anotool-button, goes the same way: the masterpod
  // answers it as such a stream when the button asks an AI model, and as
  // JSON otherwise, which ownStreamHeaders hands on as every other answer.
  // And so goes a message in the tool maker, POST
  // /api/masterpod/ask-tool-maker: the masterpod answers a message that it
  // took as such a stream, with its empty line every 10 seconds, and a
  // message that it refused as JSON.
  app.use(forward(config, config.masterpodUrl, 'masterpod', /^\/api\/masterpod(?=\/ask-joy(?:\?|$))/, '', 'POST', null, ownStreamHeaders));
  app.use(forward(config, config.masterpodUrl, 'masterpod', /^\/api\/masterpod(?=\/press-anotool-button(?:\?|$))/, '', 'POST', null, ownStreamHeaders));
  app.use(forward(config, config.masterpodUrl, 'masterpod', /^\/api\/masterpod(?=\/ask-tool-maker(?:\?|$))/, '', 'POST', null, ownStreamHeaders));
  app.use(forward(config, config.masterpodUrl, 'masterpod', /^\/api\/masterpod(?=\/|$)/));
  config.validatorUrls.forEach((target, i) => {
    const agent = target.startsWith('https:') ? httpsAgent : httpAgent;
    app.use(forward(config, target, `validator ${i + 1}`, new RegExp(`^/api/anos/${i + 1}(?=/|$)`), '', null, agent));
  });
  app.use(unknownNumber('anos', 'validator', config.validatorUrls.length));
  config.keyholderUrls.forEach((target, i) => {
    app.use(forward(config, target, `keyholder ${i + 1}`, new RegExp(`^/api/keyholder/${i + 1}(?=/|$)`)));
  });
  app.use(unknownNumber('keyholder', 'keyholder', config.keyholderUrls.length));
  config.signingServerUrls.forEach((target, i) => {
    app.use(forward(config, target, `signing server ${i + 1}`, new RegExp(`^/api/sign/${i + 1}/public-keys$`), '/public-keys', 'GET'));
    app.use(forward(config, target, `signing server ${i + 1}`, new RegExp(`^/api/sign/${i + 1}$`), '/sign', 'POST'));
  });
  app.use(unknownNumber('sign', 'signing server', config.signingServerUrls.length));

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not Found', path: req.originalUrl });
  });

  // The stickers' pictures (2026-11-23, wallet spec 4.16), in front of the
  // build's files and outside /api, where every answer is JSON or plain
  // text that the browser may not keep. GET /stickers/<set>/<number> is
  // asked of the masterpod as /sticker-picture/<set>/<number>, a read that
  // needs no login: a sticker is the same for everybody. None of the
  // browser's headers goes with the ask. So the question whether a picture
  // has changed (If-None-Match) never reaches the masterpod, which then
  // always answers with the whole picture, and this program hands out no
  // ETag to ask with. Whatever is under /stickers and is not answered as a
  // picture is marked "no-store": an answer of the masterpod's that is no
  // picture (ownPictureHeaders), a masterpod that does not answer (502),
  // and an address of another form or a method other than GET (404).
  app.use('/stickers', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    for (const name of Object.keys(req.headers)) {
      if (name !== 'connection') delete req.headers[name];
    }
    next();
  });
  app.use(
    createProxyMiddleware({
      target: config.masterpodUrl,
      changeOrigin: true,
      proxyTimeout: config.proxyTimeoutMs,
      timeout: config.proxyTimeoutMs,
      pathFilter: (path, req) => req.method === 'GET' && STICKER_PATH.test(req.url),
      pathRewrite: (path) => path.replace(/^\/stickers\//, '/sticker-picture/'),
      on: { error: unavailable('masterpod'), proxyRes: ownPictureHeaders },
    }),
  );
  app.use('/stickers', (req, res) => {
    res.status(404).json({ error: 'Not Found', path: req.originalUrl });
  });

  // The pictures of the posts on business pods' sites (wallet spec 4.27)
  // and, since the personal sites, the encrypted pictures of the posts on
  // personal sites (wallet spec 19.5), the stickers' way:
  // GET /site-pictures/<post id>/<number> is asked of
  // the masterpod as /site-post-picture/<post id>/<number>, a read that
  // needs no login. Whoever has a picture's address can open that picture
  // (of a personal site's post: gets its encrypted bytes, which only a
  // wallet that holds the site's key opens);
  // the address holds the post's id, which the masterpod hands out only
  // inside a signed request: in the list of a site's posts, in its
  // answer to the owner's own new post, in the list of a pod's anoBox
  // and of its folders, and as the reference of two notifications, the
  // one that tells a business of a take-down and the one that tells a
  // site's own pod of new comments. None of the browser's headers goes with the
  // ask. Whatever is under /site-pictures and is not a 200 under one of
  // the four types of SITE_PICTURE_TYPES is marked "no-store": an answer
  // of the masterpod's of another kind (ownSitePictureHeaders), a masterpod
  // that does not answer (502), and
  // an address of another form or a method other than GET (404). An ask
  // that brings a body is answered 404 here and never handed on: the proxy
  // would write the body's bytes after the ask, onto the connection to the
  // masterpod.
  app.use('/site-pictures', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const length = req.headers['content-length'];
    if (req.headers['transfer-encoding'] !== undefined || (length !== undefined && length !== '0')) {
      res.status(404).json({ error: 'Not Found', path: req.originalUrl });
      return;
    }
    for (const name of Object.keys(req.headers)) {
      if (name !== 'connection') delete req.headers[name];
    }
    next();
  });
  app.use(
    createProxyMiddleware({
      target: config.masterpodUrl,
      changeOrigin: true,
      proxyTimeout: config.proxyTimeoutMs,
      timeout: config.proxyTimeoutMs,
      pathFilter: (path, req) => req.method === 'GET' && SITE_PICTURE_PATH.test(req.url),
      pathRewrite: (path) => path.replace(/^\/site-pictures\//, '/site-post-picture/'),
      on: { error: unavailable('masterpod'), proxyRes: ownSitePictureHeaders },
    }),
  );
  app.use('/site-pictures', (req, res) => {
    res.status(404).json({ error: 'Not Found', path: req.originalUrl });
  });

  // A play of a video, in front of the build's files and outside /api:
  // GET /video-play/<the play's 64 hex characters> is asked of the
  // masterpod as GET /video-play, with the play's characters in the
  // header X-Video-Play and not in the address, so that the request log
  // of the doormen in front of the masterpod, which writes every
  // address, holds none that plays a video. Of the browser's headers
  // only Range goes with the ask. The answer is handed on by
  // ownVideoAnswer. A masterpod that does not answer is a 502 with no
  // body, held back as that function holds a 404 back. Whatever else is
  // under /video-play, an address of another form or a method other than
  // GET, is a 404. Nothing under it is kept by a browser.
  app.use('/video-play', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const play = req.method === 'GET' ? VIDEO_PLAY_PATH.exec(req.originalUrl) : null;
    const range = req.headers.range;
    for (const name of Object.keys(req.headers)) {
      if (name !== 'connection') delete req.headers[name];
    }
    if (play !== null) {
      req.headers['x-video-play'] = play[1];
      if (typeof range === 'string') req.headers.range = range;
    }
    next();
  });
  app.use(
    createProxyMiddleware({
      target: config.masterpodUrl,
      changeOrigin: true,
      proxyTimeout: config.proxyTimeoutMs,
      timeout: config.proxyTimeoutMs,
      pathFilter: (path, req) => req.headers['x-video-play'] !== undefined && VIDEO_PLAY_PATH.test(req.url),
      pathRewrite: () => '/video-play',
      selfHandleResponse: true,
      on: { error: (err, req, res) => answerHeldBack(res, 502), proxyRes: ownVideoAnswer },
    }),
  );
  app.use('/video-play', (req, res) => {
    res.status(404).json({ error: 'Not Found', path: req.originalUrl });
  });

  // A play of the video that anoCut made, the way of a video's play:
  // GET /anocut-play/<the play's 64 hex characters> is asked of the
  // masterpod as GET /anocut-play, with the play's characters in the
  // header X-Anocut-Play and not in the address, so that the request log
  // of the doormen in front of the masterpod holds no address that plays
  // such a video. Of the browser's headers only Range goes with the ask.
  // The answer is handed on by ownVideoAnswer. A masterpod that does not
  // answer is a 502 with no body, held back as that function holds a 404
  // back. Whatever else is under /anocut-play, an address of another form
  // or a method other than GET, is a 404. Nothing under it is kept by a
  // browser.
  app.use('/anocut-play', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const play = req.method === 'GET' ? ANOCUT_PLAY_PATH.exec(req.originalUrl) : null;
    const range = req.headers.range;
    for (const name of Object.keys(req.headers)) {
      if (name !== 'connection') delete req.headers[name];
    }
    if (play !== null) {
      req.headers['x-anocut-play'] = play[1];
      if (typeof range === 'string') req.headers.range = range;
    }
    next();
  });
  app.use(
    createProxyMiddleware({
      target: config.masterpodUrl,
      changeOrigin: true,
      proxyTimeout: config.proxyTimeoutMs,
      timeout: config.proxyTimeoutMs,
      pathFilter: (path, req) => req.headers['x-anocut-play'] !== undefined && ANOCUT_PLAY_PATH.test(req.url),
      pathRewrite: () => '/anocut-play',
      selfHandleResponse: true,
      on: { error: (err, req, res) => answerHeldBack(res, 502), proxyRes: ownVideoAnswer },
    }),
  );
  app.use('/anocut-play', (req, res) => {
    res.status(404).json({ error: 'Not Found', path: req.originalUrl });
  });

  // No file of a tool of the anoStore is served under an address of the
  // wallet: a tool's files are served under the anoStore's own domain
  // name, by this program in its edition "anostore" (createStoreApp).
  // So every address under /anostore is a 404 here, in front of the
  // build's files, and never the wallet's page, which the lines at the
  // end would send for a path that is no file. A file of a tool under
  // the wallet's own name would have the wallet's origin.
  app.use('/anostore', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.status(404).json({ error: 'Not Found', path: req.originalUrl });
  });

  // The libraries that an anoTool's script can use (three.js, Chart.js
  // and the others), in front of the build's other files: the files of
  // the build's folder anotool-libraries, and beside them LICENSES.txt,
  // the licences under which they are handed on. A wallet page fetches
  // the libraries that a tool names and hands their texts into the
  // tool's frame, so the frame itself asks for nothing. A library's file
  // is handed out with LIBRARY_KEEP, so a phone fetches a library once
  // and not at every opening of a tool. LICENSES.txt is not kept: its
  // name holds no version, so its text can change under it. Whatever
  // else is asked for under this address is a 404 that the browser does
  // not keep, and never the wallet's page, which the lines below would
  // send for a path that is no file: a wallet page would hand that page
  // into a frame as a library.
  const dist = resolve(config.distDir);
  app.use('/anotool-libraries', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(
    '/anotool-libraries',
    express.static(resolve(dist, 'anotool-libraries'), {
      index: false,
      redirect: false,
      setHeaders: (res, path) => {
        if (path.endsWith('.js')) res.set('Cache-Control', LIBRARY_KEEP);
      },
    }),
  );
  app.use('/anotool-libraries', (req, res) => {
    res.status(404).json({ error: 'Not Found', path: req.originalUrl });
  });

  // The Angular build: its files, and index.html for any path that is not a
  // file, so the router's deep links load.
  //
  // The analytics edition has one page, at /analytics, and no other page
  // of the wallet: there every other address that would hand out the
  // page leads to /analytics. /analytics is the one address whose route
  // waits for /api/config before it draws (src/app/analytics.match.ts),
  // so the first page of the four other editions waits for nothing. The
  // build's files and everything under /api are answered as in every
  // edition.
  const index = resolve(dist, 'index.html');
  const analytics = config.edition === 'analytics';
  if (analytics) {
    // The build's file handler below would answer the page itself for
    // the build's folder and for index.html, however the address spells
    // them (//index.html, a letter written with a percent sign). So the
    // address is read here as that handler reads it.
    app.use((req, res, next) => {
      let path = req.path;
      try {
        path = decodeURIComponent(path);
      } catch {
        // An address that cannot be decoded stays as it came.
      }
      const file = resolve(dist, `.${path}`);
      if ((req.method === 'GET' || req.method === 'HEAD') && (file === index || file === dist)) {
        res.redirect(ANALYTICS_PAGE);
        return;
      }
      next();
    });
  }
  app.use(express.static(dist, { index: 'index.html' }));
  app.use((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(404).json({ error: 'Not Found', path: req.originalUrl });
      return;
    }
    if (!existsSync(index)) {
      res.status(404).type('text/plain').send(`no build at ${dist}: run npm run build`);
      return;
    }
    if (analytics && req.path !== ANALYTICS_PAGE) {
      res.redirect(ANALYTICS_PAGE);
      return;
    }
    res.sendFile(index);
  });

  return app;
}
