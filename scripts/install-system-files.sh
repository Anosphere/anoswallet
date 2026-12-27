#!/bin/sh
# Puts the wallet's deploy/ files in place on a wallet server and starts or
# reloads what reads them: the two TLS folders, the two nginx sites, the
# closed page, the six units.
# Run as root from the repo root:
#
#   sh scripts/install-system-files.sh
#
# Every step is safe to repeat. The wallet's site is installed only once the
# certificate exists at /etc/wallet/tls, so the script runs twice at setup,
# before and after the certificate (the deploy plan, sections 6 and 7), and
# again after any pull that touched deploy/. It restarts the six wallet
# units at the end.
#
# The second site is that of the tools of the anoStore
# (deploy/nginx/anostore.conf), with a certificate of its own at
# /etc/anostore/tls. It is installed only once the wallet's site is in,
# which it leans on, and its own certificate exists. If nginx refuses the
# settings with that site in them, the site is taken out again and the
# script goes on with the wallet: settings that nginx refuses would keep it
# from starting the next time, and the wallet with it. The script then ends
# with the code 1, after everything else is done.
set -eu

if [ "$(id -u)" -ne 0 ]; then
  echo "run as root: sh scripts/install-system-files.sh" >&2
  exit 1
fi

REPO="$(cd "$(dirname "$0")/.." && pwd)"
DEPLOY="$REPO/deploy"
if [ ! -f "$DEPLOY/wallet.service" ] || [ ! -f "$DEPLOY/nginx/wallet.conf" ] || [ ! -f "$DEPLOY/nginx/anostore.conf" ]; then
  echo "deploy/ not found at $DEPLOY; run this script from the web_app checkout" >&2
  exit 1
fi

TLS=/etc/wallet/tls
ACCESS_LOG=/var/log/nginx/wallet-access.log
STORE_TLS=/etc/anostore/tls
STORE_ACCESS_LOG=/var/log/nginx/anostore-access.log
STORE_AVAILABLE=/etc/nginx/sites-available/anostore
STORE_ENABLED=/etc/nginx/sites-enabled/anostore

# 1. The two TLS folders. Each key file is created empty and owner-only
#    before any certificate exists, so the key lands in a file that is
#    already 0600.
for folder in "$TLS" "$STORE_TLS"; do
  mkdir -p "$folder"
  chmod 755 "$folder"
  if [ ! -e "$folder/key.pem" ]; then
    touch "$folder/key.pem"
    chmod 600 "$folder/key.pem"
  fi
done

# 2. nginx: Debian's default site goes; the wallet site once both certificate
#    files are non-empty. The access log that each site declares is created
#    now if it is missing.
rm -f /etc/nginx/sites-enabled/default
site=installed
if [ -s "$TLS/fullchain.pem" ] && [ -s "$TLS/key.pem" ]; then
  install -m 0644 "$DEPLOY/nginx/wallet.conf" /etc/nginx/sites-available/wallet
  ln -sf /etc/nginx/sites-available/wallet /etc/nginx/sites-enabled/wallet
else
  site=skipped
  echo "TLS site skipped: no certificate at $TLS yet; put it there, then run this script again"
fi
for log in "$ACCESS_LOG" "$STORE_ACCESS_LOG"; do
  if [ ! -e "$log" ]; then
    touch "$log"
    chown root:adm "$log"
    chmod 640 "$log"
  fi
done
# 2b. The closed page the site shows while /etc/wallet/closed exists or the
#     wallet does not answer; nginx reads it from /var/www/wallet.
install -D -m 0644 "$DEPLOY/nginx/closed.html" /var/www/wallet/closed.html

nginx -t

# 2c. The site of the tools of the anoStore, once the wallet's site is in
#     and both of its own certificate files are non-empty. nginx has taken
#     the settings without it a moment ago, so if it refuses them now, the
#     fault is this site's: it is taken out again, or put back as it was.
store_site=installed
if [ "$site" = skipped ]; then
  store_site=skipped
  echo "anoStore site skipped: it leans on the wallet's site, which is not installed yet"
elif [ ! -s "$STORE_TLS/fullchain.pem" ] || [ ! -s "$STORE_TLS/key.pem" ]; then
  store_site=skipped
  echo "anoStore site skipped: no certificate at $STORE_TLS yet; put it there, then run this script again"
else
  before=no
  if [ -f "$STORE_AVAILABLE" ]; then
    cp "$STORE_AVAILABLE" "$STORE_AVAILABLE.before"
    before=yes
  fi
  install -m 0644 "$DEPLOY/nginx/anostore.conf" "$STORE_AVAILABLE"
  ln -sf "$STORE_AVAILABLE" "$STORE_ENABLED"
  if nginx -t; then
    rm -f "$STORE_AVAILABLE.before"
  else
    store_site=refused
    if [ "$before" = yes ]; then
      mv "$STORE_AVAILABLE.before" "$STORE_AVAILABLE"
      echo "nginx refuses the new settings of the anoStore's site: the settings of before are back in place" >&2
    else
      rm -f "$STORE_ENABLED" "$STORE_AVAILABLE"
      echo "nginx refuses the settings of the anoStore's site: they are taken out again" >&2
    fi
    nginx -t
  fi
fi

systemctl enable --now nginx
systemctl reload nginx

# 3. The six units.
install -m 0644 "$DEPLOY/wallet.service" "$DEPLOY/wallet-attestor.service" "$DEPLOY/wallet-moderator.service" "$DEPLOY/wallet-business.service" "$DEPLOY/wallet-analytics.service" "$DEPLOY/wallet-anostore.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable wallet wallet-attestor wallet-moderator wallet-business wallet-analytics wallet-anostore
systemctl restart wallet wallet-attestor wallet-moderator wallet-business wallet-analytics wallet-anostore

# 4. What happened.
echo "Installed: $TLS, $STORE_TLS, nginx site wallet ($site), nginx site anostore ($store_site), the closed page at /var/www/wallet/closed.html, units wallet.service, wallet-attestor.service, wallet-moderator.service, wallet-business.service, wallet-analytics.service, wallet-anostore.service."
echo "The six units were restarted: journalctl -fu wallet"
if [ "$site" = skipped ]; then
  echo "Next: the certificate into $TLS (the deploy plan, section 7), then this script again."
fi
if [ "$store_site" = refused ]; then
  echo "The anoStore's site is not in: nginx refused its settings (its words are further up). The wallet's site and the six units are as they should be." >&2
  exit 1
fi
