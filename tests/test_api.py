"""End-to-end checks with a fresh database, clock-independent daily and local guide."""

from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from server.database import BrowserSession, Visitor
from server.main import app
from server.security import COOKIE, digest

PLAN = {"topic": "pharaohs", "minutes": 45, "difficulty": "medium", "daily": False}
PREVIEW = {k: v for k, v in PLAN.items() if k != "daily"}
ACCOUNT = {"email": "visitor@example.org", "password": "test-phrase-2026"}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("GEM_DATABASE_URL", f"sqlite:///{(tmp_path / 'isolated.db').as_posix()}")
    with TestClient(app, base_url="https://testserver") as c:
        yield c


def post(c, endpoint, status=200, **fields):
    response = c.post(f"/api/{endpoint}", json=fields)
    assert response.status_code == status, response.text[:500]
    if status >= 400:
        assert isinstance(response.json()["detail"], str)
    return response.json()


def active(state):
    return next(m for m in state["quest"]["missions"] if m["status"] in ("opened", "ready"))


def check_in(client, state, manual=False):
    m = active(state)
    code = None if manual else f"GEMQUEST:1:{m['exhibitId']}"
    current = active(post(client, "check-in", missionId=m["id"], code=code))
    assert current["checkIn"] == ("manual" if manual else "scan")
    return current


def key(m, previous=None):
    """Derive the expected option independently from the curated data."""
    question = m["challenge"]
    source = app.state.items[m["exhibitId"]]["challenges"]
    raw = next((q for q in source if q["question"] == question["question"]), None)
    if raw:
        return question["options"].index(raw["options"][raw["correct"]])
    assert question["type"] == "match"
    text = app.state.items[m["exhibitId"]]["clue"]["en"]
    if question["level"] == "hard":
        text = app.state.items[previous]["clue"]["en"] + " · " + text
    return [o["en"] for o in question["options"]].index(text)


def solve(client, m, previous=None):
    data = post(client, "answer", missionId=m["id"], option=key(m, previous))
    assert data["result"]["correct"]
    assert data["result"]["explanation"]["ar"]
    assert data["result"]["xp"] == m["xp"]
    return data["state"]


def test_guest_upgrade_login_revocation_and_isolation(client):
    assert client.get("/api/health").json() == {"status": "ok"}
    post(client, "quests", 401, **PLAN)
    response = client.post("/api/session", json={})
    assert response.json()["guest"]
    for flag in ("HttpOnly", "Secure", "SameSite=lax"):
        assert flag in response.headers["set-cookie"]
    assert response.headers["cache-control"] == "no-store"
    assert all("challenges" not in e for e in response.json()["exhibits"])
    guest_key = client.cookies[COOKIE]
    state = post(client, "quests", **PLAN)
    first = check_in(client, state)
    solve(client, first)
    upgraded = post(client, "register", name="Amal", **ACCOUNT)
    assert not upgraded["guest"] and upgraded["xp"] == 30
    assert upgraded["profile"]["name"] == "Amal"
    auth_key = client.cookies[COOKIE]
    assert guest_key != auth_key
    with Session(app.state.engine) as db:
        user = db.scalar(select(Visitor).where(Visitor.account == ACCOUNT["email"]))
        assert ACCOUNT["password"] not in user.password
        assert db.get(BrowserSession, digest(auth_key))
        assert db.get(BrowserSession, digest(guest_key)) is None
    fresh = post(client, "logout")
    assert fresh["guest"] and not fresh["xp"] and not fresh["quest"]
    with Session(app.state.engine) as db:
        assert db.get(BrowserSession, digest(auth_key)) is None
    post(client, "register", 409, name="Amal", **ACCOUNT)
    post(client, "login", 401, email=ACCOUNT["email"], password="wrong-password")
    restored = post(client, "login", email=" VISITOR@example.org ", password=ACCOUNT["password"])
    assert restored["quest"] == upgraded["quest"]
    assert restored["xp"] == upgraded["xp"]


def test_marker_sequence_hints_adaptation_and_finish(client):
    post(client, "session")
    state = post(client, "quests", **PLAN)
    first, second, third, fourth = state["quest"]["missions"]
    assert first["exhibitId"] == "mask"
    assert all(m["challenge"] is None for m in (first, second, third, fourth))
    post(client, "check-in", 409, missionId=second["id"], code=None)
    post(client, "check-in", 400, missionId=first["id"], code="GEMQUEST:1:ankh")
    post(client, "answer", 409, missionId=first["id"], option=0)
    m = check_in(client, state)
    assert m["challenge"]["level"] == "medium"
    assert m["challenge"]["hint"] is None
    assert "correct" not in m["challenge"] and "explanation" not in m["challenge"]
    assert active(post(client, "hint", missionId=m["id"]))["challenge"]["hint"]["en"]
    post(client, "answer", 422, missionId=m["id"], option=100)
    wrong = post(client, "answer", missionId=m["id"], option=(key(m) + 1) % len(m["challenge"]["options"]))
    assert wrong["result"] == {"correct": False, "explanation": None, "xp": 0}
    assert wrong["state"]["stats"] == {"correct": 0, "incorrect": 1}
    state = solve(client, active(wrong["state"]))
    assert state["xp"] == 25
    post(client, "answer", 409, missionId=m["id"], option=key(m))
    for level in ("easy", "medium", "hard"):
        m = check_in(client, state, manual=True)
        assert m["challenge"]["level"] == level
        state = solve(client, m, previous=third["exhibitId"])
    assert m["challenge"]["type"] == "match"
    assert state["stats"] == {"correct": 4, "incorrect": 1}
    assert state["history"] == [state["quest"]]
    assert state["quest"]["completedAt"]
    assert state["xp"] == state["quest"]["xp"] == 135
    assert state["level"] == 2 and state["nextLevel"] == 200
    assert state["recommended"] != PLAN["topic"]
    awards = {b["id"] for b in state["badges"] if b["earnedAt"]}
    assert {"explorer", "scholar", "pharaoh"} <= awards
    assert post(client, "session") == state


def test_daily_pauses_and_restores_open_challenge(client):
    post(client, "session")
    main = post(client, "quests", **PLAN)
    open_mission = check_in(client, main)
    daily_plan = {**PLAN, "daily": True}
    daily = post(client, "quests", **daily_plan)
    assert daily["suspended"]["id"] == main["quest"]["id"]
    assert len(daily["quest"]["missions"]) == 1
    assert active(daily)["exhibitId"] == main["dailyId"]
    assert not daily["dailyDone"]
    post(client, "answer", 409, missionId=open_mission["id"], option=0)
    solved = solve(client, check_in(client, daily))
    assert solved["dailyDone"] and solved["xp"] == 55
    post(client, "quests", 409, **daily_plan)
    resumed = post(client, "resume")
    assert active(resumed) == open_mission and resumed["suspended"] is None
    assert resumed["dailyDone"] and resumed["history"] == [solved["quest"]]
    post(client, "resume", 409)


def test_profile_route_constraints_and_child_questions(client):
    profile = post(client, "session")["profile"]
    profile.update(name="نور", language="ar", age="child", interests=["symbols", "mythology"])
    assert post(client, "profile", **profile)["profile"] == profile
    for topic, anchor, minutes, stops in (
        ("mythology", "anubis", 15, 2), ("symbols", "ankh", 30, 3),
        ("life", "throne", 60, 5), ("archaeology", "boat", 120, 8),
    ):
        state = post(client, "quests", topic=topic, minutes=minutes, difficulty="hard")
        ids = [m["exhibitId"] for m in state["quest"]["missions"]]
        assert anchor in ids and len(set(ids)) == stops
        assert check_in(client, state)["challenge"]["level"] == "easy"
    assert state["profile"]["minutes"] == 120
    assert state["profile"]["difficulty"] == "hard"
    invalid = post(client, "quests", 422, **{**PLAN, "minutes": 5})
    assert "دقيقة" in invalid["detail"]
    post(client, "profile", 422, **{**profile, "name": "  "})
    post(client, "profile", 422, **{**profile, "xp": 999})
    post(client, "profile", 422, **{**profile, "language": "xx"})
    assert post(client, "session")["xp"] == 0


def test_double_submission_awards_once(client):
    post(client, "session")
    m = check_in(client, post(client, "quests", **PLAN))
    body = {"missionId": m["id"], "option": key(m)}
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: client.post("/api/answer", json=body), range(2)))
    assert sorted(r.status_code for r in responses) == [200, 409]
    assert post(client, "session")["xp"] == 30


def test_api_rejects_cross_site_forms_and_private_file_access(client):
    assert client.post("/api/session", data={"name": "x"}).status_code == 415
    assert client.post("/api/session", json={}, headers={"Sec-Fetch-Site": "cross-site"}).status_code == 403
    assert client.get("/server/content.json").status_code == 404
    assert client.get("/data/gem-quest.db").status_code == 404
    assert "bad" not in str(post(client, "login", 422, email=ACCOUNT["email"], password="bad"))


def test_contextual_guide_in_both_languages(client):
    profile = post(client, "session")["profile"]
    response = post(client, "guide", question="What is the mask made of?", exhibitId="mask", history=[])
    assert response["sources"] and response["mode"] == "local"
    post(client, "profile", **{**profile, "language": "ar", "age": "child"})
    arabic = post(client, "guide", question="ما هو العنخ؟", exhibitId="ankh", history=[])
    assert arabic["sources"] and any("\u0600" <= ch <= "\u06ff" for ch in arabic["text"])
    post(client, "guide", 404, question="Who?", exhibitId="missing")


def test_ai_preview_only_accepts_validated_choices(client, monkeypatch):
    profile = post(client, "session")["profile"]
    profile.update(name="Private Name", interests=["pharaohs", "mythology"])
    post(client, "profile", **profile)

    def choose(question, passages, language):
        assert "Private Name" not in question and "adult" not in question
        assert "mythology" in question and "pharaohs" in question
        assert language == "en" and len(set(passages)) == 3
        return passages[2] + " " + passages[0]

    monkeypatch.setattr("server.guide._select", choose)
    preview = post(client, "ai-plan", **PREVIEW)
    assert preview["mode"] == "llm" and preview["reason"]["ar"]
    assert post(client, "session")["quest"] is None
    route = preview["route"]
    assert len(set(route)) == 4 and "mask" in route
    game = post(client, "quests", route=route, **PLAN)
    assert [m["exhibitId"] for m in game["quest"]["missions"]] == route
    for invalid in (route[:-1], list(reversed(route)), route[:-1] + ["fake"],
                    route[:-1] + [route[0]], ["obelisk", "ramesses", "ankh", "boat"]):
        post(client, "quests", 422, route=invalid, **PLAN)
    post(client, "quests", 422, route=route, **{**PLAN, "daily": True})
    assert post(client, "session")["quest"] == game["quest"]


def test_ai_preview_fallback_and_child_privacy(client, monkeypatch):
    profile = post(client, "session")["profile"]
    monkeypatch.setattr("server.guide._select", lambda *args: "unrecognized route")
    local = post(client, "ai-plan", **PREVIEW)
    assert local["mode"] == "local"
    assert local["route"] == ["mask", "throne", "anubis", "scarab"]
    # The larger catalogue has several options even for a two-hour visit.
    long_visit = post(client, "ai-plan", **{**PREVIEW, "minutes": 120})
    assert long_visit["mode"] == "local" and len(long_visit["route"]) == 8
    monkeypatch.setattr("server.guide._select", lambda *args: pytest.fail("Unexpected selection"))
    post(client, "profile", **{**profile, "age": "child"})
    assert post(client, "ai-plan", **PREVIEW)["mode"] == "local"
    post(client, "ai-plan", 422, **PLAN)


def test_all_printed_cards_unlock_their_own_challenges(client):
    session = post(client, "session")
    cards = session["exhibits"]
    assert len(cards) == 32 and [e["marker"] for e in cards] == list(range(1, 33))
    assert len(session["markerSheets"]) == 4
    for page, group in enumerate(session["markerSheets"], 1):
        state = post(client, "quests", sheet=page, **PLAN)
        assert state["quest"]["sheet"] == page
        assert [m["exhibitId"] for m in state["quest"]["missions"]] == group["ids"]
        previous = None
        for key_id in group["ids"]:
            assert active(state)["exhibitId"] == key_id
            m = check_in(client, state)
            state = solve(client, m, previous)
            previous = key_id
        assert state["quest"]["completedAt"]
        assert len(state["visited"]) == page * 8
        assert next(b["earnedAt"] for b in state["badges"] if b["id"] == "archaeologist")
    assert next(b["earnedAt"] for b in state["badges"] if b["id"] == "collector")
    assert state["profile"]["minutes"] == session["profile"]["minutes"]
    post(client, "quests", 422, **PLAN, sheet=5)
    post(client, "quests", 422, **PLAN, sheet=1, route=["mask"])
    post(client, "quests", 422, **{**PLAN, "daily": True}, sheet=1)


def test_openrouter_key_is_scoped_to_one_request(client, monkeypatch):
    import httpx

    calls = []
    def mock_provider(url, **kwargs):
        calls.append(kwargs["headers"]["Authorization"])
        return httpx.Response(200, request=httpx.Request("POST", url),
                              json={"choices": [{"message": {"content": '{"order":[0]}'}}]})

    monkeypatch.delenv("GEM_LLM_URL", raising=False)
    monkeypatch.delenv("GEM_LLM_MODEL", raising=False)
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-v1-" + "e" * 64)
    monkeypatch.setenv("GEM_LLM_KEY", "sk-or-v1-" + "f" * 64)
    monkeypatch.setattr(httpx, "post", mock_provider)
    post(client, "session")
    for suffix in ("a", "b"):
        key = "sk-or-v1-" + suffix * 64
        response = client.post("/api/guide", headers={"X-OpenRouter-Key": key},
                               json={"question": "Who was Tutankhamun?"})
        assert response.json()["mode"] == "llm"
        assert key not in response.text
        assert post(client, "guide", question="Who was Tutankhamun?")["mode"] == "local"
    assert calls == ["Bearer sk-or-v1-" + digit * 64 for digit in ("a", "b")]
