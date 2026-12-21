"""REST API, authentication, ownership, model lifecycle and MongoDB persistence."""

from contextlib import asynccontextmanager
from datetime import datetime, timezone, timedelta
import base64, io, logging, threading, hashlib, re
import jwt
import numpy as np
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import (
    FastAPI,
    Depends,
    HTTPException,
    UploadFile,
    File,
    Form,
    Query,
    Request,
)
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, EmailStr, Field, field_validator
from pymongo import MongoClient, DESCENDING
from pymongo.errors import DuplicateKeyError
from bson import ObjectId
from bson.errors import InvalidId
from PIL import Image
from backend.config import setting, ART, COLORS, CLASSES
from backend.pipeline.model import (
    DEFAULT_MODEL,
    load_model,
    model_name,
    model_profiles,
    probabilities,
)
from backend.pipeline.evaluate import evaluate
from backend.pipeline.gather import gather
from backend.pipeline.clean import clean
from backend.pipeline.features import fit
from backend import satellite, alignment
import requests
from rasterio.errors import RasterioError

logging.basicConfig(level=logging.INFO)
ph = PasswordHasher()
dummy = ph.hash("not-a-real-user-password")
oauth = OAuth2PasswordBearer(tokenUrl="token")
lock = threading.RLock()
pipeline_lock = threading.Lock()


def now():
    return datetime.now(timezone.utc)


def secret():
    s = setting("JWT_SECRET")
    if len(s) < 32:
        raise RuntimeError("JWT_SECRET must have at least 32 characters")
    return s


@asynccontextmanager
async def lifespan(app):
    secret()
    client = MongoClient(
        setting("MONGODB_URI", "mongodb://localhost:27017"),
        serverSelectionTimeoutMS=5000,
    )
    client.admin.command("ping")
    app.state.db = client.deepglobe_ai
    app.state.db.users.create_index("email", unique=True)
    app.state.db.predictions.create_index([("user_id", 1), ("timestamp", -1)])
    app.state.db.model_metrics.create_index([("model_version", 1), ("timestamp", -1)])
    app.state.model_profiles = model_profiles()
    app.state.models = {}
    for model_id, profile in app.state.model_profiles.items():
        try:
            app.state.models[model_id] = load_model(profile)
        except Exception:
            logging.exception(
                "Model %s unavailable; check its configuration and checkpoint", model_id
            )
    yield
    client.close()


app = FastAPI(title="DeepGlobe AI", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[setting("FRONTEND_ORIGIN", "http://localhost:3000")],
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(RequestValidationError)
async def validation_error(request, exc):
    return JSONResponse(
        status_code=422,
        content={
            "detail": "Invalid request fields",
            "fields": [
                {"field": ".".join(map(str, e["loc"])), "message": e["msg"]}
                for e in exc.errors()
            ],
        },
    )


def db(request: Request):
    return request.app.state.db


def configured_profile(request, model_id):
    if model_id not in request.app.state.model_profiles:
        raise HTTPException(404, "Unknown model")
    return request.app.state.model_profiles[model_id]


def ready_model(request, model_id):
    configured_profile(request, model_id)
    bundle = request.app.state.models.get(model_id)
    if bundle is None:
        raise HTTPException(
            503, "Model unavailable; administrator must configure and reload it"
        )
    return bundle


def oid(value):
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise HTTPException(400, "Invalid record ID")


def public(doc):
    if not doc:
        return None
    return {
        ("id" if k == "_id" else k): (str(v) if isinstance(v, ObjectId) else v)
        for k, v in doc.items()
        if k != "password_hash"
    }


def unauthorized():
    return HTTPException(
        401, "Invalid or expired credentials", headers={"WWW-Authenticate": "Bearer"}
    )


def get_current_user(token: str = Depends(oauth), d=Depends(db)):
    try:
        claims = jwt.decode(
            token,
            secret(),
            algorithms=["HS256"],
            options={"require": ["exp", "sub", "role"]},
        )
        user = d.users.find_one({"_id": ObjectId(claims["sub"]), "is_active": True})
    except (jwt.PyJWTError, InvalidId, TypeError):
        raise unauthorized()
    if not user:
        raise unauthorized()
    return user


def admin(u=Depends(get_current_user)):
    if u["role"] != "admin":
        raise HTTPException(403, "Administrator required")
    return u


class Register(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)

    @field_validator("password")
    @classmethod
    def strong(cls, v):
        if not any(c.isalpha() for c in v) or not any(c.isdigit() for c in v):
            raise ValueError("Use letters and numbers")
        return v


class Project(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)


class UserUpdate(BaseModel):
    is_active: bool


class PredictionInput(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    content_type: str
    size: int = Field(gt=0, le=20 * 1024 * 1024)


class PredictionOutput(BaseModel):
    id: str
    model_id: str
    model_name: str
    model_version: str
    distribution: list[float]
    confidence: float
    inference_ms: float
    mask_base64: str
    overlay_base64: str


@app.post("/register", status_code=201)
def register(body: Register, d=Depends(db)):
    row = {
        "name": body.name.strip(),
        "email": str(body.email).lower(),
        "password_hash": ph.hash(body.password),
        "role": "user",
        "is_active": True,
        "created_at": now(),
    }
    try:
        d.users.insert_one(row)
    except DuplicateKeyError:
        raise HTTPException(409, "Account already exists")
    return public(row)


@app.post("/token")
def token(form: OAuth2PasswordRequestForm = Depends(), d=Depends(db)):
    u = d.users.find_one({"email": form.username.lower()})
    try:
        ok = ph.verify(u["password_hash"] if u else dummy, form.password)
    except VerificationError:
        ok = False
    if not u or not ok or not u["is_active"]:
        raise unauthorized()
    return {
        "access_token": jwt.encode(
            {
                "sub": str(u["_id"]),
                "role": u["role"],
                "exp": now() + timedelta(minutes=20),
            },
            secret(),
            algorithm="HS256",
        ),
        "token_type": "bearer",
    }


@app.get("/me")
def me(u=Depends(get_current_user)):
    return public(u)


@app.get("/health")
def health(request: Request):
    return {"status": "ok", "model_ready": bool(request.app.state.models)}


satellite_slots = threading.BoundedSemaphore(2)


@app.post("/compare/satellite")
def satellite_change(body: satellite.SatelliteRequest, u=Depends(get_current_user)):
    if not satellite_slots.acquire(blocking=False):
        raise HTTPException(429, "Satellite processing is busy. Try again shortly.")
    try:
        return satellite.compare(body)
    except (requests.RequestException, RasterioError, OSError, KeyError) as exc:
        logging.warning("Satellite retrieval failed (%s)", type(exc).__name__)
        raise HTTPException(
            503,
            "Satellite service unavailable. Check connectivity or try another date.",
        ) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    finally:
        satellite_slots.release()


@app.post("/compare/align")
def align_previews(
    before: UploadFile = File(...),
    after: UploadFile = File(...),
    u=Depends(get_current_user),
):
    try:
        return alignment.estimate(
            *(
                alignment.decode(f.file.read(6 * 1024 * 1024 + 1))
                for f in (before, after)
            )
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.get("/public/model-versions")
def versions(request: Request):
    return [
        {
            "id": model_id,
            "name": model_name(request.app.state.model_profiles[model_id]),
            "version": bundle[3],
            "classes": len(CLASSES),
        }
        for model_id, bundle in request.app.state.models.items()
    ]


def png(image):
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    return buf.getvalue()


@app.post("/predict", response_model=PredictionOutput)
def predict(
    request: Request,
    file: UploadFile = File(...),
    model_id: str = Form(DEFAULT_MODEL),
    project_id: str | None = Form(None),
    u=Depends(get_current_user),
    d=Depends(db),
):
    import time

    if project_id is not None:
        project_id = str(owned(d, "projects", project_id, u)["_id"])
    data = file.file.read(20 * 1024 * 1024 + 1)
    try:
        meta = PredictionInput(
            filename=file.filename or "image",
            content_type=file.content_type or "",
            size=len(data),
        )
    except ValueError:
        raise HTTPException(422, "Invalid upload or file exceeds 20 MB")
    try:
        with Image.open(io.BytesIO(data)) as im:
            if im.format not in ("JPEG", "PNG") or im.width * im.height > 25_000_000:
                raise ValueError()
            image = im.convert("RGB")
            source_type = Image.MIME[im.format]
    except Exception:
        raise HTTPException(422, "Upload a valid JPEG or PNG under 25 megapixels")
    with lock:
        b = ready_model(request, model_id)
        t = time.perf_counter()
        p = probabilities(b, image)
        elapsed = (time.perf_counter() - t) * 1000
    ids = p.argmax(0)
    mask = Image.fromarray(np.array(COLORS, dtype=np.uint8)[ids])
    overlay = Image.blend(image.resize(mask.size), mask, 0.45)
    maskbytes = png(mask)
    overlaybytes = png(overlay)
    ident = ObjectId()
    folder = ART / "predictions" / str(ident)
    folder.mkdir(parents=True)
    (folder / "input").write_bytes(data)
    (folder / "mask.png").write_bytes(maskbytes)
    (folder / "overlay.png").write_bytes(overlaybytes)
    result = {
        "model_id": model_id,
        "model_name": model_name(request.app.state.model_profiles[model_id]),
        "model_version": b[3],
        "distribution": (np.bincount(ids.ravel(), minlength=7) / ids.size).tolist(),
        "confidence": float(p.max(0).mean()),
        "inference_ms": elapsed,
    }
    d.predictions.insert_one(
        {
            "_id": ident,
            "user_id": str(u["_id"]),
            "project_id": project_id,
            "input": {
                "filename": meta.filename,
                "sha256": hashlib.sha256(data).hexdigest(),
                "size": len(data),
                "content_type": source_type,
                "width": image.width,
                "height": image.height,
            },
            "output": result,
            "timestamp": now(),
        }
    )
    return dict(
        id=str(ident),
        **result,
        mask_base64=base64.b64encode(maskbytes).decode(),
        overlay_base64=base64.b64encode(overlaybytes).decode(),
    )


@app.get("/metrics")
def metrics(
    request: Request,
    model_id: str = DEFAULT_MODEL,
    u=Depends(get_current_user),
    d=Depends(db),
):
    configured_profile(request, model_id)
    b = request.app.state.models.get(model_id)
    model_ids = [DEFAULT_MODEL, None] if model_id == DEFAULT_MODEL else [model_id]
    return (
        public(
            d.model_metrics.find_one(
                {"model_version": b[3], "model_id": {"$in": model_ids}},
                sort=[("timestamp", DESCENDING)],
            )
        )
        if b
        else None
    )


@app.get("/history")
def history(
    limit: int = Query(30, ge=1, le=100),
    page: int = Query(1, ge=1, le=10000),
    q: str = Query("", max_length=255),
    model_id: str | None = Query(None, max_length=64),
    project_id: str | None = Query(None, max_length=24),
    u=Depends(get_current_user),
    d=Depends(db),
):
    filters = {"user_id": str(u["_id"])}
    if q.strip():
        filters["input.filename"] = {"$regex": re.escape(q.strip()), "$options": "i"}
    if model_id:
        filters["output.model_id"] = (
            {"$in": [DEFAULT_MODEL, None]} if model_id == DEFAULT_MODEL else model_id
        )
    if project_id:
        project = owned(d, "projects", project_id, u)
        filters["project_id"] = str(project["_id"])
    runs = d.predictions.find(filters).sort(
        [("timestamp", DESCENDING), ("_id", DESCENDING)]
    )
    return [public(run) for run in runs.skip((page - 1) * limit).limit(limit)]


def owned(d, collection, id, u):
    row = d[collection].find_one({"_id": oid(id), "user_id": str(u["_id"])})
    if not row:
        raise HTTPException(404, "Record not found")
    return row


@app.get("/history/{id}/mask")
def mask(id: str, u=Depends(get_current_user), d=Depends(db)):
    return prediction_asset(id, "mask", u, d)


@app.get("/history/{id}/assets/{kind}")
def prediction_asset(id: str, kind: str, u=Depends(get_current_user), d=Depends(db)):
    run = owned(d, "predictions", id, u)
    assets = {"original": "input", "mask": "mask.png", "overlay": "overlay.png"}
    if kind not in assets:
        raise HTTPException(404, "Image asset not found")
    path = ART / "predictions" / str(run["_id"]) / assets[kind]
    if not path.is_file():
        raise HTTPException(404, "Image asset not found")
    media_type = "image/png"
    if kind == "original":
        media_type = run["input"].get("content_type")
        if media_type not in ("image/jpeg", "image/png"):
            with Image.open(path) as image:
                media_type = Image.MIME[image.format]
    return FileResponse(
        path, media_type=media_type, headers={"Cache-Control": "private, no-store"}
    )


@app.post("/projects", status_code=201)
def create_project(body: Project, u=Depends(get_current_user), d=Depends(db)):
    row = {
        **body.model_dump(),
        "user_id": str(u["_id"]),
        "created_at": now(),
        "updated_at": now(),
    }
    d.projects.insert_one(row)
    return public(row)


@app.get("/projects")
def projects(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    u=Depends(get_current_user),
    d=Depends(db),
):
    return [
        public(x)
        for x in d.projects.find({"user_id": str(u["_id"])})
        .sort("created_at", -1)
        .skip((page - 1) * limit)
        .limit(limit)
    ]


@app.get("/projects/{id}")
def project(id: str, u=Depends(get_current_user), d=Depends(db)):
    return public(owned(d, "projects", id, u))


@app.put("/projects/{id}")
def update_project(id: str, body: Project, u=Depends(get_current_user), d=Depends(db)):
    row = owned(d, "projects", id, u)
    d.projects.update_one(
        {"_id": row["_id"]}, {"$set": {**body.model_dump(), "updated_at": now()}}
    )
    return public(owned(d, "projects", id, u))


@app.delete("/projects/{id}", status_code=204)
def delete_project(id: str, u=Depends(get_current_user), d=Depends(db)):
    row = owned(d, "projects", id, u)
    d.projects.delete_one({"_id": row["_id"]})
    return Response(status_code=204)


@app.get("/admin/users")
def users(u=Depends(admin), d=Depends(db)):
    return [public(x) for x in d.users.find().limit(100)]


@app.put("/admin/users/{id}")
def update_user(id: str, body: UserUpdate, u=Depends(admin), d=Depends(db)):
    if str(u["_id"]) == id:
        raise HTTPException(400, "Cannot deactivate your own account")
    result = d.users.update_one({"_id": oid(id)}, {"$set": body.model_dump()})
    if not result.matched_count:
        raise HTTPException(404, "User not found")
    return public(d.users.find_one({"_id": oid(id)}))


@app.get("/admin/logs")
def logs(u=Depends(admin), d=Depends(db)):
    return [public(x) for x in d.predictions.find().sort("timestamp", -1).limit(100)]


@app.get("/admin/models")
def admin_models(request: Request, u=Depends(admin)):
    models = request.app.state.models
    return [
        {"id": model_id, "name": model_name(profile), "ready": model_id in models}
        for model_id, profile in request.app.state.model_profiles.items()
    ]


@app.post("/admin/model/reload")
def reload_model(request: Request, model_id: str = DEFAULT_MODEL, u=Depends(admin)):
    profile = configured_profile(request, model_id)
    with lock:
        try:
            b = load_model(profile)
        except Exception:
            logging.exception("Reload failed")
            raise HTTPException(503, "Checkpoint reload failed; inspect server logs")
        request.app.state.models = {**request.app.state.models, model_id: b}
    return {"model_id": model_id, "version": b[3]}


@app.post("/admin/pipeline/{stage}")
def run_stage(
    stage: str,
    request: Request,
    model_id: str = DEFAULT_MODEL,
    u=Depends(admin),
    d=Depends(db),
):
    if stage not in ["gather", "clean", "features", "evaluate"]:
        raise HTTPException(404, "Unknown stage")
    profile = configured_profile(request, model_id) if stage == "evaluate" else None
    if not pipeline_lock.acquire(blocking=False):
        raise HTTPException(409, "Pipeline already running")
    row = {
        "stage": stage,
        "status": "running",
        "timestamp": now(),
        "user_id": str(u["_id"]),
    }
    d.pipeline_runs.insert_one(row)
    try:
        if stage == "evaluate":
            with lock:
                b = request.app.state.models.get(model_id)
                if b is None:
                    raise RuntimeError("Model unavailable")
                result = evaluate(
                    b,
                    independent_test_confirmed=profile.independent_test_confirmed
                    if profile
                    else None,
                )
            d.model_metrics.insert_one(dict(result, model_id=model_id))
        else:
            result = {"gather": gather, "clean": clean, "features": fit}[stage]()
        d.pipeline_runs.update_one(
            {"_id": row["_id"]}, {"$set": {"status": "complete", "result": result}}
        )
        return result
    except Exception:
        logging.exception("Pipeline failed")
        d.pipeline_runs.update_one({"_id": row["_id"]}, {"$set": {"status": "failed"}})
        raise HTTPException(500, "Pipeline failed; inspect server logs")
    finally:
        pipeline_lock.release()
