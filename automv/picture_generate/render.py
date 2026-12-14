"""Story frames and Kling image-to-video. Uploads go through fal, not OSS."""

import asyncio
from pathlib import Path

from config import Config
from fal_queue import result_url, run_fal, upload_file
from media import download
from schemas import Character, Shot


def _size(aspect: str) -> str:
    return "portrait_16_9" if aspect == "9:16" else "landscape_16_9"


def _duration(shot: Shot) -> str:
    return "10" if shot.end - shot.start >= 7.5 else "5"


async def still_for_character(character: Character, dest: Path, aspect: str) -> str:
    portrait = await run_fal("fal-ai/flux-pro/v1.1", {
        "prompt": f"Photoreal music-video portrait, {character.lock_prompt}, plain soft background, no text",
        "image_size": _size(aspect),
        "num_images": 1,
        "output_format": "jpeg",
    })
    url = result_url(portrait, "images")
    download(url, dest)
    return await upload_file(str(dest))


async def first_frame(shot: Shot, character: Character, reference_url: str, dest: Path, aspect: str) -> str:
    framed = await run_fal("fal-ai/flux-pro/kontext", {
        "prompt": (
            f"Keep the same person. {character.lock_prompt}. "
            f"{shot.prompt}. Camera: {shot.camera or 'cinematic'}. No text, no watermark."
        ),
        "image_url": reference_url,
        "aspect_ratio": aspect,
        "output_format": "jpeg",
        "num_images": 1,
    })
    url = result_url(framed, "images")
    download(url, dest)
    return await upload_file(str(dest))


async def story_video(image_url: str, shot: Shot, dest: Path, aspect: str) -> str:
    duration = _duration(shot)
    if Config.official_kling():
        from kling import image_to_video

        video_url = await asyncio.to_thread(image_to_video, image_url, shot.prompt, duration, aspect)
    else:
        rendered = await run_fal("fal-ai/kling-video/v1.6/pro/image-to-video", {
            "prompt": shot.prompt,
            "image_url": image_url,
            "duration": duration,
            "aspect_ratio": aspect,
            "negative_prompt": "subtitles, text, watermark, distorted face, extra limbs",
        })
        video_url = result_url(rendered, "video")
    download(video_url, dest)
    return video_url


async def render_stills(characters: list[Character], work: Path, aspect: str) -> dict[str, str]:
    folder = work / "picture" / "characters"
    urls = {}
    for character in characters:
        urls[character.id] = await still_for_character(character, folder / f"{character.id}.jpg", aspect)
    return urls
