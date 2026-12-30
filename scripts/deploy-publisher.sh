#!/bin/sh
set -eu
root=/opt/codefiring-publisher
config=/www/server/panel/vhost/nginx/cissp.conf
if ! id codefiring-publisher >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /sbin/nologin codefiring-publisher
fi
mkdir -p "$root"
tar -xzf /tmp/codefiring-publisher.tar.gz -C "$root"
chown -R root:root "$root"
chmod 755 "$root"
python3 - <<'PY'
from pathlib import Path
import secrets,base64
p=Path('/opt/codefiring-publisher/server/.env')
if not p.exists():
    p.write_text('\n'.join([
      'SITE_ORIGIN=https://codefiring.github.io',
      'PUBLIC_URL=https://www.cyberic.top/publisher',
      'GITHUB_REPOSITORY=Codefiring/codefiring.github.io',
      'GITHUB_BRANCH=master',
      'GITHUB_OWNER_ID=25953563',
      'GITHUB_CLIENT_ID=',
      'GITHUB_CLIENT_SECRET=',
      'GITHUB_WRITE_TOKEN=',
      'SESSION_SECRET='+base64.b64encode(secrets.token_bytes(32)).decode(),
      'HOST=127.0.0.1',
      'PORT=8787',
      ''
    ]))
p.chmod(0o600)
PY
install -m 644 "$root/server/publisher.service" /etc/systemd/system/codefiring-publisher.service
systemctl daemon-reload
systemctl enable --now codefiring-publisher
systemctl restart codefiring-publisher
python3 - <<'PY'
from pathlib import Path
from datetime import datetime
import re,subprocess
p=Path('/www/server/panel/vhost/nginx/cissp.conf')
s=p.read_text()
include='include /opt/codefiring-publisher/server/nginx-location.conf;'
if include not in s:
    targets=[]
    for m in re.finditer(r'\bserver\s*\{',s):
        depth=1;i=m.end()
        while depth and i<len(s):
            if s[i]=='{':depth+=1
            if s[i]=='}':depth-=1
            i+=1
        block=s[m.start():i]
        if re.search(r'listen\s+443\s+ssl',block) and re.search(r'server_name\s+www\.cyberic\.top\s*;',block):targets.append(i-1)
    if len(targets)!=1:raise SystemExit('Could not uniquely identify existing HTTPS server; no Nginx changes made.')
    backup=p.with_name(p.name+'.publisher-backup-'+datetime.now().strftime('%Y%m%d%H%M%S'))
    backup.write_text(s);backup.chmod(0o600)
    at=targets[0];p.write_text(s[:at]+'    '+include+'\n'+s[at:])
    if subprocess.run(['nginx','-t']).returncode:
        p.write_text(s)
        raise SystemExit('Nginx validation failed; original configuration restored.')
else:
    subprocess.run(['nginx','-t'],check=True)
subprocess.run(['nginx','-s','reload'],check=True)
PY
systemctl is-active codefiring-publisher
curl --silent --show-error --retry 3 --retry-connrefused --retry-delay 1 http://127.0.0.1:8787/health
