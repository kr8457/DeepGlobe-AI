"""Estimate a similarity transform from the later preview to the earlier one."""

from io import BytesIO
import math

import cv2
import numpy as np
from PIL import Image


def decode(data):
    try:
        with Image.open(BytesIO(data)) as image:
            if (
                image.format not in ("JPEG", "PNG")
                or max(image.size) > 1800
                or min(image.size) < 24
            ):
                raise ValueError()
            return np.asarray(image.convert("L"))
    except (OSError, ValueError, Image.DecompressionBombError) as exc:
        raise ValueError(
            "Use JPEG or PNG alignment previews between 24 and 1800 pixels per side."
        ) from exc


def estimate(before, after):
    if before.shape != after.shape:
        raise ValueError("Resize the previews first.")
    failed = {"matched": False}
    h, w = before.shape
    detector = cv2.SIFT_create(nfeatures=2200)
    a, da = detector.detectAndCompute(before, None)
    b, db = detector.detectAndCompute(after, None)
    if da is None or db is None or min(len(a), len(b)) < 12:
        return failed
    pairs = cv2.BFMatcher().knnMatch(db, da, k=2)
    matches = [m for m, n in pairs if m.distance < 0.72 * n.distance]
    if len(matches) < 12:
        return failed
    source = np.float32([b[m.queryIdx].pt for m in matches])
    target = np.float32([a[m.trainIdx].pt for m in matches])
    matrix, inliers = cv2.estimateAffinePartial2D(
        source, target, method=cv2.RANSAC, ransacReprojThreshold=3
    )
    if matrix is None or not np.isfinite(matrix).all():
        return failed
    good = inliers.ravel().astype(bool)
    zoom = math.hypot(matrix[0, 0], matrix[1, 0])
    angle = math.degrees(math.atan2(matrix[1, 0], matrix[0, 0]))
    x, y = matrix @ np.array([w / 2, h / 2, 1]) - [w / 2, h / 2]
    # Reject matches confined to a toolbar, logo or small repetitive cluster.
    spread = cv2.contourArea(cv2.convexHull(target[good])) / (w * h)
    if (
        good.sum() < 12
        or good.mean() < 0.45
        or spread < 0.05
        or not 0.5 <= zoom <= 2
        or abs(angle) > 35
        or abs(x) > w * 0.45
        or abs(y) > h * 0.45
    ):
        return failed
    return dict(
        matched=True,
        inliers=int(good.sum()),
        zoom=zoom,
        angle=angle,
        x=float(x),
        y=float(y),
    )
