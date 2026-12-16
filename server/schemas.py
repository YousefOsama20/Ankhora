"""Visitor input and museum content contracts."""

from typing import Annotated, Literal, get_args

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

Level = Literal["easy", "medium", "hard"]
Topic = Literal["pharaohs", "mythology", "symbols", "archaeology", "life"]
LEVELS = get_args(Level)
TOPICS = get_args(Topic)
Minutes = Annotated[int, Field(ge=15, le=120, multiple_of=15)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
QuestionText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=800)]


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Login(Model):
    email: str = Field(max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email", mode="before")
    @classmethod
    def normalize(cls, email):
        return email.strip().lower() if isinstance(email, str) else email


class Register(Login):
    name: Name


class Profile(Model):
    name: Name = "Explorer"
    age: Literal["child", "teen", "adult"] = "adult"
    language: Literal["en", "ar"] = "en"
    difficulty: Level = "medium"
    interests: list[Topic] = Field(default_factory=lambda: ["pharaohs"], max_length=len(TOPICS))
    minutes: Minutes = 45

    @field_validator("interests")
    @classmethod
    def deduplicate(cls, interests):
        return list(dict.fromkeys(interests))


class PlanRequest(Model):
    topic: Topic
    minutes: Minutes
    difficulty: Level


class Plan(PlanRequest):
    daily: bool = False
    route: list[str] | None = None
    sheet: int | None = Field(default=None, ge=1)


class MissionRef(Model):
    missionId: str = Field(min_length=1, max_length=64)


class CheckIn(MissionRef):
    code: str | None = Field(max_length=128)


class Answer(MissionRef):
    option: int = Field(ge=0)


class ChatTurn(Model):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class Ask(Model):
    question: QuestionText
    exhibitId: str | None = Field(default=None, max_length=50)
    history: list[ChatTurn] = Field(default_factory=list, max_length=6)


class Bilingual(Model):
    en: str = Field(min_length=1)
    ar: str = Field(min_length=1)


class PlanPreview(Model):
    route: list[str]
    reason: Bilingual
    mode: Literal["local", "llm"]


class Source(Model):
    title: str
    url: str = Field(pattern=r"^https?://")


class GuideReply(Model):
    text: str
    sources: list[Source]
    exhibitId: str | None
    mode: Literal["local", "llm"]
    suggestions: list[str]


class Challenge(Model):
    type: str
    level: Level
    question: Bilingual
    options: list[Bilingual] = Field(min_length=2)
    correct: int = Field(ge=0)
    hint: Bilingual
    explanation: Bilingual

    @model_validator(mode="after")
    def validate_choices(self):
        if self.correct >= len(self.options):
            raise ValueError("Correct option out of range")
        for lang in ("en", "ar"):
            if len({getattr(o, lang) for o in self.options}) != len(self.options):
                raise ValueError(f"Duplicate {lang} choices")
        return self


class Exhibit(Model):
    id: str
    topics: list[Topic] = Field(min_length=1)
    name: Bilingual
    period: Bilingual
    location: Bilingual
    directions: Bilingual
    story: Bilingual
    detail: Bilingual
    kids: Bilingual
    clue: Bilingual
    symbol: str | None
    sources: list[Source] = Field(min_length=1)
    challenges: list[Challenge]

    @model_validator(mode="after")
    def validate_levels(self):
        if set(LEVELS) != {q.level for q in self.challenges}:
            raise ValueError(f"Missing challenge level for {self.id}")
        return self
