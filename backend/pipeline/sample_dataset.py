"""Download a deterministic 65-scene subset of the public DeepGlobe training pairs."""

import csv
import io
import random
import re
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

BASE = "https://www.kaggle.com/api/v1/datasets/download/balraj98/deepglobe-land-cover-classification-dataset/"
DEST = Path(__file__).resolve().parents[1] / "data" / "raw" / "sample"


def fetch(name):
    target = DEST / name.split("/")[-1]
    if target.exists():
        return
    with urlopen(BASE + name.replace("/", "%2F"), timeout=60) as response:
        data = response.read(20_000_000)
    if data.startswith(b"PK"):
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            (item,) = archive.infolist()
            if item.file_size > 20_000_000:
                raise ValueError("Unexpected file size")
            data = archive.read(item)
    if not data.startswith(b"\xff\xd8" if name.endswith(".jpg") else b"\x89PNG"):
        raise ValueError(f"Unexpected response for {name}")
    target.write_bytes(data)


if __name__ == "__main__":
    with urlopen(BASE + "metadata.csv", timeout=30) as response:
        rows = csv.DictReader(io.TextIOWrapper(response, encoding="utf-8-sig"))
        ids = sorted(
            r["image_id"]
            for r in rows
            if r["split"] == "train" and re.fullmatch(r"\d+", r["image_id"])
        )
    names = [
        f"train/{key}_{suffix}"
        for key in random.Random(42).sample(ids, 65)
        for suffix in ("sat.jpg", "mask.png")
    ]
    DEST.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for i, _ in enumerate(pool.map(fetch, names), 1):
            if i % 10 == 0:
                print(f"{i}/{len(names)} files", flush=True)
