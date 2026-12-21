"""Save train-only metadata scaler and deterministic checkpoint preprocessing."""

import json, joblib
import numpy as np
from PIL import Image
from sklearn.preprocessing import StandardScaler
from backend.config import ART, DATA, setting, COLORS


def config():
    return dict(
        size=int(setting("MODEL_INPUT_SIZE", "512")),
        mean=[float(x) for x in setting("MODEL_MEAN", "0.485,0.456,0.406").split(",")],
        std=[float(x) for x in setting("MODEL_STD", "0.229,0.224,0.225").split(",")],
        order=[
            int(x) for x in setting("MODEL_CLASS_ORDER", "0,1,2,3,4,5,6").split(",")
        ],
    )


def fit():
    rows = json.loads((DATA / "clean.json").read_text())
    train = [r["features"] for r in rows if r["split"] == "train"]
    folder = ART / "transformers"
    folder.mkdir(parents=True, exist_ok=True)
    scaler = StandardScaler().fit(train)
    joblib.dump(scaler, folder / "feature_scaler.joblib")
    (folder / "preprocessing.json").write_text(json.dumps(config()))
    return {
        "training_records": len(train),
        "transforms": [
            "RGB",
            "resize",
            "scale",
            "normalize",
            "CHW",
            "metadata_standardization",
        ],
    }


def load():
    p = ART / "transformers" / "preprocessing.json"
    c = json.loads(p.read_text()) if p.exists() else config()
    if c != config():
        raise RuntimeError("Preprocessing config changed; rerun features stage")
    return validate_preprocessing(c)


def validate_preprocessing(c):
    if (
        sorted(c["order"]) != list(range(7))
        or len(c["mean"]) != 3
        or len(c["std"]) != 3
        or min(c["std"]) <= 0
        or not 32 <= c["size"] <= 2048
    ):
        raise RuntimeError("Invalid preprocessing configuration")
    if not np.isfinite(c["mean"]).all() or not np.isfinite(c["std"]).all():
        raise RuntimeError("Invalid preprocessing configuration")
    return c


def transform(image, c):
    a = (
        np.asarray(
            image.convert("RGB").resize((c["size"],) * 2, Image.Resampling.BILINEAR),
            dtype=np.float32,
        )
        / 255
    )
    return (
        (
            (a - np.array(c["mean"], dtype=np.float32))
            / np.array(c["std"], dtype=np.float32)
        )
        .transpose(2, 0, 1)
        .copy()
    )


def mask_ids(mask, size):
    a = np.asarray(mask.convert("RGB").resize((size, size), Image.Resampling.NEAREST))
    out = np.full(a.shape[:2], 255, dtype=np.uint8)
    for i, c in enumerate(COLORS):
        out[np.all(a == c, axis=-1)] = i
    return out
