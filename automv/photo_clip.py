"""Turn one portrait into a vertical clip. Kling on fal, optional lip-sync."""

from __future__ import annotations

import argparse
import asyncio
import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from config import Config
from fal_queue import result_url, run_fal, upload_file
from generate_lip_video.lipsync import lipsync_shot
from media import concat_with_song, cut_audio, download, extract_frame, probe_duration, run_ffmpeg
from picture_generate.render import story_video
from schemas import Shot

LENGTHS = {5: [5], 15: [10, 5], 30: [10, 10, 10], 60: [10] * 6}
FRAMES = {"9:16": (1080, 1920), "16:9": (1920, 1080), "1:1": (1080, 1080)}
AVATAR = "fal-ai/kling-video/ai-avatar/v2/pro"
MOTIONS = [
    "The same person from the photo sings toward the camera, a small natural nod, photoreal close-up, same face and clothes, no text",
    "The same person keeps singing, a slight turn of the head, eyes on camera, photoreal, same face and clothes, no text",
    "The same person sings the next phrase, a gentle sway, photoreal close-up, same face and clothes, no text",
]


def fail(message: str) -> None:
    print(f"PHOTO_FAIL\t{message}", file=sys.stderr, flush=True)
    raise SystemExit(1)


def pieces(seconds: int) -> list[int]:
    found = LENGTHS.get(seconds)
    if not found:
        fail("时长只能是 5、15、30、60 秒")
    return found


def concat_silent(clips: list[Path], dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if len(clips) == 1:
        shutil.copyfile(clips[0], dest)
        return
    listing = dest.with_suffix(".txt")
    lines = []
    for clip in clips:
        escaped = clip.resolve().as_posix().replace("'", "'\\''")
        lines.append(f"file '{escaped}'")
    listing.write_text("\n".join(lines) + "\n", encoding="utf-8")
    run_ffmpeg([
        "-f", "concat", "-safe", "0", "-i", str(listing),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-an",
        "-movflags", "+faststart",
        str(dest),
    ])


async def one_clip(image_url: str, audio: Path | None, work: Path, index: int, start: float, length: int, aspect: str) -> Path:
    shot = Shot(
        id=f"p{index:02d}",
        type="lipsync_shot" if audio else "story_shot",
        section="chorus",
        start=start,
        end=start + length,
        prompt=MOTIONS[(index - 1) % len(MOTIONS)],
        character_id="lead",
        camera="close-up",
    )
    dest = work / f"p{index:02d}.mp4"
    print(f"PHOTO_STAGE\t{index}\t{length}", flush=True)
    if audio:
        try:
            await lipsync_shot(shot, image_url, audio, dest, aspect)
        except Exception as error:
            plate = dest.with_name(f"{dest.stem}-plate.mp4")
            if not plate.is_file():
                raise
            plate.replace(dest)
            print(f"PHOTO_STAGE\tlipsync-kept-plate\t{error}", flush=True)
    else:
        await story_video(image_url, shot, dest, aspect)
    if not dest.is_file() or dest.stat().st_size < 100000:
        fail(f"第 {index} 段没有生成")
    return dest


def fit_still(image: Path, dest: Path, aspect: str) -> None:
    width, height = FRAMES[aspect]
    dest.parent.mkdir(parents=True, exist_ok=True)
    run_ffmpeg([
        "-i", str(image),
        "-vf", f"scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height}:(in_w-{width})/2:0",
        "-frames:v", "1",
        "-q:v", "2",
        str(dest),
    ])


async def sing(image_url: str, audio_url: str, dest: Path) -> None:
    print("PHOTO_STAGE\tsing", flush=True)
    rendered = await run_fal(AVATAR, {
        "image_url": image_url,
        "audio_url": audio_url,
        "prompt": "The same person sings toward the camera, a small natural nod, photoreal, same face, same clothes, same background, no text",
    })
    video_url = result_url(rendered, "video")
    if not video_url:
        fail("对口型没有返回片子")
    download(video_url, dest)


async def render(image: Path, audio: Path | None, out: Path, seconds: int, start: float, aspect: str) -> None:
    work = out.with_name(f"{out.stem}-work")
    work.mkdir(parents=True, exist_ok=True)
    if audio:
        excerpt = work / "excerpt.wav"
        cut_audio(audio, excerpt, max(0.0, start), seconds)
        print("PHOTO_STAGE\tfit", flush=True)
        fitted = work / "frame.jpg"
        fit_still(image, fitted, aspect)
        image_url = await upload_file(str(fitted))
        audio_url = await upload_file(str(excerpt))
        raw = work / "sing.mp4"
        await sing(image_url, audio_url, raw)
        try:
            run_ffmpeg(["-i", str(raw), "-c", "copy", "-movflags", "+faststart", str(out)])
        except Exception:
            shutil.copyfile(raw, out)
        if not out.is_file() or out.stat().st_size < 100000:
            fail("成片没有写出来")
        print(f"OK\t{out}", flush=True)
        return
    image_url = await upload_file(str(image))
    clips = []
    cursor = 0.0
    current = image_url
    for index, length in enumerate(pieces(seconds), start=1):
        dest = await one_clip(current, audio, work, index, cursor, length, aspect)
        clips.append(dest)
        cursor += length
        if index < len(pieces(seconds)):
            frame = work / f"p{index:02d}-end.jpg"
            try:
                extract_frame(dest, frame, True)
                current = await upload_file(str(frame))
            except Exception as error:
                print(f"PHOTO_STAGE\tkeep-photo\t{error}", flush=True)
    if audio:
        concat_with_song(clips, audio, out)
    else:
        concat_silent(clips, out)
    if not out.is_file() or out.stat().st_size < 100000:
        fail("成片没有写出来")
    print(f"OK\t{out}", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--image", default="")
    parser.add_argument("--audio", default="")
    parser.add_argument("--seconds", type=int, required=True)
    parser.add_argument("--aspect", default="9:16", choices=["9:16", "16:9", "1:1"])
    parser.add_argument("--start", type=float, default=0)
    parser.add_argument("--out", default="")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    pieces(args.seconds)
    start = max(0.0, float(args.start or 0))
    audio = Path(args.audio) if args.audio else None
    if audio:
        if not audio.is_file():
            fail("曲库里没有这首歌")
        length = probe_duration(audio)
        if start + args.seconds > length + 0.2:
            fail(f"从 {start:.0f} 秒起不够 {args.seconds} 秒，这首歌只有 {length:.0f} 秒")
    if args.check:
        if not Config.FAL_SECRET:
            fail("出片服务还没配好")
        print("OK", flush=True)
        return
    image = Path(args.image)
    out = Path(args.out)
    if not image.is_file():
        fail("这张肖像不在站上")
    if not args.out:
        fail("缺少输出路径")
    try:
        asyncio.run(render(image, audio, out, args.seconds, start, args.aspect))
    except SystemExit:
        raise
    except Exception as error:
        fail(str(error).strip() or "出片失败")


if __name__ == "__main__":
    main()
