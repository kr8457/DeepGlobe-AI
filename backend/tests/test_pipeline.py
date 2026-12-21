"""Regression checks using tiny generated fixtures, never saved as app metrics."""

import json

import numpy as np
from PIL import Image

from backend.config import COLORS
from backend.pipeline import clean, evaluate


def test_pipeline_counts(tmp_path, monkeypatch):
    monkeypatch.setattr(clean, "DATA", tmp_path)
    monkeypatch.setattr(evaluate, "DATA", tmp_path)
    image = Image.new("RGB", (14, 7))
    image.save(tmp_path / "image.png")
    mask = np.tile(np.array(COLORS, dtype=np.uint8), (7, 2, 1))
    Image.fromarray(mask).save(tmp_path / "mask.png")
    Image.new("RGB", (14, 7), (1, 2, 3)).save(tmp_path / "bad.png")
    row = dict(
        source="train",
        image="image.png",
        mask="mask.png",
        x=0,
        y=0,
        size=7,
        split="train",
        features=[1] * 6,
    )
    test = dict(row, source="test", split="test")
    rows = [
        row,
        row,
        test,
        dict(test, x=7),
        dict(row, source="invalid", mask="bad.png"),
        dict(row, source="missing", image="missing.png"),
    ]
    (tmp_path / "manifest.json").write_text(json.dumps(rows))
    report = clean.clean()
    assert report["after"] == 3
    assert report["duplicates"] == report["invalid"] == report["missing"] == 1

    def predict(bundle, image):
        labels = (np.arange(7) + 1) % 7
        return np.tile(np.eye(7)[labels].T[:, None, :], (1, 7, 1))

    monkeypatch.setattr(evaluate, "probabilities", predict)
    metrics = evaluate.evaluate(
        (None, None, None, "fixture"), independent_test_confirmed=False
    )
    assert metrics["pixels"] == 98
    assert metrics["test_sources"] == 1 and metrics["test_patches"] == 2
    assert metrics["accuracy"] == 0
    assert np.array_equal(
        metrics["confusion_matrix"], np.roll(np.eye(7) * 14, 1, axis=1)
    )
