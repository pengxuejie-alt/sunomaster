"""Gemini File API plus structured JSON. Flash listens and checks; Pro writes."""

import shutil
import tempfile
import time
from pathlib import Path

from pydantic import BaseModel

from config import Config


_shared = None


def _client():
    global _shared
    if _shared is None:
        from google import genai
        from google.genai import types

        _shared = genai.Client(
            api_key=Config.GEMINI_API_KEY,
            http_options=types.HttpOptions(api_version="v1beta"),
        )
    return _shared


def upload_media(path: str):
    source = Path(path)
    upload_path = source
    if not source.name.isascii():
        upload_path = Path(tempfile.gettempdir()) / f"automv-upload{source.suffix.lower() or '.bin'}"
        shutil.copyfile(source, upload_path)
    client = _client()
    uploaded = client.files.upload(file=str(upload_path))
    name = getattr(uploaded, "name", "")
    for _ in range(60):
        state = getattr(getattr(uploaded, "state", None), "name", "")
        if state in {"", "ACTIVE"}:
            return uploaded
        if state == "FAILED":
            raise RuntimeError("Gemini 没有收下这首音频")
        time.sleep(2)
        uploaded = client.files.get(name=name)
    raise RuntimeError("Gemini 音频处理超时")


def generate_structured(model: str, contents, schema: type[BaseModel], system: str = "") -> BaseModel:
    from google.genai import types

    config = types.GenerateContentConfig(
        system_instruction=system or None,
        response_mime_type="application/json",
        response_schema=schema,
        temperature=0.4,
    )
    response = _client().models.generate_content(model=model, contents=contents, config=config)
    parsed = getattr(response, "parsed", None)
    if isinstance(parsed, schema):
        return parsed
    if isinstance(parsed, dict):
        return schema.model_validate(parsed)
    text = getattr(response, "text", "") or ""
    start = text.find("{")
    end = text.rfind("}")
    if start >= 0 and end > start:
        text = text[start:end + 1]
    return schema.model_validate_json(text)
