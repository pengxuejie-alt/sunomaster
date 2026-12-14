import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("deploy", r"D:\sunomaster\tools\deploy.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

ROOT = Path(r"D:\sunomaster")
env_text = (ROOT / ".env").read_text(encoding="utf-8")
wanted = {}
for line in env_text.splitlines():
    text = line.strip()
    if not text or text.startswith("#") or "=" not in text:
        continue
    key, value = text.split("=", 1)
    key = key.strip()
    if key.startswith("ESIGN_"):
        wanted[key] = value.strip().strip('"').strip("'")
fragment = "".join(f"{key}={value}\n" for key, value in wanted.items())

client, env = mod.connect()
sftp = client.open_sftp()
files = (
    (ROOT / "lib" / "esign.js", "/tmp/sunomaster-esign.js"),
    (ROOT / "lib" / "song-list-pdf.js", "/tmp/sunomaster-song-list-pdf.js"),
    (ROOT / "lib" / "publish.js", "/tmp/sunomaster-publish-lib.js"),
    (ROOT / "public" / "publish.js", "/tmp/sunomaster-publish.js"),
    (ROOT / "package.json", "/tmp/sunomaster-package.json"),
    (ROOT / "package-lock.json", "/tmp/sunomaster-package-lock.json"),
    (Path(r"C:\Windows\Fonts\simhei.ttf"), "/tmp/sunomaster-simhei.ttf"),
)
for local, remote in files:
    with sftp.file(remote, "wb") as handle:
        handle.write(local.read_bytes())
with sftp.file("/tmp/sunomaster-esign-env", "wb") as handle:
    handle.write(fragment.encode("utf-8"))
sftp.close()

script = r"""
set -e
mkdir -p /opt/sunomaster/app/lib/fonts
install -m 0644 /tmp/sunomaster-esign.js /opt/sunomaster/app/lib/esign.js
install -m 0644 /tmp/sunomaster-song-list-pdf.js /opt/sunomaster/app/lib/song-list-pdf.js
install -m 0644 /tmp/sunomaster-publish-lib.js /opt/sunomaster/app/lib/publish.js
install -m 0644 /tmp/sunomaster-publish.js /opt/sunomaster/app/public/publish.js
install -m 0644 /tmp/sunomaster-package.json /opt/sunomaster/app/package.json
install -m 0644 /tmp/sunomaster-package-lock.json /opt/sunomaster/app/package-lock.json
install -m 0644 /tmp/sunomaster-simhei.ttf /opt/sunomaster/app/lib/fonts/simhei.ttf
python3 - << 'PY'
from pathlib import Path
env_path = Path("/opt/sunomaster/app/.env")
incoming = {}
for line in Path("/tmp/sunomaster-esign-env").read_text(encoding="utf-8").splitlines():
    if not line.strip() or "=" not in line:
        continue
    key, value = line.split("=", 1)
    incoming[key] = value
text = env_path.read_text(encoding="utf-8") if env_path.exists() else ""
lines = text.splitlines()
seen = set()
out = []
for line in lines:
    if not line.strip() or line.strip().startswith("#") or "=" not in line:
        out.append(line)
        continue
    key = line.split("=", 1)[0].strip()
    if key in incoming:
        out.append(f"{key}={incoming[key]}")
        seen.add(key)
    else:
        out.append(line)
for key, value in incoming.items():
    if key not in seen:
        out.append(f"{key}={value}")
env_path.write_text("\n".join(out) + "\n", encoding="utf-8")
env_path.chmod(0o600)
print("env-keys", len(incoming))
PY
rm -f /tmp/sunomaster-esign.js /tmp/sunomaster-song-list-pdf.js /tmp/sunomaster-publish-lib.js /tmp/sunomaster-publish.js /tmp/sunomaster-package.json /tmp/sunomaster-package-lock.json /tmp/sunomaster-simhei.ttf /tmp/sunomaster-esign-env
cd /opt/sunomaster/app
npm install --omit=dev
node --input-type=module -e "import { songListPdf } from './lib/song-list-pdf.js'; const buf = await songListPdf([{name:'测试歌曲',lyricist:'甲',composer:'乙',lyricsRight:'自有',tuneRight:'自有',performerRight:'自有',tapeRight:'自有'}]); console.log('pdf-bytes', buf.length);"
systemctl restart sunomaster
sleep 4
systemctl is-active sunomaster
curl -sS -o /dev/null -w 'site %{http_code}\n' https://sunomaster.xyz/
"""
code, out, err = mod.run_cmd(client, script, env["PASSWORD"], timeout=300)
print(out)
print(err)
print("exit", code)
client.close()
raise SystemExit(code)
