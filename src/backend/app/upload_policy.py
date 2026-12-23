"""The sole HTTP route permitted to receive raw recording bytes."""

import re

AUDIO_UPLOAD_PATH = "/api/transcriptions"


def is_audio_upload(scope) -> bool:
    return scope["type"] == "http" and scope.get("method") == "POST" and scope.get("path") == AUDIO_UPLOAD_PATH

_UUID = r"[0-9a-fA-F-]{36}"
_PHOTO_UPLOAD = re.compile(rf"/api/entries/{_UUID}/photos/{_UUID}/?")


def is_photo_upload(scope) -> bool:
    return (
        scope["type"] == "http" and scope.get("method") in {"POST", "PATCH"}
        and _PHOTO_UPLOAD.fullmatch(scope.get("path", "")) is not None
    )
