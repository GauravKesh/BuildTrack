from unittest.mock import AsyncMock, MagicMock, patch
import pytest
from sqlalchemy import select

from app.core.config import settings
from app.db.models.project import Site


@pytest.mark.asyncio
async def test_assistant_requires_auth(async_client):
    resp = await async_client.post(
        "/api/v1/assistant/chat",
        json={"message": "What is the site status?"},
    )
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_assistant_validates_empty_message(async_client, admin_headers):
    resp = await async_client.post(
        "/api/v1/assistant/chat",
        json={"message": ""},
        headers=admin_headers,
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_assistant_missing_key_returns_503(async_client, admin_headers, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    resp = await async_client.post(
        "/api/v1/assistant/chat",
        json={"message": "Check alerts"},
        headers=admin_headers,
    )
    assert resp.status_code == 503


@pytest.mark.asyncio
async def test_assistant_chat_success_with_site_context(
    async_client, admin_headers, db_session, monkeypatch
):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-dummy-key-never-logged")
    monkeypatch.setattr(settings, "GEMINI_MODEL", "gemini-2.5-flash")

    site = (await db_session.execute(select(Site).limit(1))).scalar_one()

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "candidates": [
            {
                "content": {
                    "parts": [{"text": "Site telemetry is nominal with active rules monitoring."}]
                }
            }
        ]
    }

    mock_client_instance = AsyncMock()
    mock_client_instance.post.return_value = mock_resp
    mock_client_cls = MagicMock()
    mock_client_cls.return_value.__aenter__.return_value = mock_client_instance

    with patch("app.services.assistant_service.httpx.AsyncClient", mock_client_cls):
        resp = await async_client.post(
            "/api/v1/assistant/chat",
            json={
                "message": "Summarize current site safety",
                "history": [{"role": "user", "content": "Hello"}],
                "site_id": str(site.id),
                "current_path": "/dashboard",
            },
            headers=admin_headers,
        )

    assert resp.status_code == 200
    body = resp.json()
    assert "nominal" in body["reply"]
    assert body["model"] == "gemini-2.5-flash"
    assert body["site_context_used"] is True
    assert "active_alerts" in body["context_summary"]
    assert "test-dummy-key-never-logged" not in str(body)


@pytest.mark.asyncio
async def test_assistant_upstream_error_surfaces_cleanly(
    async_client, admin_headers, monkeypatch
):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-dummy-key-never-logged")

    mock_resp = MagicMock()
    mock_resp.status_code = 403
    mock_resp.json.return_value = {
        "error": {"code": 403, "message": "Consumer suspended"}
    }

    mock_client_instance = AsyncMock()
    mock_client_instance.post.return_value = mock_resp
    mock_client_cls = MagicMock()
    mock_client_cls.return_value.__aenter__.return_value = mock_client_instance

    with patch("app.services.assistant_service.httpx.AsyncClient", mock_client_cls):
        resp = await async_client.post(
            "/api/v1/assistant/chat",
            json={"message": "Summarize status"},
            headers=admin_headers,
        )

    assert resp.status_code == 502
    assert "403" in resp.text
    assert "test-dummy-key-never-logged" not in resp.text
