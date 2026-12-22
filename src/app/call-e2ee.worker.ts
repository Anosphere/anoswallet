/// <reference lib="webworker" />

/**
 * The worker of a video call's end-to-end encryption: the code of
 * livekit-client that encrypts every frame of picture and sound before
 * the browser sends it, and decrypts every frame that arrives
 * (services/call.service.ts). The live stream of a personal site is
 * encrypted and decrypted in the same worker (services/live.service.ts
 * for the streamer, services/live-watch.service.ts for a viewer). It
 * runs beside the page, and the build
 * writes it as a file of the wallet's own, which the page's content
 * security policy lets run (script-src 'self').
 */
import 'livekit-client/e2ee-worker';
