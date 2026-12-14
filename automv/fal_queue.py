"""One async fal.ai queue: 5 in flight, exponential backoff."""

import asyncio
import os

from config import Config

_semaphore: asyncio.Semaphore | None = None


def _gate() -> asyncio.Semaphore:
    global _semaphore
    if _semaphore is None:
        _semaphore = asyncio.Semaphore(Config.FAL_CONCURRENCY)
    return _semaphore


def _url(value, seen: set | None = None) -> str:
    if isinstance(value, str) and value.startswith("http"):
        return value
    if seen is None:
        seen = set()
    marker = id(value)
    if marker in seen:
        return ""
    if isinstance(value, list):
        seen.add(marker)
        for item in value:
            found = _url(item, seen)
            if found:
                return found
        return ""
    if isinstance(value, dict):
        seen.add(marker)
        direct = value.get("url")
        if isinstance(direct, str) and direct.startswith("http"):
            return direct
        for item in value.values():
            found = _url(item, seen)
            if found:
                return found
    return ""


async def upload_file(path: str) -> str:
    import shutil
    import tempfile
    from pathlib import Path

    import fal_client

    source = Path(path)
    upload_path = source
    if not source.name.isascii():
        upload_path = Path(tempfile.gettempdir()) / f"automv-fal{source.suffix.lower() or '.bin'}"
        shutil.copyfile(source, upload_path)
    os.environ["FAL_KEY"] = Config.FAL_SECRET
    return await asyncio.to_thread(fal_client.upload_file, str(upload_path))


async def run_fal(endpoint: str, arguments: dict) -> dict:
    import fal_client

    os.environ["FAL_KEY"] = Config.FAL_SECRET
    delay = 2.0
    last = None
    for attempt in range(4):
        try:
            async with _gate():
                if hasattr(fal_client, "subscribe_async"):
                    result = await fal_client.subscribe_async(endpoint, arguments=arguments)
                else:
                    result = await asyncio.to_thread(fal_client.subscribe, endpoint, arguments=arguments)
            if hasattr(result, "get") and not isinstance(result, dict):
                result = dict(result)
            return result if isinstance(result, dict) else {"result": result}
        except Exception as error:
            last = error
            if attempt == 3:
                break
            await asyncio.sleep(delay)
            delay *= 2
    raise RuntimeError(f"{endpoint} 失败：{last}")


def result_url(payload: dict, *keys: str) -> str:
    for key in keys:
        if key in payload:
            found = _url(payload[key])
            if found:
                return found
    return _url(payload)
