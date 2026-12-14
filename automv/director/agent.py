import json
from pathlib import Path

from config import Config
from gemini_client import generate_structured
from plan import enforce_shot_mix, snap_shots
from schemas import MusicUnderstanding, Shot, ShotList, Storyboard


def _cover_song(shots: list[Shot], song_end: float) -> list[Shot]:
    if shots or song_end <= 0:
        return shots
    return [Shot(
        id="s01",
        type="story_shot",
        section="verse",
        start=0,
        end=min(10, song_end),
        prompt="A cinematic wide shot that follows the song mood, no readable text.",
        character_id="lead",
        camera="wide",
    )]


def direct(analysis: MusicUnderstanding, story: Storyboard, beats: list[float], song_end: float, work: Path, chorus_clip: bool = False) -> list[Shot]:
    length_rule = (
        "This file is only the chorus. Plan exactly one lipsync_shot from 0 to 5 seconds, close-up of the lead singing."
        if chorus_clip or song_end <= 12
        else "About 70% of the duration must be story_shot: narrative or empty scenery. About 30% must be lipsync_shot: a close-up of the lead singing, only inside chorus sections."
    )
    drafted = generate_structured(
        Config.GEMINI_PRO_MODEL,
        (
            "Plan a music video shot list.\n"
            f"{length_rule}\n"
            "Each shot is 5 or 10 seconds. Shots run in order and cover the audio without large gaps.\n"
            "prompts are English image-to-video prompts. Include the character_id from the character bank.\n"
            "Set continues_previous true only when the next shot is the same continuous take.\n"
            f"Song end: {song_end:.2f} seconds.\n"
            f"Analysis: {analysis.model_dump_json()}\n"
            f"Story: {story.model_dump_json()}"
        ),
        ShotList,
        system="You are the director. Return structured JSON only.",
    )
    snapped = snap_shots(_cover_song(drafted.shots, song_end), beats, song_end)
    mixed = enforce_shot_mix(snapped)
    for index, shot in enumerate(mixed, start=1):
        shot.id = f"s{index:02d}"
    (work / "camera.json").write_text(json.dumps([shot.model_dump() for shot in mixed], ensure_ascii=False, indent=2), encoding="utf-8")
    return mixed
