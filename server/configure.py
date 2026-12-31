#!/usr/bin/env python3
"""Reset the administrator password over an interactive SSH terminal."""
import getpass
import os
from pathlib import Path
import subprocess
if os.geteuid() != 0:
    raise SystemExit('Run as root on the server.')
password=getpass.getpass('New administrator password (12–256 characters): ')
if len(password)<12 or len(password)>256 or password!=password.strip():
    raise SystemExit('Invalid password length or surrounding whitespace; nothing changed.')
if password!=getpass.getpass('Confirm password: '):
    raise SystemExit('Passwords did not match; nothing changed.')
subprocess.run(['/usr/bin/node',str(Path(__file__).with_name('reset-password.js'))],input=password,text=True,check=True)
