#!/bin/sh
set -eu
root=/opt/codefiring-publisher
if ! id codefiring-publisher >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /sbin/nologin codefiring-publisher
fi
# Back up code/configuration before replacing the service; backups are root-only.
if [ -f "$root/server/index.js" ]; then
  umask 077
  tar -czf "/root/codefiring-publisher-before-sqlite-$(date +%Y%m%d%H%M%S).tar.gz" -C "$root" server package.json
fi
if [ -f /var/lib/codefiring-publisher/site.sqlite ]; then
  /usr/bin/node "$root/server/backup.js"
fi
systemctl stop codefiring-publisher || true
mkdir -p "$root"
tar -xzf /tmp/codefiring-publisher.tar.gz -C "$root"
chown -R root:root "$root"
chmod 755 "$root"
python3 - <<'PY'
from pathlib import Path
p=Path('/opt/codefiring-publisher/server/.env')
p.write_text('SITE_ORIGIN=https://codefiring.github.io\nDATABASE_PATH=/var/lib/codefiring-publisher/site.sqlite\nHOST=127.0.0.1\nPORT=8787\n')
p.chmod(0o600)
PY
/usr/bin/node "$root/server/bootstrap.js"
chown -R codefiring-publisher:codefiring-publisher /var/lib/codefiring-publisher
chmod 700 /var/lib/codefiring-publisher
install -m 644 "$root/server/publisher.service" /etc/systemd/system/codefiring-publisher.service
install -m 644 "$root/server/publisher-backup.service" /etc/systemd/system/codefiring-publisher-backup.service
install -m 644 "$root/server/publisher-backup.timer" /etc/systemd/system/codefiring-publisher-backup.timer
nginx -t
systemctl daemon-reload
systemctl enable --now codefiring-publisher codefiring-publisher-backup.timer
nginx -s reload
systemctl start codefiring-publisher-backup.service
systemctl is-active codefiring-publisher
curl --silent --show-error --retry 3 --retry-connrefused --retry-delay 1 http://127.0.0.1:8787/health
