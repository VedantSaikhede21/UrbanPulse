from typing import Optional

from pydantic import BaseModel


class UploadResponse(BaseModel):
    # Fetchable now, but may expire (Supabase signs reads for one hour).
    url: str
    # Permanent. This is what clients send back and what the database stores.
    key: str
    # Where a photo was taken, when the camera recorded it. The stored file has
    # this removed.
    latitude: Optional[float] = None
    longitude: Optional[float] = None
