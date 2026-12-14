import importlib.util

spec = importlib.util.spec_from_file_location("deploy", r"D:\sunomaster\tools\deploy.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
client, env = mod.connect()
sftp = client.open_sftp()
sftp.get("/opt/sunomaster/app/data/esign-flows.json", r"D:\sunomaster\tmp\_esign_flows.json")
sftp.close()
client.close()
print("saved")
