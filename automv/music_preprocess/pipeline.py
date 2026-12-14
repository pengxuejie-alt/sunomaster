import json
from pathlib import Path

from config import Config
from fal_queue import result_url, run_fal, upload_file
from gemini_client import generate_structured, upload_media
from media import download, mix_accompaniment
from schemas import MusicUnderstanding, Section


async def separate(song: Path, work: Path) -> tuple[Path, Path]:
    audio_url = await upload_file(str(song))
    separated = await run_fal("fal-ai/demucs", {
        "audio_url": audio_url,
        "model": "htdemucs",
        "stems": ["vocals", "drums", "bass", "other"],
        "output_format": "wav",
    })
    vocals = work / "vocals.wav"
    download(result_url(separated, "vocals"), vocals)
    stem_paths = []
    for name in ("drums", "bass", "other"):
        url = result_url(separated, name)
        if not url:
            continue
        path = work / f"{name}.wav"
        download(url, path)
        stem_paths.append(path)
    accompaniment = mix_accompaniment(stem_paths, work / "no_vocals.wav")
    return vocals, accompaniment


def understand(song: Path, work: Path) -> MusicUnderstanding:
    uploaded = upload_media(str(song))
    from google.genai import types

    analysis = generate_structured(
        Config.GEMINI_FLASH_MODEL,
        [
            types.Part.from_uri(file_uri=uploaded.uri, mime_type=uploaded.mime_type or "audio/mpeg"),
            (
                "Listen to this full song. Return structured JSON only. "
                "Describe style, mood, and the lead vocal gender and timbre. "
                "Split the form into intro, verse, chorus, bridge, and outro with start and end seconds. "
                "Transcribe lyrics as short line or word tokens, each with start and end seconds. "
                "Keep the original lyric language. Use an empty lyrics list for instrumentals."
            ),
        ],
        MusicUnderstanding,
        system="You are a music analyst. Times are seconds from the start of the file.",
    )
    (work / "analysis.json").write_text(analysis.model_dump_json(indent=2), encoding="utf-8")
    return analysis


def beats_of(song: Path, work: Path) -> list[float]:
    import librosa

    samples, rate = librosa.load(song, sr=22050, mono=True)
    _tempo, frames = librosa.beat.beat_track(y=samples, sr=rate, units="frames")
    times = [round(float(second), 3) for second in librosa.frames_to_time(frames, sr=rate)]
    (work / "beats.json").write_text(json.dumps({"beats": times}, indent=2), encoding="utf-8")
    return times


def chorus_span(song: Path, total: float) -> tuple[float, float]:
    from google.genai import types

    from gemini_client import generate_structured, upload_media

    class Chorus(Section):
        pass

    uploaded = upload_media(str(song))
    try:
        found = generate_structured(
            Config.GEMINI_FLASH_MODEL,
            [
                types.Part.from_uri(file_uri=uploaded.uri, mime_type=uploaded.mime_type or "audio/mpeg"),
                "Find the first chorus. Return label chorus plus start and end in seconds.",
            ],
            Chorus,
            system="You are locating the chorus of a song.",
        )
        start = max(0.0, min(found.start, max(0.0, total - 6)))
    except Exception as error:
        print(f"chorus label failed, using 40% mark: {error}", flush=True)
        start = max(0.0, total * 0.4)
    duration = 6.0 if total - start >= 6 else max(5.0, total - start)
    return start, min(total, start + duration)


async def prepare(song: Path, work: Path) -> tuple[MusicUnderstanding, list[float], Path]:
    work.mkdir(parents=True, exist_ok=True)
    vocals = work / "vocals.wav"
    if not vocals.is_file() or vocals.stat().st_size < 1000:
        vocals, _accompaniment = await separate(song, work)
    analysis_path = work / "analysis.json"
    if analysis_path.is_file():
        analysis = MusicUnderstanding.model_validate_json(analysis_path.read_text(encoding="utf-8"))
    else:
        analysis = understand(song, work)
    beats_path = work / "beats.json"
    if beats_path.is_file():
        beats = json.loads(beats_path.read_text(encoding="utf-8"))["beats"]
    else:
        beats = beats_of(song, work)
    return analysis, beats, vocals
