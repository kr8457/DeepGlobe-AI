"""Reject missing/duplicate/invalid records and training-only quality outliers."""

import json, logging
import numpy as np
from PIL import Image
from backend.config import DATA, COLORS
from .gather import Record


def clean():
    rows = json.loads((DATA / "manifest.json").read_text())
    valid = []
    seen = set()
    missing = duplicates = invalid = 0
    allowed = {tuple(c) for c in COLORS}
    cache = {}
    for row in rows:
        try:
            r = Record.model_validate(row)
            key = (r.source, r.x, r.y)
            if key in seen:
                duplicates += 1
                continue
            if not (DATA / r.image).is_file() or not (DATA / r.mask).is_file():
                missing += 1
                continue
            if r.mask not in cache:
                with Image.open(DATA / r.mask) as mask:
                    colors = mask.convert("RGB").getcolors(maxcolors=len(allowed))
                    cache[r.mask] = colors is not None and all(
                        c in allowed for _, c in colors
                    )
            if not cache[r.mask] or not np.isfinite(r.features).all():
                invalid += 1
                continue
            seen.add(key)
            valid.append(r.model_dump())
        except Exception:
            invalid += 1
    train = np.array([r["features"] for r in valid if r["split"] == "train"])
    if not len(train):
        raise RuntimeError("No training records")
    q1, q3 = np.percentile(train[:, 4], [25, 75])
    lower = q1 - 1.5 * (q3 - q1)
    upper = q3 + 1.5 * (q3 - q1)
    flagged = [
        r
        for r in valid
        if r["split"] == "train" and not lower <= r["features"][4] <= upper
    ]
    # Remove only flagged near-constant training patches, not unusual valid terrain.
    bad = {(r["source"], r["x"], r["y"]) for r in flagged if r["features"][4] < 1}
    result = [r for r in valid if (r["source"], r["x"], r["y"]) not in bad]
    report = dict(
        before=len(rows),
        after=len(result),
        missing=missing,
        duplicates=duplicates,
        invalid=invalid,
        iqr_flagged=len(flagged),
        outliers_removed=len(bad),
    )
    (DATA / "clean.json").write_text(json.dumps(result))
    (DATA / "clean_report.json").write_text(json.dumps(report, indent=2))
    logging.info("Cleaning: %s", report)
    return report
