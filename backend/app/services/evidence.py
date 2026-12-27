"""Stored media: which key a value refers to, and its bytes.

New rows hold storage keys. Older rows hold URLs; only our own are resolved
back to keys. Nothing here fetches a URL, so a stored or submitted value can
never make the server call another host.
"""
from typing import Optional
from urllib.parse import unquote, urlparse

import structlog

from app.config import settings
from app.services.storage import get_storage

logger = structlog.get_logger(__name__)

# Gemini rejects inline requests over 20 MB, and two photos share one request.
MAX_INLINE_BYTES = 9 * 1024 * 1024


def media_key(stored: Optional[str]) -> Optional[str]:
    """Return the storage key behind a stored value, or None if it is not ours."""
    if not stored:
        return None
    value = stored.strip()
    parsed = urlparse(value)
    if parsed.scheme:
        if parsed.scheme not in ("http", "https"):
            return None
        path = unquote(parsed.path)
        supabase = urlparse(settings.SUPABASE_URL or "")
        bucket = (settings.SUPABASE_STORAGE_BUCKET or "").strip()
        if bucket and parsed.netloc == supabase.netloc:
            for kind in ("sign", "public", "authenticated"):
                prefix = f"/storage/v1/object/{kind}/{bucket}/"
                if path.startswith(prefix):
                    return path[len(prefix):]
        # A local-storage URL: read from our own disk, whatever host it names.
        if not bucket and path.startswith("/uploads/"):
            return path[len("/uploads"):]
        return None
    # "/uploads/uploads/..." is the public path of the key "/uploads/...".
    if value.startswith("/uploads/uploads/") or value.startswith("/uploads/twilio/") or value.startswith("/uploads/closures/"):
        return value[len("/uploads"):]
    return value


def sniff_mime(content: bytes) -> Optional[str]:
    head = content[:16]
    if head.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if head.startswith(b"\x89PNG"):
        return "image/png"
    if head.startswith(b"RIFF") and head[8:12] == b"WEBP":
        return "image/webp"
    if head.startswith(b"RIFF") and head[8:12] == b"WAVE":
        return "audio/wav"
    if head.startswith(b"\x1a\x45\xdf\xa3"):
        return "audio/webm"
    if head.startswith(b"OggS"):
        return "audio/ogg"
    if head.startswith(b"ID3") or head[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
        return "audio/mp3"
    if head[4:8] == b"ftyp":
        return "audio/mp4" if head[8:11] == b"M4A" else "video/mp4"
    return None


def load_media(stored: Optional[str]) -> Optional[tuple[bytes, str]]:
    """Return (bytes, mime type), or None if the media cannot be read."""
    key = media_key(stored)
    if key is None:
        return None
    try:
        content = get_storage().read_bytes(key)
    except Exception as e:
        logger.warning("media_read_failed", key=key, error=type(e).__name__)
        return None
    mime = sniff_mime(content)
    if mime is None or len(content) > MAX_INLINE_BYTES:
        return None
    return content, mime
