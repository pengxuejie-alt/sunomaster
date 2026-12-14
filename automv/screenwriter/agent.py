import json
from pathlib import Path

from config import Config
from gemini_client import generate_structured
from schemas import MusicUnderstanding, Storyboard


def write_story(analysis: MusicUnderstanding, work: Path) -> Storyboard:
    story = generate_structured(
        Config.GEMINI_PRO_MODEL,
        (
            "Write a music-video story and a locked character bank from this song analysis.\n"
            "Image prompts later must be in English. lock_prompt must describe only face, hair, skin, age, and wardrobe, "
            "with no action and no camera move, so every shot can reuse it.\n"
            "Keep one lead singer whose gender matches vocal_gender when it is female or male.\n"
            f"{analysis.model_dump_json()}"
        ),
        Storyboard,
        system="You are the screenwriter. Return structured JSON. Do not invent extra lead singers.",
    )
    (work / "story.json").write_text(story.model_dump_json(indent=2), encoding="utf-8")
    (work / "characters.json").write_text(json.dumps([item.model_dump() for item in story.characters], ensure_ascii=False, indent=2), encoding="utf-8")
    return story
