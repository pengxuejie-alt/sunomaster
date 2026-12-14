"""Cloud AutoMV.

    python generate_pipeline.py --audio song.mp3

Screenplay and shots use gemini-3.1-pro-preview.
Listening and visual checks use gemini-3-flash-preview.
Stems, frames, and video use fal.ai. ffmpeg, pydub, and librosa stay local.
"""

import argparse
import asyncio
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from config import Config
from director.agent import direct
from fal_queue import upload_file
from generate_lip_video.lipsync import lipsync_shot
from media import concat_with_song, cut_audio, extract_frame, probe_duration, require_ffmpeg
from music_preprocess.pipeline import chorus_span, prepare
from picture_generate.render import first_frame, render_stills, story_video
from schemas import Character, Shot
from screenwriter.agent import write_story
from verifier.check import review_clip


def slug(value: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_]+", "_", value).strip("_")
    return (cleaned or "song")[:48]


def song_length(path: Path) -> float:
    import librosa

    return float(librosa.get_duration(path=path))


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate a music video from one audio file.")
    parser.add_argument("--audio", required=True, help="Song file, wav or mp3.")
    parser.add_argument("--name", default="", help="Output folder name. Defaults to the file stem.")
    parser.add_argument("--aspect", default="16:9", choices=["16:9", "9:16"])
    parser.add_argument("--max-shots", type=int, default=0, help="Stop after this many shots. 0 keeps the full song.")
    parser.add_argument("--chorus", action="store_true", help="Cut the first chorus and make one short MV from it.")
    parser.add_argument("--retries", type=int, default=1, help="Visual retries after a failed check.")
    return parser.parse_args()


async def produce_shot(shot: Shot, character: Character, reference_url: str, vocals: Path, work: Path, aspect: str, retries: int) -> str:
    print(f"shot {shot.id} {shot.type} {shot.start:.1f}-{shot.end:.1f}s", flush=True)
    frame = work / "picture" / f"{shot.id}.jpg"
    frame_url = await first_frame(shot, character, reference_url, frame, aspect)
    video = work / "output" / f"{shot.id}.mp4"
    prompt = shot.prompt
    for attempt in range(retries + 1):
        shot.prompt = prompt
        try:
            if shot.type == "lipsync_shot":
                await lipsync_shot(shot, frame_url, vocals, video, aspect)
            else:
                await story_video(frame_url, shot, video, aspect)
        except Exception as error:
            plate = video.with_name(f"{video.stem}-plate.mp4")
            if plate.is_file():
                plate.replace(video)
                print(f"shot {shot.id} kept the picture video: {error}", flush=True)
            elif not video.is_file():
                raise
        if not video.is_file() or attempt == retries:
            break
        try:
            check = review_clip(video, shot, character, work)
        except Exception as error:
            print(f"verifier skipped: {error}", flush=True)
            break
        print(f"verifier {shot.id} passed={check.passed}", flush=True)
        if check.passed:
            break
        prompt = f"{prompt} {check.revision}".strip()
    tail = extract_frame(video, work / "picture" / f"{shot.id}-tail.jpg", at_end=True)
    return await upload_file(str(tail))


async def render_all(shots: list[Shot], characters: dict[str, Character], stills: dict[str, str], vocals: Path, work: Path, aspect: str, retries: int) -> list[Path]:
    tails: dict[int, asyncio.Task] = {}

    async def one(index: int, shot: Shot) -> str:
        character = characters.get(shot.character_id) or next(iter(characters.values()))
        reference = stills.get(character.id) or next(iter(stills.values()))
        if shot.continues_previous and index > 0:
            reference = await tails[index - 1]
        return await produce_shot(shot, character, reference, vocals, work, aspect, retries)

    for index, shot in enumerate(shots):
        tails[index] = asyncio.create_task(one(index, shot))
    await asyncio.gather(*tails.values())
    return [work / "output" / f"{shot.id}.mp4" for shot in shots]


async def run(audio: Path, name: str, aspect: str, max_shots: int, chorus: bool, retries: int) -> Path:
    Config.require_cloud()
    require_ffmpeg()
    work = ROOT / "result" / slug(name or audio.stem)
    work.mkdir(parents=True, exist_ok=True)
    (work / "name.txt").write_text(audio.stem, encoding="utf-8")
    source = audio
    if chorus:
        span_file = work / "chorus_span.json"
        chorus_wav = work / "chorus.wav"
        if chorus_wav.is_file() and span_file.is_file():
            saved = json.loads(span_file.read_text(encoding="utf-8"))
            start, end, total = float(saved["start"]), float(saved["end"]), float(saved["total"])
            source = chorus_wav
        else:
            total = probe_duration(audio)
            start, end = chorus_span(audio, total)
            span_file.write_text(
                json.dumps({"start": start, "end": end, "total": total}),
                encoding="utf-8",
            )
            source = cut_audio(audio, chorus_wav, start, end - start)
        print(f"chorus {start:.2f}-{end:.2f}s of {total:.2f}s", flush=True)
    print("preprocess", flush=True)
    analysis, beats, vocals = await prepare(source, work)
    print("screenwriter", flush=True)
    story = write_story(analysis, work)
    print("director", flush=True)
    shots = direct(analysis, story, beats, probe_duration(source), work, chorus_clip=chorus)
    if chorus:
        for shot in shots:
            shot.section = "chorus"
            shot.type = "lipsync_shot"
    if max_shots > 0:
        shots = shots[:max_shots]
    if not shots:
        raise RuntimeError("导演没有给出镜头")
    if not story.characters:
        raise RuntimeError("编剧没有给出角色")
    characters = {item.id: item for item in story.characters}
    used = []
    seen = set()
    for shot in shots:
        character = characters.get(shot.character_id) or story.characters[0]
        shot.character_id = character.id
        if character.id not in seen:
            seen.add(character.id)
            used.append(character)
    print(f"render {len(shots)} shot(s), {len(used)} character(s)", flush=True)
    stills = await render_stills(used, work, aspect)
    clips = await render_all(shots, characters, stills, vocals, work, aspect, retries)
    final = work / f"mv_{slug(name or audio.stem)}.mp4"
    ready = [clip for clip in clips if clip.is_file()]
    if not ready:
        raise RuntimeError("没有生成视频片段")
    return concat_with_song(ready, source, final)


def main() -> None:
    args = parse_args()
    audio = Path(args.audio).expanduser().resolve()
    if not audio.is_file():
        raise SystemExit(f"找不到音频：{audio}")
    final = asyncio.run(run(audio, args.name, args.aspect, args.max_shots, args.chorus, max(0, args.retries)))
    print(final)


if __name__ == "__main__":
    main()
