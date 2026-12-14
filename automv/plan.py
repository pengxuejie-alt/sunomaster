"""Beat snapping and the 70/30 shot mix. Pure functions, no model calls."""

from schemas import Shot


def nearest(time: float, beats: list[float]) -> float:
    if not beats:
        return time
    return min(beats, key=lambda beat: abs(beat - time))


def quantize_duration(length: float) -> float:
    return 5.0 if length < 7.5 else 10.0


def snap_shots(shots: list[Shot], beats: list[float], song_end: float) -> list[Shot]:
    ordered = sorted(shots, key=lambda shot: shot.start)
    snapped: list[Shot] = []
    cursor = 0.0
    for shot in ordered:
        start = max(cursor, nearest(shot.start, beats))
        if start >= song_end - 2:
            break
        remain = song_end - start
        if remain < 4.5:
            break
        duration = 5.0 if remain < 10 else 10.0
        end = start + duration
        snapped.append(shot.model_copy(update={"start": round(start, 3), "end": round(end, 3)}))
        cursor = end
    return snapped


def _duration(shot: Shot) -> float:
    return max(0.0, shot.end - shot.start)


def enforce_shot_mix(shots: list[Shot]) -> list[Shot]:
    """Story shots stay near 70%. Lipsync stays inside the chorus and near 30%."""
    mix = [shot.model_copy() for shot in shots]
    for shot in mix:
        if shot.type == "lipsync_shot" and shot.section != "chorus":
            shot.type = "story_shot"
    total = sum(_duration(shot) for shot in mix) or 1.0

    def lipsync_ratio() -> float:
        return sum(_duration(shot) for shot in mix if shot.type == "lipsync_shot") / total

    chorus = [shot for shot in mix if shot.section == "chorus"]
    while lipsync_ratio() > 0.35:
        extras = [shot for shot in mix if shot.type == "lipsync_shot"]
        if len(extras) <= 1:
            break
        victim = min(extras, key=_duration)
        victim.type = "story_shot"
    for shot in chorus:
        if lipsync_ratio() >= 0.25:
            break
        if shot.type == "story_shot":
            shot.type = "lipsync_shot"
    return mix
