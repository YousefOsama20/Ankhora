"""Mission transitions and read models for the visitor dashboard."""

import secrets
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from . import planner
from .database import Quest, Visitor
from .planner import localized
from .schemas import CheckIn, Plan

CAIRO = ZoneInfo("Africa/Cairo")
LEVEL_XP = 100
BADGES = {
    "explorer": (
        localized("Museum Adventurer", "مغامر المتحف"),
        localized("Complete your first quest.", "أكمل رحلتك الأولى."),
    ),
    "pharaoh": (
        localized("Pharaoh Explorer", "مستكشف الفراعنة"),
        localized("Solve the mask and throne challenges.", "حلّ تحدّيَي القناع والعرش."),
    ),
    "glyph": (
        localized("Hieroglyphic Detective", "محقق الهيروغليفية"),
        localized("Solve the ankh and scarab challenges.", "حلّ تحدّيَي العنخ والجعران."),
    ),
    "scholar": (
        localized("Keen Observer", "دقيق الملاحظة"),
        localized("Get three answers right on your first try.", "أجب عن ثلاثة أسئلة من أول محاولة."),
    ),
    "archaeologist": (
        localized("Master Archaeologist", "عالم آثار متمرس"),
        localized("Solve all eight original stops.", "حلّ تحديات المحطات الثماني الأصلية."),
    ),
    "collector": (
        localized("Keeper of the Collection", "أمين المجموعة"),
        localized("Solve every stop on all four sheets.", "حلّ تحديات كل المحطات في الصفحات الأربع."),
    ),
    "daily": (
        localized("Daily Discoverer", "مستكشف اليوم"),
        localized("Complete a daily discovery.", "أكمل اكتشاف اليوم."),
    ),
}


def iso(when):
    return datetime.fromtimestamp(when, UTC).isoformat() if when is not None else None


def mission(key, first):
    return {
        "id": secrets.token_hex(12), "exhibitId": key,
        "status": "ready" if first else "locked",
        "checkIn": None, "attempts": 0, "hint": False, "xp": 0,
    }


def potential(q, i):
    bonus = (25 if q.settings["daily"] else 20) if i == len(q.missions) - 1 else 0
    return (25 if q.missions[i]["attempts"] else 30) + bonus


def quest_view(q: Quest | None):
    if q is None:
        return None
    missions = []
    for i, m in enumerate(q.missions):
        challenge = None
        if m["status"] == "opened":
            question = m["question"]
            challenge = {k: question[k] for k in ("type", "level", "question", "options")}
            challenge["hint"] = question["hint"] if m["hint"] else None
        missions.append({
            **{k: m[k] for k in ("id", "exhibitId", "status", "attempts", "checkIn")},
            "challenge": challenge,
            "xp": m["xp"] if m["status"] == "done" else potential(q, i),
        })
    topic = q.settings["topic"]
    daily = q.settings["daily"]
    sheet = q.settings.get("sheet")
    return {
        "id": str(q.id), "sheet": sheet,
        "title": planner.SHEETS[sheet-1]["title"] if sheet else planner.TITLES["daily" if daily else topic],
        "minutes": q.settings["minutes"], "topic": topic, "missions": missions,
        "xp": sum(m["xp"] for m in q.missions), "completedAt": iso(q.finished), "daily": daily,
    }


class Journey:
    """One database transaction, always scoped to the visitor from the session."""

    def __init__(self, db: Session, visitor: Visitor, items: dict):
        self.db = db
        self.visitor = visitor
        self.items = items
        self.now = datetime.now(CAIRO)
        self.day = self.now.date()
        self.quests = {
            q.id: q for q in db.scalars(
                select(Quest).where(Quest.visitor_id == visitor.id).order_by(Quest.id)
            )
        }

    @property
    def active(self):
        return self.quests.get(self.visitor.current)

    def solves(self):
        return sorted(
            (m for q in self.quests.values() for m in q.missions if m["status"] == "done"),
            key=lambda m: m["solved"],
        )

    def daily_done(self):
        return any(
            q.finished and q.settings.get("day") == self.day.isoformat()
            for q in self.quests.values()
        )

    def start(self, plan: Plan):
        visitor = self.visitor
        settings = plan.model_dump(exclude={"route"})
        if plan.route is not None and not planner.valid_route(self.items, plan, plan.route):
            raise HTTPException(422, "Choose a valid route for this quest.")
        if plan.sheet:
            if plan.daily or plan.route is not None or plan.sheet > len(planner.SHEETS):
                raise HTTPException(422, "Choose a valid marker sheet.")
            pack = planner.SHEETS[plan.sheet - 1]
            route = pack["ids"]
            settings.update(topic=pack["topic"], minutes=15 * (len(route) - 1))
        else:
            route = plan.route or planner.plan_route(self.items, self.day, plan, visitor.profile, self.solves())
        current = self.active
        if plan.daily:
            if self.daily_done():
                raise HTTPException(409, "Today's discovery is complete.")
            if current and not current.finished:
                if not current.settings["daily"]:
                    visitor.suspended = current.id
                elif current.settings["day"] == self.day.isoformat():
                    return
            settings.update(minutes=15, day=self.day.isoformat(), topic=self.items[route[0]]["topics"][0])
        else:
            visitor.suspended = None
            if not plan.sheet:
                visitor.profile = {**visitor.profile, "minutes": plan.minutes, "difficulty": plan.difficulty}
        q = Quest(
            visitor_id=visitor.id, settings=settings,
            missions=[mission(key, i == 0) for i, key in enumerate(route)],
        )
        self.db.add(q)
        self.db.flush()
        visitor.current = q.id
        self.quests[q.id] = q

    def resume(self):
        if self.visitor.suspended not in self.quests:
            raise HTTPException(409, "There is no paused quest.")
        self.visitor.current = self.visitor.suspended
        self.visitor.suspended = None

    def current_mission(self, mission_id: str, status="opened"):
        q = self.active
        if q and not q.finished:
            for i, m in enumerate(q.missions):
                if m["id"] == mission_id and m["status"] == status:
                    flag_modified(q, "missions")
                    return q, i, m
        raise HTTPException(409, "This mission is no longer active. Refresh your quest.")

    def check_in(self, body: CheckIn):
        q, i, m = self.current_mission(body.missionId, "ready")
        key = m["exhibitId"]
        if body.code is not None and body.code != f"GEMQUEST:1:{key}":
            raise HTTPException(400, "That marker does not match this stop.")
        prior = [self.items[p["exhibitId"]] for p in q.missions[:i]]
        question = planner.challenge(
            self.items, key, q.settings, self.visitor.profile["age"], self.solves(), prior,
        )
        m.update(
            status="opened", checkIn="scan" if body.code else "manual",
            question=question, level=question["level"],
        )

    def hint(self, mission_id):
        _, _, m = self.current_mission(mission_id)
        m["hint"] = True

    def answer(self, mission_id: str, option: int):
        q, i, m = self.current_mission(mission_id)
        question = m["question"]
        if not 0 <= option < len(question["options"]):
            raise HTTPException(422, "Select one of the choices.")
        award = potential(q, i)
        m["attempts"] += 1
        if option != question["correct"]:
            m["hint"] = True
            return {"correct": False, "xp": 0, "explanation": None}
        m.update(status="done", xp=award, solved=self.now.timestamp())
        del m["question"]
        if i + 1 < len(q.missions):
            q.missions[i + 1]["status"] = "ready"
        else:
            q.finished = int(self.now.timestamp())
        return {"correct": True, "xp": award, "explanation": question["explanation"]}

    def badges(self, solves, completed):
        earned = {}
        seen = set()
        perfect = 0
        for m in solves:
            seen.add(m["exhibitId"])
            perfect += m["attempts"] == 1
            if {"mask", "throne"} <= seen:
                earned.setdefault("pharaoh", m["solved"])
            if {"ankh", "scarab"} <= seen:
                earned.setdefault("glyph", m["solved"])
            if perfect >= 3:
                earned.setdefault("scholar", m["solved"])
            if seen.issuperset(planner.SHEETS[0]["ids"]):
                earned.setdefault("archaeologist", m["solved"])
            if seen.issuperset(self.items):
                earned.setdefault("collector", m["solved"])
        for q in reversed(completed):
            earned.setdefault("explorer", q.finished)
            if q.settings["daily"]:
                earned.setdefault("daily", q.finished)
        return [
            {"id": key, "name": name, "description": desc, "earnedAt": iso(earned.get(key))}
            for key, (name, desc) in BADGES.items()
        ]

    def state(self):
        visitor = self.visitor
        completed = sorted(
            (q for q in self.quests.values() if q.finished),
            key=lambda q: (q.finished, q.id), reverse=True,
        )
        solves = self.solves()
        attempts = sum(m["attempts"] for q in self.quests.values() for m in q.missions)
        xp = sum(m["xp"] for m in solves)
        level = xp // LEVEL_XP + 1
        visited = dict.fromkeys(
            m["exhibitId"] for q in self.quests.values() for m in q.missions if m["checkIn"]
        )
        daily = planner.daily_id(self.items, self.day)
        # A discovery opened before midnight can still be finished after midnight.
        if self.active and self.active.settings["daily"] and not self.active.finished:
            daily = self.active.missions[0]["exhibitId"]
        return {
            "guest": visitor.account is None, "email": visitor.account, "profile": visitor.profile,
            "markerSheets": planner.SHEETS,
            "exhibits": [
                {**{k: v for k, v in item.items() if k != "challenges"}, "marker": number}
                for number, item in enumerate(self.items.values(), 1)
            ],
            "quest": quest_view(self.active),
            "suspended": quest_view(self.quests.get(visitor.suspended)),
            "history": [quest_view(q) for q in completed],
            "xp": xp, "level": level, "levelStart": (level - 1) * LEVEL_XP,
            "nextLevel": level * LEVEL_XP, "visited": list(visited),
            "badges": self.badges(solves, completed),
            "stats": {"correct": len(solves), "incorrect": attempts - len(solves)},
            "recommended": planner.recommendation(self.items, visitor.profile, solves, completed),
            "dailyId": daily, "dailyDone": self.daily_done(),
        }
