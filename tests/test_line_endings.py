import os
import sys

sys.path.insert(0, os.path.abspath("backend"))

from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


def test_autofix_normalizes_crlf_once_and_then_converges():
    content = "![Схема](screen.png)\r\nТекст."

    first = client.post("/api/autofix", data={"content": content})

    assert first.status_code == 200
    assert first.json()["fixed_content"] == "![Схема](screen.png)\nТекст."
    assert first.json()["fixes_applied"] == ["Унифицированы переводы строк"]

    second = client.post("/api/autofix", data={"content": first.json()["fixed_content"]})

    assert second.status_code == 200
    assert second.json()["fixed_content"] == first.json()["fixed_content"]
    assert second.json()["fixes_applied"] == []


def test_autofix_keeps_reporting_a_real_caption_trailing_dot():
    response = client.post("/api/autofix", data={"content": "![Схема.](screen.png)"})

    assert response.status_code == 200
    assert any("Нормализована подпись иллюстрации" in fix for fix in response.json()["fixes_applied"])
    assert response.json()["fixed_content"] == "![Схема](screen.png)"


def test_session_update_content_normalizes_crlf_and_lone_cr():
    from app.engine.sessions import SessionManager

    async def update():
        manager = SessionManager()
        session = manager.get_or_create()
        await manager.update_content(session.token, "Первая строка\r\nВторая строка\rТретья строка")
        return session.content

    import asyncio

    assert asyncio.run(update()) == "Первая строка\nВторая строка\nТретья строка"


def test_content_patch_with_crlf_keeps_stored_session_content_lf():
    token = client.get("/api/session/init").json()["token"]
    initial = client.post(f"/api/session/{token}/sync", json={"content": "До\nПосле"}).json()

    response = client.post(f"/api/session/{token}/sync", json={
        "content_patches": [{"start": 3, "delete_count": 0, "insert": "вставка\r\n"}],
        "expected_revision": initial["revision"],
    })

    assert response.status_code == 200
    stored = client.get(f"/api/session/init?token={token}").json()["content"]
    assert stored == "До\nвставка\nПосле"
    assert "\r" not in stored


def test_session_autofix_and_mcp_section_update_keep_content_lf():
    token = client.get("/api/session/init").json()["token"]
    initial = client.post(f"/api/session/{token}/sync", json={
        "content": "![Схема](screen.png)\r\nТекст.",
    }).json()
    assert client.get(f"/api/session/init?token={token}").json()["content"].count("\r") == 0

    autofix = client.post("/api/autofix", data={"content": "![Схема](screen.png)\r\nТекст."})
    assert autofix.status_code == 200
    assert len(autofix.json()["fixes_applied"]) <= 1
    second_autofix = client.post("/api/autofix", data={"content": autofix.json()["fixed_content"]})
    assert second_autofix.json()["fixes_applied"] == []

    mcp = client.post(f"/api/mcp?token={token}", json={
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {
            "name": "append_or_update_section",
            "arguments": {
                "section_heading": "# Вывод",
                "section_content": "Первая строка\r\nВторая строка",
                "expected_revision": initial["revision"],
            },
        },
    })

    assert mcp.status_code == 200
    assert mcp.json()["result"]["isError"] is False
    stored = client.get(f"/api/session/init?token={token}").json()["content"]
    assert "\r" not in stored
    assert "Первая строка\nВторая строка" in stored
