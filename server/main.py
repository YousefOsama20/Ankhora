"""Ankhora API and the production web build. Run with uvicorn server.main:app."""

import json
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

import os
from dotenv import dotenv_values
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.staticfiles import StaticFiles

from . import planner, schemas, security
from .database import ROOT, BrowserSession, Visitor, database
from .journey import Journey

if not os.getenv("PYTHON_DOTENV_DISABLED"):
    settings = dotenv_values(ROOT / ".env", interpolate=False)
    for name in ("GEM_DATABASE_URL", "GEM_LLM_MODEL", "GEM_LLM_URL"):
        if settings.get(name) is not None:
            os.environ.setdefault(name, settings[name])
    del settings


def collection():
    records = json.loads(Path(__file__).with_name("content.json").read_text(encoding="utf-8"))
    items = {row["id"]: schemas.Exhibit.model_validate(row).model_dump() for row in records}
    if len(items) != len(records) or not items:
        raise ValueError("The exhibit catalog must have unique IDs and at least one entry.")
    if [key for sheet in planner.SHEETS for key in sheet["ids"]] != list(items):
        raise ValueError("The marker sheets and catalogue must list the same exhibits in print order.")
    return items


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.items = collection()
    app.state.engine = database()
    try:
        yield
    finally:
        app.state.engine.dispose()


app = FastAPI(title="Ankhora", lifespan=lifespan)

ARABIC_ERRORS = {
    "Choose a valid route for this quest.": "اختر مسارًا صالحًا لهذه المغامرة.",
    "Use a password of 8 to 128 characters.": "استخدم كلمة مرور من ٨ إلى ١٢٨ حرفًا.",
    "Enter a valid email address.": "أدخل بريدًا إلكترونيًا صحيحًا.",
    "Enter a name of 1 to 40 characters.": "أدخل اسمًا من حرف واحد إلى ٤٠ حرفًا.",
    "Choose 15 to 120 minutes in steps of 15.": "اختر مدة من ١٥ إلى ١٢٠ دقيقة بمضاعفات ١٥.",
    "Ask a question of up to 800 characters.": "اطرح سؤالًا لا يتجاوز ٨٠٠ حرف.",
    "Please check the information and try again.": "راجع المعلومات ثم حاول مرة أخرى.",
    "Sign out before registering another account.": "سجّل الخروج قبل إنشاء حساب آخر.",
    "The email address or password is incorrect.": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    "That account is unavailable.": "هذا الحساب غير متاح.",
    "Your session has expired. Reopen the app to continue.": "انتهت جلستك. أعد فتح التطبيق للمتابعة.",
    "Your progress changed. Refresh your quest.": "تغيّر تقدّمك. أعد تحميل المغامرة.",
    "That marker does not match this stop.": "هذا الرمز لا يطابق المحطة الحالية.",
    "Select one of the choices.": "حدّد إجابة من الخيارات.",
    "Today's discovery is complete.": "أكملت اكتشاف اليوم.",
    "There is no paused quest.": "لا توجد مغامرة متوقفة مؤقتًا.",
    "This mission is no longer active. Refresh your quest.": "هذه المهمة لم تعد نشطة. أعد تحميل المغامرة.",
    "Unknown exhibit.": "المعروض غير معروف.",
    "Please wait a minute before trying again.": "انتظر دقيقة ثم حاول مرة أخرى.",
}


@app.exception_handler(HTTPException)
async def problem(request: Request, exc: HTTPException):
    text = exc.detail
    if request.state.language == "ar":
        text = ARABIC_ERRORS.get(text, text)
    return JSONResponse({"detail": text}, exc.status_code, headers=exc.headers)


@app.middleware("http")
async def headers(request: Request, call_next):
    request.state.language = request.headers.get("accept-language", "")[:2].lower()
    is_api = request.url.path.startswith("/api/")
    if is_api and request.method == "POST":
        # Require same-origin JSON. No CORS or cross-site form submissions.
        if request.headers.get("sec-fetch-site", "same-origin") not in ("same-origin", "none"):
            return JSONResponse({"detail": "Please use the app on this host."}, 403)
        if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
            return JSONResponse({"detail": "Use a JSON request."}, 415)
        size = request.headers.get("content-length", "")
        if size.isdecimal() and int(size) > 128_000:
            return JSONResponse({"detail": "Request too large."}, 413)
    from .guide import visitor_key

    # Context follows this request into FastAPI's worker thread only.
    key = ""
    if request.url.path in ("/api/guide", "/api/ai-plan") and (
        request.url.scheme == "https" or request.url.hostname in {"localhost", "127.0.0.1", "::1"}
    ):
        key = request.headers.get("x-openrouter-key", "")
        if not key.startswith("sk-or-v1-") or len(key) != 73:
            key = ""
    token = visitor_key.set(key)
    try:
        response = await call_next(request)
    finally:
        visitor_key.reset(token)
    if is_api:
        response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=(), geolocation=()"
    response.headers["Content-Security-Policy"] = "frame-ancestors 'self'; base-uri 'self'; object-src 'none'"
    return response


@app.exception_handler(RequestValidationError)
async def invalid(request: Request, exc: RequestValidationError):
    # Keep credentials and other invalid input out of error responses.
    field = exc.errors()[0]["loc"][-1]
    message = {
        "password": "Use a password of 8 to 128 characters.",
        "email": "Enter a valid email address.",
        "name": "Enter a name of 1 to 40 characters.",
        "minutes": "Choose 15 to 120 minutes in steps of 15.",
        "question": "Ask a question of up to 800 characters.",
    }.get(field, "Please check the information and try again.")
    return await problem(request, HTTPException(422, message))


def transaction(request: Request):
    try:
        with Session(request.app.state.engine) as db, db.begin():
            yield db
    except StaleDataError as exc:
        raise HTTPException(409, "Your progress changed. Refresh your quest.") from exc
    except IntegrityError as exc:
        raise HTTPException(409, "That account is unavailable.") from exc


DB = Annotated[Session, Depends(transaction, scope="function")]


def cookie_id(request):
    return security.digest(request.cookies.get(security.COOKIE, ""))


def current(request, db):
    visitor = db.scalar(
        select(Visitor).join(BrowserSession)
        .where(BrowserSession.digest == cookie_id(request), BrowserSession.expires > int(time.time()))
    )
    if visitor:
        request.state.language = visitor.profile["language"]
    return visitor


def authorized(request: Request, db: DB) -> Visitor:
    visitor = current(request, db)
    if visitor is None:
        raise HTTPException(401, "Your session has expired. Reopen the app to continue.")
    return visitor


Member = Annotated[Visitor, Depends(authorized)]


def for_update(request: Request, db: DB, visitor: Member):
    # An optimistic SQL UPDATE on the visitor guards all mission changes in
    # this transaction, including simultaneous answers from two browser tabs.
    journey = Journey(db, visitor, request.app.state.items)
    visitor.revision += 1
    return journey


Game = Annotated[Journey, Depends(for_update)]


def guest(db):
    visitor = Visitor(profile=schemas.Profile().model_dump())
    db.add(visitor)
    db.flush()
    return visitor


def issue(request, response, db, visitor):
    now = int(time.time())
    db.execute(delete(BrowserSession).where(
        (BrowserSession.digest == cookie_id(request)) | (BrowserSession.expires <= now)
    ))
    db.add(BrowserSession(
        digest=security.new_cookie(request, response), visitor_id=visitor.id,
        expires=now + security.SESSION_SECONDS,
    ))
    return Journey(db, visitor, request.app.state.items).state()


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/session")
def session(request: Request, response: Response, db: DB):
    visitor = current(request, db)
    if visitor is None:
        security.limit(request, "new", 90)
        return issue(request, response, db, guest(db))
    return Journey(db, visitor, request.app.state.items).state()


@app.post("/api/register")
def register(body: schemas.Register, request: Request, response: Response, db: DB):
    security.limit(request, "auth", 20)
    visitor = current(request, db) or guest(db)
    if visitor.account is not None:
        raise HTTPException(409, "Sign out before registering another account.")
    visitor.revision += 1
    visitor.account = body.email
    visitor.password = security.hash_password(body.password)
    visitor.profile = {**visitor.profile, "name": body.name}
    return issue(request, response, db, visitor)


@app.post("/api/login")
def login(body: schemas.Login, request: Request, response: Response, db: DB):
    security.limit(request, "auth", 20)
    current(request, db)  # Render any credential error in the guest's chosen language.
    visitor = db.scalar(select(Visitor).where(Visitor.account == body.email))
    if not security.password_ok(body.password, visitor.password if visitor else None):
        raise HTTPException(401, "The email address or password is incorrect.")
    return issue(request, response, db, visitor)


@app.post("/api/logout")
def logout(request: Request, response: Response, db: DB):
    security.limit(request, "new", 90)
    return issue(request, response, db, guest(db))


@app.post("/api/profile")
def profile(body: schemas.Profile, game: Game):
    game.visitor.profile = body.model_dump()
    return game.state()


@app.post("/api/ai-plan", response_model=schemas.PlanPreview)
def preview(body: schemas.PlanRequest, request: Request, visitor: Member, db: DB):
    security.limit(request, "ai-plan", 30)
    items = request.app.state.items
    journey = Journey(db, visitor, items)
    history = journey.solves()
    preferences = visitor.profile
    db.commit()  # Never hold a database connection while waiting for a provider.
    return planner.preview(items, journey.day, schemas.Plan(**body.model_dump()), preferences, history)


@app.post("/api/quests")
def start(body: schemas.Plan, game: Game):
    game.start(body)
    return game.state()


@app.post("/api/resume")
def resume(game: Game):
    game.resume()
    return game.state()


@app.post("/api/check-in")
def check_in(body: schemas.CheckIn, game: Game):
    game.check_in(body)
    return game.state()


@app.post("/api/hint")
def hint(body: schemas.MissionRef, game: Game):
    game.hint(body.missionId)
    return game.state()


@app.post("/api/answer")
def answer(body: schemas.Answer, game: Game):
    result = game.answer(body.missionId, body.option)
    return {"state": game.state(), "result": result}


@app.post("/api/guide", response_model=schemas.GuideReply)
def guide(body: schemas.Ask, request: Request, visitor: Member, db: DB):
    from .guide import answer as explain

    security.limit(request, "guide", 45)
    items = request.app.state.items
    if body.exhibitId is not None and body.exhibitId not in items:
        raise HTTPException(404, "Unknown exhibit.")
    preferences = visitor.profile
    db.commit()  # Release the database connection before any external model request.
    return explain(
        body.question, preferences["language"], preferences["age"], preferences["difficulty"],
        body.exhibitId, [turn.model_dump() for turn in body.history], list(items.values()),
    )


class WebApp(StaticFiles):
    async def get_response(self, path, scope):
        try:
            return await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            if exc.status_code != 404 or Path(path).suffix or scope["path"].startswith("/api/"):
                raise
            return await super().get_response("index.html", scope)


dist = ROOT / "web" / "dist"
if dist.is_dir():
    app.mount("/", WebApp(directory=dist, html=True), name="web")
