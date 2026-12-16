"""Exercise local retrieval and the model contract without network access."""

import json
from pathlib import Path

import httpx
import pytest

from server import guide
from server.schemas import GuideReply

EXHIBITS = json.loads(Path(guide.__file__).with_name("content.json").read_text("utf-8"))
BY_ID = {item["id"]: item for item in EXHIBITS}


def ask(question, *, lang="en", age="adult", difficulty="medium", item=None, previous=()):
    history = [{"role": "user", "content": q} for q in previous]
    reply = guide.answer(question, lang, age, difficulty, item, history, EXHIBITS)
    GuideReply.model_validate(reply)
    return reply


@pytest.mark.parametrize("question, lang, term", [
    ("Who was King Tut?", "en", "nine"),
    ("Tell me about ancient Egypt", "en", "3100"),
    ("من هو توت عَنْخ آمون؟", "ar", "التاسعة"),
    ("Who was Ramesses II?", "en", "19th Dynasty"),
    ("ما هي الهيروغليفية؟", "ar", "الصور"),
    ("من هو أنوبيس؟", "ar", "ابن آوى"),
    ("What does the ankh mean?", "en", "life"),
    ("Who built the Great Pyramid?", "en", "Khufu"),
    ("ما هو الجعران؟", "ar", "خنفساء"),
    ("Which goddess protected the home?", "en", "Bastet"),
    ("What is an amulet?", "en", "protect"),
    ("Why use gold?", "en", "sun"),
    ("What does the blue on the mask mean?", "en", "lapis lazuli"),
    ("Why bury a boat?", "en", "debate"),
    ("Who was Khaemwaset?", "en", "Prince"),
    ("What is 𓋹?", "en", "life"),
    ("Who is the Egyptian sun god?", "en", "Ra"),
])
def test_direct_questions(question, lang, term):
    reply = ask(question, lang=lang)
    assert reply["mode"] == "local"
    assert term in reply["text"]
    assert all(s["url"].startswith("https://") for s in reply["sources"])
    assert reply["sources"]


def test_history_disambiguates_subject_and_language():
    assert "Valley" in ask("Where was he buried?", previous=["Who was Tutankhamun?"])["text"]
    assert "1922" in ask("Who found his tomb?", previous=["Who was Tutankhamun?"])["text"]
    assert "كارتر" in ask("من اكتشف مقبرته؟", lang="ar", previous=["من هو توت عنخ آمون؟"])["text"]
    assert "1279" in ask("When did he reign?", previous=["Who was Ramesses II?"])["text"]
    more = ask("Tell me more", previous=["Who was Tutankhamun?", "Who found his tomb?"])
    assert "5,000" in more["text"]
    assert "Egypt" in ask("Explain that more simply", previous=["Who was King Tut?"])["text"]
    assert "wood" in ask("What is it made of?", previous=["The golden throne"])["text"]
    assert "gold" in ask("What is it made of?", item="mask")["text"]
    assert ask("Who was Anubis?", item="mask")["exhibitId"] == "anubis"


@pytest.mark.parametrize("lang", ["en", "ar"])
def test_all_exhibit_prompts_and_suggestions(lang):
    prompts = {
        "en": ["What should I look for?", "What is this made of?", "Tell me more", "Where is it?", "How old is it?"],
        "ar": ["ماذا ألاحظ هنا؟", "مما صنع هذا؟", "اشرح لي أكثر", "أين هو؟", "كم عمره؟"],
    }
    for item, row in BY_ID.items():
        name = row["name"][lang]
        reply = ask(name, lang=lang)
        assert reply["exhibitId"] == item, name
        for question in prompts[lang]:
            actual = ask(question, lang=lang, item=item)
            assert actual["exhibitId"] == item, (name, question)
            assert actual["sources"]
        assert ask(prompts[lang][3], lang=lang, item=item)["text"] == row["directions"][lang]
        for follow in reply["suggestions"]:
            assert ask(follow, lang=lang, previous=[name])["sources"], follow


def test_all_topics_have_bilingual_text_and_references():
    for topic, entry in guide._TOPICS.items():
        assert entry["aliases"], topic
        assert all(len(entry[lang]) == 2 and all(entry[lang]) for lang in ("en", "ar")), topic
        assert guide._LIBRARY["sources"][entry["source"]]["url"].startswith("https://")
    for lang in ("en", "ar"):
        for key, pair in guide._SUGGESTIONS.items():
            if key != "more":
                assert ask(pair[lang == "ar"], lang=lang)["sources"], (key, lang)


def test_unrelated_or_unverifiable_question_is_not_answered_as_fact():
    for q in ("Write me a script", "What is the price of a GEM ticket?", "Where is the weather best?"):
        reply = ask(q, item="ankh")
        assert "verify" in reply["text"] and not reply["sources"]
    reply = ask("من هو شخص غير معروف؟", lang="ar", item="mask")
    assert "موثوقة" in reply["text"] and not reply["sources"]


ROUTER_HOST = "https://openrouter.ai/api"
TEST_KEY = "sk-or-v1-" + "0" * 64


def configure(monkeypatch, host=ROUTER_HOST, key=TEST_KEY):
    monkeypatch.setenv("GEM_LLM_URL", host + "/v1/chat/completions")
    monkeypatch.setenv("GEM_LLM_MODEL", "meta/muse-ember-1.1:free")
    monkeypatch.setenv("GEM_LLM_KEY", key)


def model_response(content):
    return httpx.Response(200, request=httpx.Request("POST", "https://example.invalid"),
                          json={"choices": [{"message": {"content": content}}]})


def test_remote_model_only_selects_curated_passages(monkeypatch):
    configure(monkeypatch)

    def fake(url, **kwargs):
        assert url == "https://openrouter.ai/api/v1/chat/completions"
        assert kwargs["headers"]["Authorization"] == "Bearer " + TEST_KEY
        body = kwargs["json"]
        assert body["model"] == "meta/muse-ember-1.1:free"
        assert "models" not in body
        assert body["provider"]["allow_fallbacks"] is False
        assert body["provider"]["max_price"] == {"prompt": 0, "completion": 0, "request": 0}
        assert body["response_format"] == {"type": "json_object"}
        assert "private previous question" not in str(body)
        assert "challenges" not in str(body)
        return model_response('{"order":[0,1]}')

    monkeypatch.setattr(httpx, "post", fake)
    reply = ask("Tell me about the mask", previous=["private previous question"])
    assert reply["mode"] == "llm"
    assert reply["text"] == " ".join(BY_ID["mask"][key]["en"] for key in ("story", "detail"))
    assert reply["sources"] == BY_ID["mask"]["sources"]


@pytest.mark.parametrize("content", [
    "Invented historical story", '{"order":[-1]}', '{"order":[true]}', '{"order":[0,0]}',
    '{"order":[1,2]}', '{"order":"1"}', "{}", '{"order":null}', None, "x" * 1000,
])
def test_rejects_invalid_or_untrusted_output(monkeypatch, content):
    configure(monkeypatch)
    monkeypatch.setattr(httpx, "post", lambda *a, **kw: model_response(content))
    reply = ask("Tell me about the mask")
    assert reply["mode"] == "local"
    assert reply["text"] == BY_ID["mask"]["story"]["en"]


def test_provider_timeout_keeps_local_guide_usable(monkeypatch):
    configure(monkeypatch)

    def timeout(*args, **kw):
        raise httpx.ReadTimeout("model unavailable")

    monkeypatch.setattr(httpx, "post", timeout)
    assert ask("Who was Tutankhamun?")["mode"] == "local"


def test_no_external_calls_for_blank_key_plaintext_or_simple_profiles(monkeypatch):
    for host, key in [
        (ROUTER_HOST, ""), (ROUTER_HOST, "  "), (ROUTER_HOST, "sk-proj-fake"),
        ("https://openrouter.ai.evil.example/api", TEST_KEY), ("https://evil.example", TEST_KEY),
        ("http://example.invalid", "dummy"), ("file:///local", "dummy"),
        ("http://localhost.evil.example", "dummy"),
    ]:
        configure(monkeypatch, host, key)
        assert ask("Who was Tutankhamun?")["mode"] == "local"
    configure(monkeypatch)
    kid = ask("Tell me about the mask", age="child")
    assert kid["text"] == BY_ID["mask"]["kids"]["en"]
    assert ask("Who was Anubis?", difficulty="easy")["mode"] == "local"
    assert ask("How much is a ticket?")["mode"] == "local"
    assert ask("Where is the boat?")["mode"] == "local"


def test_loopback_does_not_need_key(monkeypatch):
    configure(monkeypatch, "http://127.0.0.1:8001", "")

    def local(url, **kwargs):
        assert "Authorization" not in kwargs["headers"]
        assert not kwargs["trust_env"] and not kwargs["follow_redirects"]
        assert "provider" not in kwargs["json"]
        return model_response('{"order":[1]}')

    monkeypatch.setattr(httpx, "post", local)
    reply = ask("How do hieroglyphs work?")
    assert reply["mode"] == "llm" and "duck" in reply["text"]

@pytest.mark.parametrize("model", [
    "google/gemma-4-26b-a4b-it", "foo/bar:free:paid", "model:free", "openrouter/auto", "",
])
def test_router_refuses_paid_or_ambiguous_models(monkeypatch, model):
    configure(monkeypatch)
    monkeypatch.setenv("GEM_LLM_MODEL", model)
    assert ask("Who was Tutankhamun?")["mode"] == "local"


def test_router_environment_key_order_and_confinement(monkeypatch):
    configure(monkeypatch, key="sk-proj-fake")
    monkeypatch.setenv("OPENROUTER_API_KEY", TEST_KEY)

    def fake(url, **kwargs):
        assert url == guide._ROUTER
        assert kwargs["headers"]["Authorization"] == "Bearer " + TEST_KEY
        return model_response('{"order":[0]}')

    monkeypatch.setattr(httpx, "post", fake)
    assert ask("Who was Tutankhamun?")["mode"] == "llm"
    configure(monkeypatch, "https://other.invalid", "")
    assert ask("Who was Tutankhamun?")["mode"] == "local"
    configure(monkeypatch)
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-proj-fake")
    assert ask("Who was Tutankhamun?")["mode"] == "local"
