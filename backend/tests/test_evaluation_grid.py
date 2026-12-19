import json

import numpy as np
from PIL import Image

from backend.config import COLORS
from backend.pipeline import evaluate


def test_common_grid_and_warmup(tmp_path, monkeypatch):
    monkeypatch.setattr(evaluate, 'DATA', tmp_path)
    rows = [dict(split='test', source='a', image='a.png', mask='mask.png',
                 size=2, x=x, y=0) for x in (0, 2)]
    (tmp_path / 'clean.json').write_text(json.dumps(rows))
    Image.new('RGB', (4, 2)).save(tmp_path / 'a.png')
    mask = Image.new('RGB', (4, 2), tuple(COLORS[0]))
    mask.paste(tuple(COLORS[1]), (0, 1, 4, 2))
    mask.save(tmp_path / 'mask.png')

    def predict(bundle, image):
        width = bundle[2]['size']
        scores = np.zeros((7, width, width), dtype=np.float32)
        scores[0, :width // 2] = 1
        scores[1, width // 2:] = 1
        return scores

    monkeypatch.setattr(evaluate, 'probabilities', predict)
    def report(size):
        return evaluate.evaluate((None, 'cpu', {'size': size}, 'test'),
                                 independent_test_confirmed=False)

    small, large = report(2), report(4)
    assert large['accuracy'] == 1
    assert large['confusion_matrix'] == small['confusion_matrix']
    assert large['roc_curves'] == small['roc_curves']
    assert large['pixels'] == large['roc_sample_pixels'] == 8
    assert large['timed_patches'] == 1 and large['inference_ms'] >= 0
    assert small['test_digest'] == large['test_digest']
    mask.putpixel((0, 0), tuple(COLORS[1]))
    mask.save(tmp_path / 'mask.png')
    assert report(4)['test_digest'] != small['test_digest']
