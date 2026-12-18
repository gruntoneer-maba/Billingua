#!/bin/sh
# Installs (or updates) the Billingua server on Linux and starts it at every boot.
#   sudo ./install.sh                 # port 8080, reachable from your network
#   sudo ./install.sh --port 9000     # another port
#   sudo ./install.sh --local-only    # only this computer can open it
set -eu

PORT=8080
HOST=0.0.0.0
for arg in "$@"; do
  case "$arg" in
    --port=*) PORT="${arg#--port=}" ;;
    --port) NEXT=port ;;
    --local-only) HOST=127.0.0.1 ;;
    -h|--help) sed -n '2,6p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *)
      if [ "${NEXT:-}" = port ]; then PORT="$arg"; NEXT=; else echo "Unknown option: $arg" >&2; exit 2; fi ;;
  esac
done
case "$PORT" in ''|*[!0-9]*) echo "The port must be a number." >&2; exit 2 ;; esac
if [ "$PORT" -lt 1 ] || [ "$PORT" -gt 65535 ]; then echo "The port must be between 1 and 65535." >&2; exit 2; fi

if [ "$(id -u)" -ne 0 ]; then
  echo "Billingua needs administrator rights to install. Asking for your password..."
  exec sudo sh "$0" "$@"
fi

HERE=$(cd "$(dirname "$0")" && pwd)
BIN="$HERE/billingua-server"
[ -f "$BIN" ] || { echo "billingua-server was not found next to this script." >&2; exit 1; }
"$BIN" -version >/dev/null 2>&1 || { echo "This download is for another kind of processor ($(uname -m)). Get the matching Linux download." >&2; exit 1; }

DEST=/opt/billingua
mkdir -p "$DEST"
# Replace the running program safely: copy, then move into place.
cp "$BIN" "$DEST/billingua-server.new"
chmod 755 "$DEST/billingua-server.new"
mv -f "$DEST/billingua-server.new" "$DEST/billingua-server"
cp "$HERE/uninstall.sh" "$DEST/uninstall.sh" 2>/dev/null && chmod 755 "$DEST/uninstall.sh" || true

cat > /etc/billingua.env <<EOF
# Billingua server settings. After changing them: sudo systemctl restart billingua
BILLINGUA_PORT=$PORT
BILLINGUA_HOST=$HOST
# For HTTPS, point these at your certificate and key:
#BILLINGUA_CERT=/etc/ssl/certs/billingua.pem
#BILLINGUA_KEY=/etc/ssl/private/billingua.key
EOF
chmod 644 /etc/billingua.env

if [ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1; then
  CAPS=""
  if [ "$PORT" -lt 1024 ]; then
    CAPS="AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE"
  else
    CAPS="CapabilityBoundingSet="
  fi
  cat > /etc/systemd/system/billingua.service <<EOF
[Unit]
Description=Billingua e-invoice studio (web server)
Documentation=https://github.com/gruntoneer-maba/Billingua
After=network-online.target
Wants=network-online.target

[Service]
EnvironmentFile=/etc/billingua.env
ExecStart=$DEST/billingua-server
Restart=on-failure
RestartSec=3
DynamicUser=yes
$CAPS
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
RestrictNamespaces=yes
LockPersonality=yes
MemoryDenyWriteExecute=yes
SystemCallArchitectures=native

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable billingua >/dev/null 2>&1
  systemctl restart billingua
  STARTED=systemd
else
  STARTED=no
fi

# Let other devices in (only when a firewall is active and the server is not local-only).
if [ "$HOST" != 127.0.0.1 ]; then
  if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then
    ufw allow "$PORT/tcp" comment Billingua >/dev/null && echo "Firewall (ufw): opened port $PORT."
  elif command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
    firewall-cmd --quiet --permanent --add-port="$PORT/tcp" && firewall-cmd --quiet --reload && echo "Firewall (firewalld): opened port $PORT."
  fi
fi

echo
if [ "$STARTED" = systemd ]; then
  i=0
  until curl -fsS "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1 || wget -qO- "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1; do
    i=$((i + 1))
    if [ $i -ge 20 ]; then
      echo "Billingua was installed but did not answer on port $PORT. See: sudo journalctl -u billingua" >&2
      exit 1
    fi
    sleep 0.5
  done
  echo "Billingua is installed and running. It starts by itself whenever this computer starts."
else
  echo "Billingua is installed, but this system has no systemd, so it will not start by itself."
  echo "Start it with:  $DEST/billingua-server -port $PORT -host $HOST"
fi
echo
echo "Open it in a browser:"
echo "  http://localhost:$PORT   (on this computer)"
if [ "$HOST" != 127.0.0.1 ]; then
  for ip in $(hostname -I 2>/dev/null || true); do
    case "$ip" in *:*) ;; *) echo "  http://$ip:$PORT   (from other devices on your network)" ;; esac
  done
fi
echo
echo "Settings: /etc/billingua.env    Uninstall: sudo $DEST/uninstall.sh"
