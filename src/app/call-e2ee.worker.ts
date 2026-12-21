/// <reference lib="webworker" />

/**
 * The worker of a video call's end-to-end encryption: the code of
 * livekit-client that encrypts every frame of picture and sound before
 * the browser sends it, and decrypts every frame that arrives
 * (services/call.service.ts). It runs beside the page, and the build
 * writes it as a file of the wallet's own, which the page's content
 * security policy lets run (script-src 'self').
 */
import 'livekit-client/e2ee-worker';
