from pydantic import BaseModel


class UploadResponse(BaseModel):
    # Fetchable now, but may expire (Supabase signs reads for one hour).
    url: str
    # Permanent. This is what clients send back and what the database stores.
    key: str
