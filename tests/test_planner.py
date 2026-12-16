"""Check route constraints against the actual bilingual museum catalogue."""

from datetime import date, timedelta

import pytest

from server import planner
from server.main import collection
from server.schemas import Challenge, Plan, Profile, TOPICS

DAY = date(2026, 1, 1)


@pytest.fixture(scope="module")
def items():
    return collection()


def test_all_visit_lengths_and_themes(items):
    for topic in TOPICS:
        for minutes in range(15, 121, 15):
            plan = Plan(topic=topic, minutes=minutes, difficulty="medium")
            for age in ("adult", "child", "teen"):
                profile = Profile(age=age).model_dump()
                route = planner.plan_route(items, DAY, plan, profile, [])
                assert len(set(route)) == len(route) == min(8, len(items), 1 + minutes // 15)
                assert planner.THEMES[topic][0] in route
                assert route == [key for key in items if key in route]


def test_personalization_and_adaptation(items):
    plan = Plan(topic="pharaohs", minutes=45, difficulty="medium")
    first = planner.plan_route(items, DAY, plan, Profile().model_dump(), [])
    assert first == ["mask", "throne", "anubis", "scarab"]
    other = Profile(interests=["archaeology"]).model_dump()
    assert planner.plan_route(items, DAY, plan, other, []) != first
    clean = {"attempts": 1, "level": "medium", "hint": False}
    solves = [dict(clean, exhibitId=key) for key in first]
    new = planner.plan_route(items, DAY, plan, Profile().model_dump(), solves)
    assert set(new) - set(first)
    assert planner.difficulty("medium", "adult", solves) == "hard"
    assert planner.difficulty("medium", "child", solves) == "medium"
    solves[-1]["attempts"] = 2
    assert planner.difficulty("medium", "adult", solves) == "easy"


def test_generated_clue_pairs_remain_correct_after_shuffle(items):
    for topic in TOPICS:
        keys = list(planner.THEMES[topic])
        prior = [items[k] for k in keys[:-1]]
        for level in ("easy", "medium", "hard"):
            question = Challenge.model_validate(planner.challenge(
                items, keys[-1], {"difficulty": level}, "adult", [], prior,
            ))
            assert question.type == "match"
            option = question.options[question.correct]
            for language in ("en", "ar"):
                answer = getattr(option, language)
                assert answer.endswith(items[keys[-1]]["clue"][language])
                if level == "hard":
                    assert answer.startswith(prior[-1]["clue"][language])


def test_daily_rotates_every_exhibit_once_per_cycle(items):
    days = [planner.daily_id(items, DAY + timedelta(days=i)) for i in range(len(items))]
    assert set(days) == set(items)
