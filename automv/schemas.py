from typing import Literal

from pydantic import BaseModel, Field


SectionLabel = Literal["intro", "verse", "chorus", "bridge", "outro"]
ShotType = Literal["story_shot", "lipsync_shot"]


class Section(BaseModel):
    label: SectionLabel
    start: float
    end: float


class LyricToken(BaseModel):
    text: str
    start: float
    end: float


class MusicUnderstanding(BaseModel):
    style: str
    mood: str
    vocal_gender: Literal["female", "male", "mixed", "instrumental"]
    vocal_timbre: str = ""
    sections: list[Section]
    lyrics: list[LyricToken]


class Character(BaseModel):
    id: str
    name: str
    gender: str
    appearance: str
    wardrobe: str
    lock_prompt: str = Field(description="English identity lock: face, hair, skin, clothes. No story action.")


class Storyboard(BaseModel):
    title: str
    logline: str
    characters: list[Character]


class Shot(BaseModel):
    id: str
    type: ShotType
    section: SectionLabel
    start: float
    end: float
    prompt: str
    character_id: str
    camera: str = ""
    continues_previous: bool = False


class ShotList(BaseModel):
    shots: list[Shot]


class VisualCheck(BaseModel):
    passed: bool
    identity_ok: bool
    distortion: bool
    revision: str = ""
