"""Kling lipsync needs a video plus dry vocals. The singer still becomes that video first."""

import asyncio
from pathlib import Path

from config import Config
from fal_queue import result_url, run_fal, upload_file
from media import download, slice_audio
from picture_generate.render import _duration, story_video
from schemas import Shot


async def lipsync_shot(shot: Shot, frame_url: str, vocals: Path, dest: Path, aspect: str) -> str:
    plate = dest.with_name(f"{dest.stem}-plate.mp4")
    await story_video(frame_url, shot, plate, aspect)
    vocal_clip = slice_audio(vocals, dest.with_name(f"{dest.stem}-vocals.wav"), shot.start, shot.end)
    audio_url = await upload_file(str(vocal_clip))
    plate_url = await upload_file(str(plate))
    if Config.official_kling():
        from kling import lipsync

        video_url = await asyncio.to_thread(lipsync, plate_url, audio_url)
    else:
        synced = await run_fal("fal-ai/kling-video/lipsync/audio-to-video", {
            "video_url": plate_url,
            "audio_url": audio_url,
        })
        video_url = result_url(synced, "video")
    download(video_url, dest)
    return video_url


def shot_seconds(shot: Shot) -> str:
    return _duration(shot)
