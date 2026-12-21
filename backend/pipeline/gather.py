"""Gather paired DeepGlobe satellite images and masks into a validated patch manifest."""

import json, hashlib, logging, random
from pathlib import Path
from pydantic import BaseModel, Field
from PIL import Image
import numpy as np
from backend.config import DATA, setting
from .download_weights import download


class Record(BaseModel):
    source: str
    image: str
    mask: str
    x: int = Field(ge=0)
    y: int = Field(ge=0)
    size: int = Field(gt=0)
    split: str
    features: list[float] = Field(min_length=6, max_length=6)


def gather():
    raw = DATA / "raw"
    raw.mkdir(parents=True, exist_ok=True)
    if not list(raw.rglob("*_sat.jpg")):
        download(setting("KAGGLE_DATASET_SLUG"), raw)
    images = sorted(raw.rglob("*_sat.jpg"))
    unique = []
    hashes = set()
    rejected = 0
    for p in images:
        m = p.with_name(p.name.replace("_sat.jpg", "_mask.png"))
        try:
            if not m.is_file():
                raise ValueError("missing mask")
            h = hashlib.sha256(p.read_bytes()).hexdigest()
            if h in hashes:
                raise ValueError("duplicate image")
            with Image.open(p) as a, Image.open(m) as b:
                if a.size != b.size or min(a.size) < 512:
                    raise ValueError("invalid dimensions")
                a.verify()
                b.verify()
            hashes.add(h)
            unique.append((p, m, h))
        except Exception as e:
            rejected += 1
            logging.warning("Rejected %s: %s", p.name, e)
    random.Random(42).shuffle(unique)
    cut = int(0.8 * len(unique))
    rows = []
    for i, (p, m, h) in enumerate(unique):
        try:
            a = np.asarray(Image.open(p).convert("RGB"))
            for y in range(0, a.shape[0] - 511, 512):
                for x in range(0, a.shape[1] - 511, 512):
                    patch = a[y : y + 512, x : x + 512]
                    gray = patch.mean(2)
                    hist = np.bincount(gray.astype("uint8").ravel(), minlength=256)
                    prob = hist[hist > 0] / hist.sum()
                    f = [
                        *patch.mean((0, 1)).tolist(),
                        float(gray.mean()),
                        float(gray.std()),
                        float(-(prob * np.log2(prob)).sum()),
                    ]
                    rows.append(
                        Record(
                            source=h,
                            image=str(p.relative_to(DATA)),
                            mask=str(m.relative_to(DATA)),
                            x=x,
                            y=y,
                            size=512,
                            split="train" if i < cut else "test",
                            features=f,
                        ).model_dump()
                    )
        except Exception as e:
            rejected += 1
            logging.warning("Invalid record %s: %s", p.name, e)
    if not rows:
        raise RuntimeError("No valid DeepGlobe image/mask pairs found")
    (DATA / "manifest.json").write_text(json.dumps(rows))
    logging.info("Gathered %s patches; rejected %s source records", len(rows), rejected)
    return {"patches": len(rows), "sources": len(unique), "rejected_sources": rejected}
