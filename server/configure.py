#!/usr/bin/env python3
"""Interactive credentials setup. Run on the server over an SSH TTY."""
import getpass
import os
from pathlib import Path
import subprocess

if os.geteuid() != 0:
    raise SystemExit('Run this script as root on the publisher server.')
p = Path(__file__).with_name('.env')
if not p.exists():
    raise SystemExit('Deploy the service before configuring credentials.')
values = {}
for line in p.read_text().splitlines():
    if line and not line.startswith('#') and '=' in line:
        key, value = line.split('=', 1)
        values[key] = value
print('Configure GitHub publishing. Secret values will not be displayed.')
for name, label, secret in [
    ('GITHUB_CLIENT_ID', 'OAuth App Client ID', False),
    ('GITHUB_CLIENT_SECRET', 'OAuth App Client Secret', True),
    ('GITHUB_WRITE_TOKEN', 'Fine-grained repository token', True),
]:
    prompt = label + (' (blank keeps current value)' if values.get(name) else '') + ': '
    value = (getpass.getpass(prompt) if secret else input(prompt)).strip()
    if value:
        if not all(c.isalnum() or c in '_-.' for c in value):
            raise SystemExit('Unexpected characters in credential; nothing saved.')
        values[name] = value
    if not values.get(name):
        raise SystemExit('Required credential missing; nothing saved.')
# Atomic replacement; no secret values appear in shell history or process arguments.
tmp = p.with_name('.env.new')
fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
with os.fdopen(fd, 'w') as stream:
    stream.write(''.join(f'{key}={value}\n' for key, value in values.items()))
os.chmod(tmp, 0o600)
os.replace(tmp, p)
subprocess.run(['systemctl', 'restart', 'codefiring-publisher'], check=True)
print('Configuration saved and service restarted. Complete a GitHub login on the website to verify.')
