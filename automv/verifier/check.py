from pathlib import Path

from config import Config
from gemini_client import generate_structured, upload_media
from media import extract_frame
from schemas import Character, Shot, VisualCheck


def review_clip(video: Path, shot: Shot, character: Character, work: Path) -> VisualCheck:
    frame = extract_frame(video, work / "verify" / f"{shot.id}.jpg", at_end=False)
    from google.genai import types

    uploaded = upload_media(str(frame))
    return generate_structured(
        Config.GEMINI_FLASH_MODEL,
        [
            types.Part.from_uri(file_uri=uploaded.uri, mime_type=uploaded.mime_type or "image/jpeg"),
            (
                "Check this music-video frame. Fail it when the face is distorted, the body is malformed, "
                "or the person does not match the locked description. "
                "If it fails, revision must be one English sentence that fixes the prompt.\n"
                f"Locked character: {character.lock_prompt}\nShot prompt: {shot.prompt}"
            ),
        ],
        VisualCheck,
        system="You are the visual verifier. Be strict about identity and anatomy.",
    )
