import numpy as np
from PIL import Image
from backend.pipeline.features import transform, mask_ids
from backend.config import COLORS


def test_transform():
    image = Image.new("RGB", (4, 4), (255, 0, 0))
    c = {"size": 32, "mean": [0, 0, 0], "std": [1, 1, 1]}
    a = transform(image, c)
    assert a.shape == (3, 32, 32) and np.all(a[0] == 1) and np.all(a[1:] == 0)


def test_palette():
    a = np.array(COLORS, dtype=np.uint8)[None, :, :]
    result = mask_ids(Image.fromarray(a), 7)
    assert np.array_equal(result[0], np.arange(7))
