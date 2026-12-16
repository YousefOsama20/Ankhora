"""Deterministic route ranking and adaptive challenges over vetted exhibits."""

import json
import secrets
from collections import Counter
from datetime import date
from pathlib import Path

from .schemas import LEVELS, TOPICS

SHEETS = json.loads(Path(__file__).with_name("marker_sheets.json").read_text("utf-8"))
MAX_STOPS = 8


def localized(en: str, ar: str):
    return {"en": en, "ar": ar}


TITLES = {
    "pharaohs": localized("Treasures of Tutankhamun", "كنوز توت عنخ آمون"),
    "mythology": localized("Gods of the Afterlife", "آلهة العالم الآخر"),
    "archaeology": localized("Voyage of Khufu", "رحلة خوفو"),
    "symbols": localized("Sacred Symbols", "الرموز المقدسة"),
    "life": localized("Life Along the Nile", "الحياة على ضفاف النيل"),
    "daily": localized("Daily discovery", "اكتشاف اليوم"),
}

# The first exhibit anchors the theme. The others are strong candidates,
# leaving room for age, interests and the visitor's previous performance.
THEMES = {
    "pharaohs": ("mask", "throne", "anubis", "scarab"),
    "mythology": ("anubis", "scarab", "ankh", "mask"),
    "archaeology": ("boat", "obelisk", "ramesses", "throne"),
    "symbols": ("ankh", "scarab", "obelisk", "anubis"),
    "life": ("throne", "boat", "ankh", "ramesses"),
}


def daily_id(items: dict, day: date) -> str:
    return list(items)[day.toordinal() % len(items)]


def plan_route(items, day, plan, profile, history):
    if plan.daily:
        return [daily_id(items, day)]
    theme = THEMES[plan.topic]
    visited = Counter(m["exhibitId"] for m in history)
    review = {m["exhibitId"]: m["attempts"] > 1 for m in history}
    interests = set(profile["interests"]) - {plan.topic}

    def relevance(key):
        item = items[key]
        score = 100 if key == theme[0] else 0
        if key in theme:
            score += 13 - 3 * theme.index(key)
        score += 3 * (plan.topic in item["topics"])
        score += 5 * len(interests.intersection(item["topics"]))
        score += 3 * (profile["age"] == "child" and bool(item["symbol"]))
        # Favor new material, except when an earlier miss deserves practice.
        score += 7 * review.get(key, False) - 6 * min(visited[key], 2)
        return score

    n = min(MAX_STOPS, len(items), 1 + plan.minutes // 15)
    selected = set(sorted(items, key=relevance, reverse=True)[:n])
    # The curator's entrance-to-exit sequence avoids backtracking.
    return [key for key in items if key in selected]


def valid_route(items, plan, route):
    """The ordered subset check also rejects duplicate IDs and unknown stops."""
    selected = set(route)
    return (
        not plan.daily
        and len(route) == min(MAX_STOPS, len(items), 1 + plan.minutes // 15)
        and THEMES[plan.topic][0] in selected
        and route == [key for key in items if key in selected]
    )


def preview(items, day, plan, profile, history):
    """Offer a ranked route, a compact alternative and a broader survey."""
    from . import guide

    base = plan_route(items, day, plan, profile, history)
    anchor = THEMES[plan.topic][0]
    name = items[anchor]["name"]
    choices = [(base, localized(
        f"Explore {name['en']} and related objects within your time budget.",
        f"استكشف {name['ar']} وقطعًا مرتبطة بها في الوقت المتاح لك.",
    ))]
    # Swapping one stop keeps the strongest links from the ranked route.
    # The choices are always in catalogue order, even if the model is unavailable.
    alternatives = []
    for remove in base:
        if remove == anchor:
            continue
        for add in items:
            if add in base:
                continue
            candidate = [k for k in items if k == add or (k in base and k != remove)]
            if valid_route(items, plan, candidate):
                alternatives.append(candidate)
    order = list(items)

    def compact(route):
        return (len({items[k]["location"]["en"] for k in route}),
                order.index(route[-1]) - order.index(route[0]))

    def variety(route):
        return (len({items[k]["period"]["en"] for k in route}),
                len({t for k in route for t in items[k]["topics"]}),
                len(set(route) - set(choices[1][0])))

    if alternatives:
        short = min(alternatives, key=compact)
        alternatives.remove(short)
        choices.append((short, localized(
            f"This route favors fewer changes of gallery around {name['en']}.",
            f"يركّز هذا المسار على {name['ar']} مع تقليل التنقّل بين القاعات.",
        )))
    if alternatives:
        broad = max(alternatives, key=variety)
        extra = items[next(k for k in broad if k not in base)]["name"]
        choices.append((broad, localized(
            f"Compare {name['en']} with {extra['en']} for a different perspective.",
            f"قارن بين {name['ar']} و{extra['ar']} لتكتشف زاوية جديدة.",
        )))

    index, mode = 0, "local"
    if profile["age"] != "child" and len(choices) > 1:
        # Only controlled categories and public exhibit information may leave
        # the server. No account, age, free text or learning records are sent.
        question = json.dumps({
            "question": "Which museum route best matches the theme and interests?",
            "theme": plan.topic, "interests": profile["interests"],
            "minutes": plan.minutes, "difficulty": plan.difficulty,
        })
        passages = [
            f"Route {i + 1}. {reason['en']} " +
            " / ".join(items[key]["name"]["en"] for key in route)
            for i, (route, reason) in enumerate(choices)
        ]
        selected = guide._select(question, passages, "en")
        for i, passage in enumerate(passages):
            if selected == passage or any(selected == passage + " " + other for other in passages):
                index, mode = i, "llm"
                break
    route, reason = choices[index]
    return {"route": route, "reason": reason, "mode": mode}


def recommendation(items, profile, history, completed):
    """Balance review of difficult subjects with fresh topics."""
    wins, misses = Counter(), Counter()
    for m in history[-16:]:
        topics = items[m["exhibitId"]]["topics"]
        (misses if m["attempts"] > 1 else wins).update(topics)
    recent = Counter(q.settings["topic"] for q in completed[:5] if not q.settings["daily"])

    def priority(topic):
        # Beta(1,1) prior keeps a single answer from swamping other evidence.
        review = (1 + misses[topic]) / (2 + misses[topic] + wins[topic])
        return 4 * review + (topic in profile["interests"]) - 1.5 * recent[topic]

    return max(TOPICS, key=priority)


def difficulty(base, age, history):
    index = LEVELS.index(base)
    recent = history[-2:]
    if recent and recent[-1]["attempts"] > 1:
        index = min(index, LEVELS.index(recent[-1]["level"])) - 1
    elif len(recent) == 2 and all(m["attempts"] == 1 and not m["hint"] for m in recent):
        index += 1
    if age == "child":
        index = min(index, 1 if len(recent) == 2 else 0)
    return LEVELS[max(0, min(index, len(LEVELS) - 1))]


def _matching(item, prior, level):
    """Create a clue puzzle from objects encountered along this exact route."""
    earlier, previous = prior[-2:]
    prompt = localized(
        f"Which clue belongs to {item['name']['en']}?",
        f"أيّ الأدلة يخص {item['name']['ar']}؟",
    )
    options = [item["clue"], previous["clue"], earlier["clue"]]
    if level == "easy":
        options.pop()
    if level == "hard":
        prompt = localized(
            "Which pair of clues matches your last two stops, in order?",
            "أي زوج من الأدلة يطابق محطتيك الأخيرتين بالترتيب؟",
        )

        def pair(first, second):
            return {
                lang: f"{first['clue'][lang]} · {second['clue'][lang]}"
                for lang in ("en", "ar")
            }

        options = [pair(previous, item), pair(item, previous), pair(earlier, item)]
    return {
        "level": level,
        "type": "match",
        "question": prompt,
        "options": options,
        "correct": 0,
        "hint": {
            lang: f"{previous['name'][lang]} · {item['name'][lang]}" for lang in ("en", "ar")
        } if level == "hard" else item["kids"],
        "explanation": {
            lang: f"{options[0][lang]}. {item['story'][lang]}" for lang in ("en", "ar")
        },
    }


def challenge(items, key, settings, age, history, prior):
    item = items[key]
    level = difficulty(settings["difficulty"], age, history)
    views = sum(m["exhibitId"] == key and m.get("level") == level for m in history)
    bank = [q for q in item["challenges"] if q["level"] == level]
    # The fourth stop weaves previous finds into a new puzzle. On return
    # visits rotate through the curated questions for the same difficulty.
    if len(prior) == 3:
        bank.insert(0, _matching(item, prior, level))
    question = bank[views % len(bank)]
    order = list(range(len(question["options"])))
    if question["type"] != "boolean":
        secrets.SystemRandom().shuffle(order)
    return {
        **question,
        "options": [question["options"][i] for i in order],
        "correct": order.index(question["correct"]),
    }
