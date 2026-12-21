"""Compute pixel metrics on grouped test patches; ROC uses seeded pixel sampling."""

import hashlib, json, time
from datetime import datetime, timezone
import numpy as np
from PIL import Image
from sklearn.metrics import roc_curve, auc
from backend.config import DATA, setting
from .features import mask_ids
from .model import probabilities


def evaluate(bundle, *, independent_test_confirmed=None, progress=None):
    if independent_test_confirmed is None:
        independent_test_confirmed = (
            setting("INDEPENDENT_TEST_CONFIRMED", "false").lower() == "true"
        )
    rows = json.loads((DATA / "clean.json").read_text())
    rows = [r for r in rows if r["split"] == "test"]
    cm = np.zeros((7, 7), dtype=np.int64)
    ys = []
    ps = []
    rng = np.random.default_rng(42)
    if not rows:
        raise RuntimeError("No test patches")
    previous = None
    timings = []
    digest = hashlib.sha256(json.dumps(rows, sort_keys=True).encode())
    for number, r in enumerate(rows, 1):
        box = (r["x"], r["y"], r["x"] + r["size"], r["y"] + r["size"])
        pair = r["image"], r["mask"]
        if previous != pair:
            with (
                Image.open(DATA / pair[0]) as source,
                Image.open(DATA / pair[1]) as labels,
            ):
                im, mask = source.convert("RGB"), labels.convert("RGB")
            previous = pair
        patch = im.crop(box)
        target = mask.crop(box)
        digest.update(patch.tobytes())
        digest.update(target.tobytes())
        start = time.perf_counter()
        p = probabilities(bundle, patch)
        if number > 1:
            timings.append((time.perf_counter() - start) * 1000)
        input_size = p.shape[1]
        size = r["size"]
        if p.shape[1:] != (size, size):
            import torch

            p = torch.nn.functional.interpolate(
                torch.from_numpy(p)[None], size=(size, size), mode="area"
            )[0].numpy()
        y = mask_ids(target, size).ravel()
        if (y >= 7).any():
            raise ValueError("Invalid mask color in cleaned dataset")
        p = p.reshape(7, -1).T
        cm += np.bincount(7 * y + p.argmax(1), minlength=49).reshape(7, 7)
        idx = rng.choice(len(y), min(128, len(y)), replace=False)
        ys.append(y[idx])
        ps.append(p[idx])
        if progress and (number % 16 == 0 or number == len(rows)):
            progress(number, len(rows))
    y = np.concatenate(ys)
    p = np.concatenate(ps)
    curves = []
    for i in range(7):
        if len(np.unique(y == i)) < 2:
            curves.append({"class_id": i, "auc": None, "points": []})
            continue
        f, t, _ = roc_curve(y == i, p[:, i])
        idx = np.unique(np.linspace(0, len(f) - 1, min(200, len(f))).astype(int))
        curves.append(
            {
                "class_id": i,
                "auc": float(auc(f, t)),
                "points": [{"fpr": float(f[j]), "tpr": float(t[j])} for j in idx],
            }
        )
    tp = cm.diagonal()
    prec = tp / np.maximum(cm.sum(0), 1)
    rec = tp / np.maximum(cm.sum(1), 1)
    f1 = 2 * prec * rec / np.maximum(prec + rec, 1e-12)
    iou = tp / np.maximum(cm.sum(0) + cm.sum(1) - tp, 1)
    return dict(
        test_digest=digest.hexdigest(),
        inference_ms=float(np.median(timings)) if timings else None,
        timed_patches=len(timings),
        device=str(bundle[1]),
        input_size=input_size,
        model_version=bundle[3],
        timestamp=datetime.now(timezone.utc).isoformat(),
        accuracy=float(tp.sum() / max(cm.sum(), 1)),
        precision=float(prec.mean()),
        recall=float(rec.mean()),
        f1=float(f1.mean()),
        mean_iou=float(iou.mean()),
        iou=iou.tolist(),
        confusion_matrix=cm.tolist(),
        roc_curves=curves,
        test_patches=len(rows),
        test_sources=len({r["source"] for r in rows}),
        pixels=int(cm.sum()),
        roc_sample_pixels=len(y),
        independent_test_confirmed=independent_test_confirmed,
    )
