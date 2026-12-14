"""Cloud AutoMV settings. No local GPU models."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent


def _load_env(path: Path) -> None:
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        text = line.strip()
        if not text or text.startswith("#") or "=" not in text:
            continue
        key, value = text.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def _gemini_key() -> str:
    from_env = os.getenv("GEMINI_API_KEY", "").strip()
    if from_env:
        return from_env
    file = Path(os.getenv("GEMINI_KEY_FILE", REPO / "key.txt"))
    try:
        return file.read_text(encoding="utf-8").lstrip("\ufeff").strip()
    except OSError:
        return ""


for _env_path in (REPO / ".env", ROOT / ".env"):
    try:
        from dotenv import load_dotenv

        load_dotenv(_env_path, override=False)
    except ImportError:
        _load_env(_env_path)


class Config:
    GEMINI_API_KEY = _gemini_key()
    FAL_SECRET = os.getenv("FAL_SECRET", "")
    if FAL_SECRET:
        os.environ["FAL_KEY"] = FAL_SECRET
    KLING_ACCESS_KEY = os.getenv("KLING_ACCESS_KEY", "")
    KLING_SECRET_KEY = os.getenv("KLING_SECRET_KEY", "")
    # gemini-3-pro-preview is not on this key. v1beta lists gemini-3.1-pro-preview
    # for screenplay/shots and gemini-3-flash-preview for listening and QA.
    GEMINI_PRO_MODEL = os.getenv("GEMINI_PRO_MODEL", "gemini-3.1-pro-preview")
    GEMINI_FLASH_MODEL = os.getenv("GEMINI_FLASH_MODEL", "gemini-3-flash-preview")
    FAL_CONCURRENCY = max(1, int(os.getenv("FAL_CONCURRENCY", "5")))
    KLING_API_BASE = os.getenv("KLING_API_BASE", "https://api.klingai.com").rstrip("/")

    @classmethod
    def require_cloud(cls) -> None:
        missing = [name for name in ("GEMINI_API_KEY", "FAL_SECRET") if not getattr(cls, name)]
        if missing:
            raise SystemExit("缺少 Gemini 密钥或 FAL_SECRET。Gemini 用仓库根目录 key.txt，fal 用 .env 的 FAL_SECRET。")
        os.environ["FAL_KEY"] = cls.FAL_SECRET

    @classmethod
    def official_kling(cls) -> bool:
        return bool(cls.KLING_ACCESS_KEY and cls.KLING_SECRET_KEY)
