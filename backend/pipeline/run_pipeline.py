"""CLI for preparing data and evaluating the checkpoint before the demo."""

import argparse, logging
from pymongo import MongoClient
from backend.config import setting
from .gather import gather
from .clean import clean
from .features import fit
from .model import load_model
from .evaluate import evaluate

if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    p = argparse.ArgumentParser()
    p.add_argument("stage", choices=["gather", "clean", "features", "evaluate", "all"])
    a = p.parse_args()
    stages = (
        ["gather", "clean", "features", "evaluate"] if a.stage == "all" else [a.stage]
    )
    for stage in stages:
        if stage == "evaluate":
            result = evaluate(load_model())
            MongoClient(
                setting("MONGODB_URI", "mongodb://localhost:27017")
            ).deepglobe_ai.model_metrics.insert_one(dict(result))
        else:
            result = {"gather": gather, "clean": clean, "features": fit}[stage]()
        print(
            stage,
            result
            if stage != "evaluate"
            else {k: v for k, v in result.items() if k != "roc_curves"},
        )
