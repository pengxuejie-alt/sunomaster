"""Optional direct Kling API. Fal remains the default renderer."""

import hashlib
import hmac
import json
import time
from base64 import urlsafe_b64encode

import requests

from config import Config


def _token() -> str:
    header = urlsafe_b64encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode()).decode().rstrip("=")
    now = int(time.time())
    body = urlsafe_b64encode(json.dumps({"iss": Config.KLING_ACCESS_KEY, "exp": now + 1800, "nbf": now - 5}, separators=(",", ":")).encode()).decode().rstrip("=")
    signature = urlsafe_b64encode(hmac.new(Config.KLING_SECRET_KEY.encode(), f"{header}.{body}".encode(), hashlib.sha256).digest()).decode().rstrip("=")
    return f"{header}.{body}.{signature}"


def _request(method: str, path: str, payload: dict | None = None) -> dict:
    response = requests.request(
        method,
        f"{Config.KLING_API_BASE}{path}",
        headers={"Authorization": f"Bearer {_token()}", "Content-Type": "application/json"},
        json=payload,
        timeout=60,
    )
    data = response.json() if response.content else {}
    if not response.ok or data.get("code") not in (0, None):
        raise RuntimeError(data.get("message") or f"可灵 {response.status_code}")
    return data


def _wait(kind: str, task_id: str) -> str:
    for _ in range(90):
        data = _request("GET", f"/v1/videos/{kind}/{task_id}")
        task = data.get("data") or {}
        status = str(task.get("task_status") or "").lower()
        videos = ((task.get("task_result") or {}).get("videos") or [])
        url = videos[0].get("url") if videos else ""
        if status == "succeed" and url:
            return url
        if status == "failed":
            raise RuntimeError(task.get("task_status_msg") or "可灵生成失败")
        time.sleep(5)
    raise RuntimeError("可灵超时")


def image_to_video(image_url: str, prompt: str, duration: str, aspect: str) -> str:
    created = _request("POST", "/v1/videos/image2video", {
        "model_name": "kling-v1-6",
        "image": image_url,
        "prompt": prompt,
        "negative_prompt": "subtitles, text, watermark, distorted face, extra limbs",
        "cfg_scale": 0.5,
        "mode": "pro",
        "aspect_ratio": aspect,
        "duration": duration,
    })
    task_id = str((created.get("data") or {}).get("task_id") or "")
    if not task_id:
        raise RuntimeError("可灵没有返回图生视频任务")
    return _wait("image2video", task_id)


def lipsync(video_url: str, audio_url: str) -> str:
    created = _request("POST", "/v1/videos/lip-sync", {
        "input": {
            "video_url": video_url,
            "mode": "audio2video",
            "audio_type": "url",
            "audio_url": audio_url,
        }
    })
    task_id = str((created.get("data") or {}).get("task_id") or "")
    if not task_id:
        raise RuntimeError("可灵没有返回对口型任务")
    return _wait("lip-sync", task_id)
