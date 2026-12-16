"""Never connect to an actual model service in the test suite."""

import httpx
import pytest


@pytest.fixture(autouse=True)
def isolate_model(monkeypatch):
    for name in ("GEM_LLM_URL", "GEM_LLM_MODEL", "GEM_LLM_KEY", "OPENROUTER_API_KEY"):
        monkeypatch.setenv(name, "")

    def deny_model(*args, **kwargs):
        pytest.fail("Unexpected external model request")

    monkeypatch.setattr(httpx, "post", deny_model)
