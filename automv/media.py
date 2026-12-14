"""ffmpeg and pydub helpers. No neural nets."""

import shutil
import subprocess
from pathlib import Path


def ffmpeg_bin() -> str:
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return ""


def require_ffmpeg() -> str:
    binary = ffmpeg_bin()
    if not binary:
        raise SystemExit("需要 ffmpeg。可以安装 imageio-ffmpeg，或把 ffmpeg 放进 PATH。")
    return binary


def run_ffmpeg(args: list[str]) -> None:
    command = [require_ffmpeg(), "-y", "-hide_banner", "-loglevel", "error", *args]
    completed = subprocess.run(command, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if completed.returncode != 0:
        detail = (completed.stderr or completed.stdout or "ffmpeg 失败").strip()
        raise RuntimeError(detail[-500:])


def download(url: str, dest: Path) -> Path:
    import requests

    dest.parent.mkdir(parents=True, exist_ok=True)
    with requests.get(url, stream=True, timeout=180) as response:
        response.raise_for_status()
        with dest.open("wb") as handle:
            for chunk in response.iter_content(1024 * 256):
                if chunk:
                    handle.write(chunk)
    return dest


def mix_accompaniment(stems: list[Path], dest: Path) -> Path:
    existing = [path for path in stems if path.is_file() and path.stat().st_size > 0]
    if not existing:
        raise RuntimeError("没有分离出伴奏")
    if len(existing) == 1:
        run_ffmpeg(["-i", str(existing[0]), str(dest)])
        return dest
    inputs: list[str] = []
    for path in existing:
        inputs.extend(["-i", str(path)])
    run_ffmpeg([*inputs, "-filter_complex", f"amix=inputs={len(existing)}:normalize=0", str(dest)])
    return dest


def probe_duration(path: Path) -> float:
    completed = subprocess.run([require_ffmpeg(), "-hide_banner", "-i", str(path)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    match = None
    import re

    match = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", completed.stderr or "")
    if not match:
        raise RuntimeError(f"读不到音频时长：{path.name}")
    hours, minutes, seconds = match.groups()
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


def cut_audio(source: Path, dest: Path, start: float, duration: float) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    run_ffmpeg([
        "-ss", f"{max(0.0, start):.3f}",
        "-t", f"{duration:.3f}",
        "-i", str(source),
        "-ac", "2",
        "-ar", "44100",
        str(dest),
    ])
    return dest


def slice_audio(source: Path, dest: Path, start: float, end: float) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    duration = max(2.0, end - start)
    run_ffmpeg([
        "-ss", f"{max(0.0, start):.3f}",
        "-t", f"{duration:.3f}",
        "-i", str(source),
        "-vn", "-ac", "1", "-ar", "44100",
        str(dest),
    ])
    return dest


def extract_frame(video: Path, dest: Path, at_end: bool) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if at_end:
        run_ffmpeg(["-sseof", "-0.08", "-i", str(video), "-frames:v", "1", str(dest)])
    else:
        run_ffmpeg(["-ss", "0.4", "-i", str(video), "-frames:v", "1", str(dest)])
    return dest


def concat_with_song(clips: list[Path], song: Path, dest: Path) -> Path:
    listing = dest.with_suffix(".txt")
    lines = []
    for clip in clips:
        escaped = clip.resolve().as_posix().replace("'", "'\\''")
        lines.append(f"file '{escaped}'")
    listing.write_text("\n".join(lines) + "\n", encoding="utf-8")
    dest.parent.mkdir(parents=True, exist_ok=True)
    run_ffmpeg([
        "-f", "concat", "-safe", "0", "-i", str(listing),
        "-i", str(song),
        "-map", "0:v:0", "-map", "1:a:0",
        "-c:v", "libx264", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k",
        "-shortest",
        str(dest),
    ])
    return dest
