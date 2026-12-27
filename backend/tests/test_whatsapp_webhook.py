"""Integration tests for WhatsApp webhook endpoint."""

import os
import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app.main import app
from app.db.models import Citizen, Ticket
from app.config import settings

# Test database URL — same database the app under test uses. NEVER point
# this at production (a previous revision hardcoded the prod Supabase
# URL here, including its password).
DATABASE_URL = os.environ.get("DATABASE_URL")


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def db_engine():
    engine = create_engine(DATABASE_URL, connect_args={"connect_timeout": 10})
    yield engine
    engine.dispose()


def _make_test_phone() -> str:
    """Generate a test phone number that fits in VARCHAR(20) after 'whatsapp:' prefix is stripped."""
    # After stripping 'whatsapp:' (9 chars), we have 20 chars max.
    # Use format like '+1555' + 8 hex chars = 12 chars total
    return f"+1555{uuid.uuid4().hex[:8]}"


@pytest.fixture(autouse=True)
def cleanup(db_engine):
    """Clean up test data after each test."""
    yield
    with db_engine.begin() as conn:
        conn.execute(text("DELETE FROM tickets WHERE citizen_id IN (SELECT id FROM citizens WHERE phone LIKE '+1555%')"))
        conn.execute(text("DELETE FROM citizens WHERE phone LIKE '+1555%'"))
        conn.execute(text("DELETE FROM system_settings WHERE key LIKE 'whatsapp_draft:+1555%'"))


def _make_webhook_request(client, form_data, signature_header=None, env="development"):
    """Helper to make a webhook request with proper signature handling."""
    original_env = settings.ENV
    settings.ENV = env
    try:
        headers = {}
        if signature_header:
            headers["X-Twilio-Signature"] = signature_header
        response = client.post("/api/whatsapp/webhook", data=form_data, headers=headers)
        return response
    finally:
        settings.ENV = original_env


class TestWhatsAppWebhook:
    """Integration tests for the WhatsApp webhook endpoint."""

    @pytest.mark.asyncio
    async def test_location_pin_creates_ticket_with_gps_source(self, client, db_engine):
        """Location pin in payload should create ticket with location_source=gps."""
        phone = _make_test_phone()

        form_data = {
            "From": f"whatsapp:{phone}",
            "Body": "Pothole here",
            "NumMedia": "0",
            "Latitude": "19.0771",
            "Longitude": "72.9986",
        }

        with patch("app.routers.whatsapp.twilio_service.send_whatsapp_message", new_callable=AsyncMock) as mock_send:
            with patch("app.routers.whatsapp.enqueue_triage", new_callable=AsyncMock) as mock_enqueue:
                mock_enqueue.return_value = False
                response = _make_webhook_request(client, form_data, env="development")

        assert response.status_code == 200

        # Verify ticket created with gps source
        with db_engine.connect() as conn:
            row = conn.execute(
                text("SELECT id, citizen_id, latitude, longitude, location_source, category, description FROM tickets WHERE description = 'Pothole here'")
            ).fetchone()

        assert row is not None, "Ticket should be created"
        ticket_id, citizen_id, lat, lng, location_source, category, description = row
        assert location_source == "gps"
        assert lat == 19.0771
        assert lng == 72.9986
        assert category == "Roads & Potholes"  # keyword guess; pipeline mocked to not run

        # Verify citizen was created with phone
        with db_engine.connect() as conn:
            citizen = conn.execute(
                text("SELECT id, phone, name FROM citizens WHERE phone = :phone"),
                {"phone": phone}
            ).fetchone()
        assert citizen is not None
        assert citizen[1] == phone

    @pytest.mark.asyncio
    async def test_text_with_high_confidence_geocode_creates_ticket_geocoded(self, client, db_engine):
        """Text with high-confidence geocode should create ticket with location_source=geocoded."""
        phone = _make_test_phone()

        form_data = {
            "From": f"whatsapp:{phone}",
            "Body": "Pothole on Palm Beach Road, Vashi",
            "NumMedia": "0",
        }

        # Mock geocoding to return high confidence
        with patch("app.routers.whatsapp.geocoding_service.geocode", new_callable=AsyncMock) as mock_geocode:
            mock_geocode.return_value = (19.0771, 72.9986, 0.85, "Palm Beach Road, Vashi, Navi Mumbai")
            with patch("app.routers.whatsapp.twilio_service.send_whatsapp_message", new_callable=AsyncMock) as mock_send:
                mock_send.return_value = True
                response = _make_webhook_request(client, form_data, env="development")

        assert response.status_code == 200

        # Verify ticket created with geocoded source
        with db_engine.connect() as conn:
            row = conn.execute(
                text("SELECT latitude, longitude, location_source FROM tickets WHERE description = 'Pothole on Palm Beach Road, Vashi'")
            ).fetchone()

        assert row is not None, "Ticket should be created"
        lat, lng, location_source = row
        assert location_source == "geocoded"
        assert lat == 19.0771
        assert lng == 72.9986

    @pytest.mark.asyncio
    async def test_text_with_low_confidence_geocode_sends_retry_prompt_no_ticket(self, client, db_engine):
        """Text with low-confidence geocode should send retry prompt and NOT create ticket."""
        phone = _make_test_phone()

        form_data = {
            "From": f"whatsapp:{phone}",
            "Body": "Pothole near the market",
            "NumMedia": "0",
        }

        # Mock geocoding to return low confidence (below new threshold 0.3)
        with patch("app.routers.whatsapp.geocoding_service.geocode", new_callable=AsyncMock) as mock_geocode:
            mock_geocode.return_value = (19.08, 73.00, 0.25, "Market, Bangalore")
            with patch("app.routers.whatsapp.twilio_service.send_whatsapp_message", new_callable=AsyncMock) as mock_send:
                mock_send.return_value = True
                response = _make_webhook_request(client, form_data, env="development")

        assert response.status_code == 200

        # Verify NO ticket was created
        with db_engine.connect() as conn:
            count = conn.execute(
                text("SELECT count(*) FROM tickets WHERE description = 'Pothole near the market'")
            ).scalar()
        assert count == 0, "No ticket should be created for low confidence geocode"

        # Verify retry prompt was sent
        mock_send.assert_called_once()
        call_args = mock_send.call_args
        assert "location pin" in call_args[0][1].lower() or "landmark" in call_args[0][1].lower()

    @pytest.mark.asyncio
    async def test_second_message_after_failed_retry_sends_error_clears_state(self, client, db_engine):
        """Second message from same phone after failed retry should send error and clear retry state."""
        phone = _make_test_phone()

        form_data = {
            "From": f"whatsapp:{phone}",
            "Body": "Pothole near the market",
            "NumMedia": "0",
        }

        # First message - low confidence geocode (below new threshold 0.3)
        with patch("app.routers.whatsapp.geocoding_service.geocode", new_callable=AsyncMock) as mock_geocode:
            mock_geocode.return_value = (19.08, 73.00, 0.25, "Market, Bangalore")
            with patch("app.routers.whatsapp.twilio_service.send_whatsapp_message", new_callable=AsyncMock) as mock_send:
                mock_send.return_value = True
                response1 = _make_webhook_request(client, form_data, env="development")

        assert response1.status_code == 200

        # Second message - should send error message and clear retry state
        with patch("app.routers.whatsapp.twilio_service.send_whatsapp_message", new_callable=AsyncMock) as mock_send:
            mock_send.return_value = True
            response2 = _make_webhook_request(client, form_data, env="development")

        assert response2.status_code == 200

        # Verify error message was sent (not retry prompt)
        mock_send.assert_called_once()
        call_args = mock_send.call_args
        sent_message = call_args[0][1]
        assert "couldn't determine your location" in sent_message.lower() or "sorry" in sent_message.lower()

        # Verify no ticket created
        with db_engine.connect() as conn:
            count = conn.execute(
                text("SELECT count(*) FROM tickets WHERE description = 'Pothole near the market'")
            ).scalar()
        assert count == 0

    @pytest.mark.asyncio
    async def test_same_phone_twice_reuses_citizen(self, client, db_engine):
        """Same phone number messaging twice should reuse citizen, not duplicate."""
        phone = _make_test_phone()

        form_data = {
            "From": f"whatsapp:{phone}",
            "Body": "First report",
            "NumMedia": "0",
            "Latitude": "19.0771",
            "Longitude": "72.9986",
        }

        form_data2 = {
            "From": f"whatsapp:{phone}",
            "Body": "Second report",
            "NumMedia": "0",
            "Latitude": "19.0772",
            "Longitude": "72.9987",
        }

        with patch("app.routers.whatsapp.twilio_service.send_whatsapp_message", new_callable=AsyncMock) as mock_send:
            mock_send.return_value = True
            _make_webhook_request(client, form_data, env="development")
            _make_webhook_request(client, form_data2, env="development")

        # Verify only one citizen exists for this phone
        with db_engine.connect() as conn:
            count = conn.execute(
                text("SELECT count(*) FROM citizens WHERE phone = :phone"),
                {"phone": phone}
            ).scalar()
        assert count == 1, "Should reuse existing citizen"

        # Verify two tickets created for same citizen
        with db_engine.connect() as conn:
            rows = conn.execute(
                text("SELECT id, description FROM tickets WHERE citizen_id = (SELECT id FROM citizens WHERE phone = :phone)"),
                {"phone": phone}
            ).fetchall()
        assert len(rows) == 2
        descriptions = {row[1] for row in rows}
        assert "First report" in descriptions
        assert "Second report" in descriptions

    @pytest.mark.asyncio
    async def test_invalid_signature_in_production_returns_403(self, client):
        """Invalid/missing Twilio signature in non-development env should return 403."""
        phone = _make_test_phone()

        form_data = {
            "From": f"whatsapp:{phone}",
            "Body": "Test report",
            "NumMedia": "0",
            "Latitude": "19.0771",
            "Longitude": "72.9986",
        }

        # No signature header, production env
        response = _make_webhook_request(client, form_data, signature_header=None, env="production")

        assert response.status_code == 403
        assert "Invalid Twilio signature" in response.json().get("detail", "")

    @pytest.mark.asyncio
    async def test_pipeline_exception_ticket_persists_fallback_confirmation(self, client, db_engine):
        """Pipeline exception should not 500 - ticket persists, fallback confirmation sent."""
        phone = _make_test_phone()

        form_data = {
            "From": f"whatsapp:{phone}",
            "Body": "Pipeline error test",
            "NumMedia": "0",
            "Latitude": "19.0771",
            "Longitude": "72.9986",
        }

        # Mock enqueue to raise exception
        with patch("app.routers.whatsapp.enqueue_triage", new_callable=AsyncMock) as mock_enqueue:
            mock_enqueue.side_effect = Exception("Pipeline crashed")
            with patch("app.routers.whatsapp.twilio_service.send_whatsapp_message", new_callable=AsyncMock) as mock_send:
                mock_send.return_value = True
                response = _make_webhook_request(client, form_data, env="development")

        assert response.status_code == 200, "Should not 500 on pipeline failure"

        # Verify ticket was created despite pipeline failure
        with db_engine.connect() as conn:
            row = conn.execute(
                text("SELECT id, status FROM tickets WHERE description = 'Pipeline error test'")
            ).fetchone()
        assert row is not None, "Ticket should persist even if pipeline fails"
        ticket_id, status = row
        assert status == "reported"

        # Verify fallback confirmation was sent (not the detailed one)
        mock_send.assert_called_once()
        call_args = mock_send.call_args
        sent_message = call_args[0][1]
        assert "team will review" in sent_message.lower() or "categorize this shortly" in sent_message.lower()


class TestSeparateMessages:
    """WhatsApp delivers photo, words and location as separate messages."""

    def _send(self, client, phone, keys=(), **fields):
        form = {"From": f"whatsapp:{phone}", "Body": "", "NumMedia": "0", **fields}
        sent = AsyncMock(return_value=True)
        with patch("app.routers.whatsapp.twilio_service.send_whatsapp_message", sent), \
             patch("app.routers.whatsapp.twilio_service.download_media", AsyncMock(side_effect=list(keys))), \
             patch("app.routers.whatsapp.geocoding_service.geocode", AsyncMock(return_value=None)), \
             patch("app.routers.whatsapp.enqueue_triage", AsyncMock(return_value=True)) as enqueue:
            response = _make_webhook_request(client, form)
        assert response.status_code == 200
        return sent.call_args[0][1], enqueue

    def _tickets(self, db_engine, phone):
        with db_engine.connect() as conn:
            return conn.execute(text(
                "SELECT description, category, original_media_url, voice_note_url, expected_resolution_at "
                "FROM tickets WHERE citizen_id = (SELECT id FROM citizens WHERE phone = :p)"), {"p": phone}).fetchall()

    def test_photo_voice_then_pin_make_one_report(self, client, db_engine):
        phone = _make_test_phone()
        reply, _ = self._send(
            client, phone, keys=["/twilio/2026/01/01/a.jpg"], Body="Garbage piled up",
            NumMedia="1", MediaUrl0="https://api.twilio.com/m0", MediaContentType0="image/jpeg")
        assert "location" in reply and "saved your photo" in reply
        self._send(
            client, phone, keys=["/twilio/2026/01/01/b.ogg"],
            NumMedia="1", MediaUrl0="https://api.twilio.com/m1", MediaContentType0="audio/ogg; codecs=opus")
        assert self._tickets(db_engine, phone) == []

        reply, enqueue = self._send(client, phone, Latitude="19.03", Longitude="73.04")

        [row] = self._tickets(db_engine, phone)
        assert row[:4] == ("Garbage piled up", "Garbage & Sanitation",
                           "/twilio/2026/01/01/a.jpg", "/twilio/2026/01/01/b.ogg")
        assert row[4] is not None
        assert "photo and voice note" in reply
        enqueue.assert_awaited_once()

    def test_pin_first_then_words(self, client, db_engine):
        phone = _make_test_phone()
        reply, _ = self._send(client, phone, Latitude="19.03", Longitude="73.04")
        assert "what is wrong" in reply
        self._send(client, phone, Body="Water pipe burst")
        [row] = self._tickets(db_engine, phone)
        assert row[1] == "Water Leak"

    def test_typing_an_email_never_links_that_web_account(self, client, db_engine):
        email = f"{uuid.uuid4().hex}@t.local"
        with db_engine.begin() as conn:
            conn.execute(text("INSERT INTO citizens (id, name, email) VALUES (:i, 'Web', :e)"),
                         {"i": str(uuid.uuid4()), "e": email})
        phone = _make_test_phone()
        self._send(client, phone, Body=f"Water pipe burst, mail {email}")
        reply, _ = self._send(client, phone, Latitude="19.03", Longitude="73.04")
        assert "Profile page" in reply
        assert len(self._tickets(db_engine, phone)) == 1
        with db_engine.connect() as conn:
            assert conn.execute(text("SELECT phone FROM citizens WHERE email = :e"), {"e": email}).scalar() is None

    def test_a_pin_outside_the_city_is_asked_for_again(self, client, db_engine):
        phone = _make_test_phone()
        reply, _ = self._send(client, phone, Body="Pothole", Latitude="18.52", Longitude="73.85")
        assert "outside the area" in reply and self._tickets(db_engine, phone) == []
        self._send(client, phone, Latitude="19.0771", Longitude="72.9986")
        assert len(self._tickets(db_engine, phone)) == 1

    def test_greeting_gets_help_and_creates_nothing(self, client, db_engine):
        phone = _make_test_phone()
        reply, _ = self._send(client, phone, Body="Hi")
        assert "share your location" in reply
        with db_engine.connect() as conn:
            assert conn.execute(text("SELECT count(*) FROM citizens WHERE phone = :p"), {"p": phone}).scalar() == 0

    def test_reply_goes_in_the_response_without_twilio_keys(self, client):
        response = _make_webhook_request(
            client, {"From": f"whatsapp:{_make_test_phone()}", "Body": "hello", "NumMedia": "0"})
        assert "<Response><Message>Hi, this is UrbanPulse" in response.text


# Note: Tests require DATABASE_URL and SUPABASE_JWT_SECRET to be set in environment
# Run with: pytest backend/tests/test_whatsapp_webhook.py -v