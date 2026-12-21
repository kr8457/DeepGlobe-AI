"""Fetch a configured Kaggle dataset checkpoint, never execute checkpoint code."""

import subprocess, os
from pathlib import Path
from backend.config import ART, setting


def download(slug, destination):
    if not slug or "/" not in slug:
        raise RuntimeError("Set the Kaggle dataset slug (owner/dataset) in .env.")
    destination.mkdir(parents=True, exist_ok=True)
    env = {k: v for k, v in os.environ.items() if v or not k.startswith("KAGGLE_")}
    try:
        subprocess.run(
            [
                "kaggle",
                "datasets",
                "download",
                "-d",
                slug,
                "-p",
                str(destination),
                "--unzip",
            ],
            env=env,
            check=True,
        )
    except (OSError, subprocess.CalledProcessError) as e:
        raise RuntimeError(
            "Kaggle download failed. Install Kaggle CLI, accept dataset terms and configure KAGGLE_USERNAME/KAGGLE_KEY or KAGGLE_CONFIG_DIR containing kaggle.json."
        ) from e


def weights(filename=None):
    folder = ART / "weights"
    name = setting("MODEL_FILENAME", "best.pt") if filename is None else filename
    if Path(name).name != name or not name.endswith(".pt"):
        raise RuntimeError("MODEL_FILENAME must be a .pt basename")
    matches = list(folder.rglob(name))
    if not matches and filename is None:
        download(setting("KAGGLE_WEIGHTS_DATASET_SLUG"), folder)
        matches = list(folder.rglob(name))
    if len(matches) != 1:
        raise RuntimeError(
            f"Expected exactly one {name} in {folder}; found {len(matches)}"
        )
    return matches[0]
