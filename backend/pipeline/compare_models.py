"""Evaluate configured checkpoints sequentially and retain prior MongoDB reports."""

import gc
import torch
from pymongo import MongoClient
from backend.config import setting
from .model import load_model, model_profiles
from .evaluate import evaluate


def main():
    torch.set_num_threads(3)
    torch.set_num_interop_threads(1)
    with MongoClient(setting("MONGODB_URI", "mongodb://localhost:27017")) as client:
        client.admin.command("ping")
        for key, profile in model_profiles().items():
            print("Loading", key, flush=True)
            bundle = load_model(profile)
            if bundle[1].type == "cpu":
                bundle[0].to(memory_format=torch.channels_last)
            result = evaluate(
                bundle,
                independent_test_confirmed=False,
                progress=lambda n, total: print(key, n, "/", total, flush=True),
            )
            client.deepglobe_ai.model_metrics.insert_one(dict(result, model_id=key))
            print(key, result["mean_iou"], result["inference_ms"], flush=True)
            del bundle
            gc.collect()


if __name__ == "__main__":
    main()
