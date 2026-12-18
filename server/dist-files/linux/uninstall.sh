#!/bin/sh
# Removes the Billingua server. Invoices are stored in each browser, not on the server,
# so removing it deletes no invoices.
set -eu
if [ "$(id -u)" -ne 0 ]; then exec sudo sh "$0" "$@"; fi

PORT=$(sed -n 's/^BILLINGUA_PORT=//p' /etc/billingua.env 2>/dev/null || true)
if command -v systemctl >/dev/null 2>&1 && [ -f /etc/systemd/system/billingua.service ]; then
  systemctl disable --now billingua >/dev/null 2>&1 || true
  rm -f /etc/systemd/system/billingua.service
  systemctl daemon-reload
fi
if [ -n "$PORT" ]; then
  if command -v ufw >/dev/null 2>&1; then ufw delete allow "$PORT/tcp" >/dev/null 2>&1 || true; fi
  if command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
    firewall-cmd --quiet --permanent --remove-port="$PORT/tcp" 2>/dev/null && firewall-cmd --quiet --reload || true
  fi
fi
rm -rf /opt/billingua /etc/billingua.env
echo "Billingua has been removed."
