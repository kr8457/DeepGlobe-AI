import cv2
import numpy as np
import pytest
from backend.alignment import estimate
from backend import satellite
from backend.satellite import SatelliteRequest, study_grid, summarize


def test_retry_truncated_tile(monkeypatch):
    calls = []

    def fetch(item, key, grid):
        calls.append(key)
        if len(calls) == 1:
            raise satellite.RasterioError("partial tile")
        return "intact"

    monkeypatch.setattr(satellite, "_read_band", fetch)
    monkeypatch.setattr(satellite.time, "sleep", lambda seconds: None)
    assert satellite.read_band({}, "nir", {}) == "intact"
    assert calls == ["nir", "nir"]


def test_registration_recovers_shift_rotation_and_zoom():
    rng = np.random.default_rng(42)
    before = rng.integers(0, 255, (500, 600), dtype=np.uint8)
    matrix = cv2.getRotationMatrix2D((300, 250), 6, 1.07)
    matrix[:, 2] += [20, 15]
    after = cv2.warpAffine(before, matrix, (600, 500))
    result = estimate(before, after)
    assert result["matched"]
    assert abs(result["angle"] - 6) < 0.2
    assert abs(result["zoom"] - 1 / 1.07) < 0.01
    assert np.allclose(
        [result["x"], result["y"]], -np.linalg.solve(matrix[:, :2], [20, 15]), atol=1
    )


def test_registration_rejects_blank_images():
    blank = np.zeros((300, 300), np.uint8)
    assert estimate(blank, blank) == {"matched": False}


def test_grid_follows_polygon_and_limits_area():
    request = SatelliteRequest(
        points=[[33.68, 73.02], [33.69, 73.02], [33.69, 73.03]],
        before="2024-01-01",
        after="2025-01-01",
    )
    parcel, grid, mask = study_grid(request)
    assert grid["transform"].a == 10 and grid["transform"].e == -10
    assert 0.45 < mask.mean() < 0.51
    request.points[0] = (33, 73)
    with pytest.raises(ValueError):
        study_grid(request)


def test_shared_clear_pixels_only():
    inside = np.ones((10, 10), bool)
    inside[:, 0] = False
    clear = inside.copy()
    clear[:, 1] = False
    other = inside.copy()
    other[:, 2] = False

    def scene(ok, value):
        return dict(
            id="example",
            date="2024-04-01",
            clear=ok,
            rgb=np.zeros((10, 10, 3), np.uint8),
            index=value,
        )

    index = np.zeros((10, 10))
    index[:, 3] = 0.3
    index[:, 4] = -0.3
    index[:, 2] = 0.4
    result = summarize(
        inside, [scene(clear, np.zeros_like(index)), scene(other, index)]
    )
    assert result["pixels"] == 70 and result["total"] == 90
    assert result["gain"] == result["loss"] == 10 and abs(result["mean_change"]) < 1e-6
    with pytest.raises(ValueError):
        summarize(inside, [scene(~inside, index), scene(other, index)])
