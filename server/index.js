import { createApp } from './app.js';
import { config } from './config.js';

/**
 * Boots the proxy on PORT (4300 by default) and says where everything is.
 * In development ng serve on 4200 forwards /api here (proxy.conf.json); for
 * a production-like check `npm run build` then `npm run server` serves the
 * build from here too.
 */
const server = createApp(config).listen(config.port, () => {
  if (config.edition === 'anostore') {
    // In this edition the program serves the files of the tools of the anoStore and nothing else: it calls the masterpod alone.
    console.log(`wallet proxy, edition anostore, listening on http://localhost:${config.port}`);
    console.log(`  masterpod       ${config.masterpodUrl}`);
    console.log(`  build           ${config.distDir}`);
    console.log(`  anoStore        ${config.anostoreUrl}`);
    return;
  }
  console.log(`wallet proxy listening on http://localhost:${config.port}`);
  console.log(`  masterpod       ${config.masterpodUrl}`);
  console.log(`  validators      ${config.validatorUrls.join(', ')} (default ${config.defaultValidator})`);
  console.log(`  keyholders      ${config.keyholderUrls.join(', ')} (threshold ${config.shareThreshold})`);
  console.log(`  signing servers ${config.signingServerUrls.join(', ')}`);
  console.log(`  build           ${config.distDir}`);
  console.log(`  edition         ${config.edition}`);
  console.log(`  anoStore        ${config.anostoreUrl}`);
  console.log(`  rp id           ${config.rpId}`);
  console.log(`  locks           guarded ${config.guardedLockMinutes} min, vault ${config.vaultLockMinutes} min, offset ${config.lockOffsetMinutes} min`);
});

// Each proxy listens for the server closing; Node warns above ten
// listeners, so the limit is raised. The local defaults make twenty
// proxies. network/wallet.env makes 62 on the wallet servers: the masterpod,
// 25 validators, 25 keyholders, two routes for each of the two signing
// servers, since 2026-11-23 the stickers' pictures, since 2026-11-24
// a message to Joy, with the business sites (wallet spec 4.27) the
// pictures of a site's posts, a play of a video, a press of an anoTool's
// button, a message in the tool maker, and a play of the video that
// anoCut made. Two more fit under the limit.
server.setMaxListeners(64);

function shutdown(signal) {
  console.log(`\n${signal} received, shutting down...`);
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(() => process.exit(0));
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
