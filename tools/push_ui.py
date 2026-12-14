import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("deploy", r"D:\sunomaster\tools\deploy.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
client, env = mod.connect()
sftp = client.open_sftp()
files = (
    (r"D:\sunomaster\public\index.html", "/tmp/sunomaster-index.html", "/opt/sunomaster/app/public/index.html"),
    (r"D:\sunomaster\public\app.js", "/tmp/sunomaster-app.js", "/opt/sunomaster/app/public/app.js"),
    (r"D:\sunomaster\public\promo.js", "/tmp/sunomaster-promo.js", "/opt/sunomaster/app/public/promo.js"),
    (r"D:\sunomaster\public\publish.js", "/tmp/sunomaster-publish.js", "/opt/sunomaster/app/public/publish.js"),
    (r"D:\sunomaster\server.js", "/tmp/sunomaster-server.js", "/opt/sunomaster/app/server.js"),
    (r"D:\sunomaster\lib\models.js", "/tmp/sunomaster-models.js", "/opt/sunomaster/app/lib/models.js"),
    (r"D:\sunomaster\lib\gemini.js", "/tmp/sunomaster-gemini.js", "/opt/sunomaster/app/lib/gemini.js"),
)
for local, tmp, _remote in files:
    with sftp.file(tmp, "wb") as handle:
        handle.write(Path(local).read_bytes())
sftp.close()
copies = "\n".join(f"cp {tmp} {remote}" for _local, tmp, remote in files)
script = f"""
{copies}
systemctl restart sunomaster
for i in 1 2 3 4 5 6 7 8 9 10; do
  sleep 2
  if curl -sS -m 5 http://127.0.0.1:3800/api/health >/tmp/sm-health.json; then
    break
  fi
done
systemctl is-active sunomaster
curl -sS -m 8 -o /dev/null -w 'page %{{http_code}}\\n' -H 'Host: sunomaster.xyz' http://127.0.0.1/
curl -sS -m 8 -w 'health %{{http_code}}\\n' http://127.0.0.1:3800/api/health | tail -n 1
"""
code, out, err = mod.run_cmd(client, script, env["PASSWORD"], timeout=90)
print(out)
print(err)
print("exit", code)
client.close()
