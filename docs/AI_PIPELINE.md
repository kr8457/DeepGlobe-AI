# Reproduce the evaluation

Start MongoDB and configure a [model](MODELS.md) first. Run the following commands in PowerShell from the repository root. Predictions on uploaded images do not require this dataset.

## Dataset and evaluation

The reproducible subset comes from [the public DeepGlobe dataset on Kaggle](https://www.kaggle.com/datasets/balraj98/deepglobe-land-cover-classification-dataset). Check the dataset terms before use. The sample downloader selects 65 distinct labeled training scenes using seed 42. Start with an empty backend/data/raw folder to reproduce this split, since gather processes every pair under raw. Interrupted downloads can be resumed by repeating the sample command. For a complete local dataset, skip that command. Use one pipeline at a time from the root folder.

```powershell
.\.venv\Scripts\python.exe -m backend.pipeline.sample_dataset
.\.venv\Scripts\python.exe -m backend.pipeline.run_pipeline all
```

Run individual stages by replacing `all` with `gather`, `clean`, `features` or `evaluate`. The CLI evaluates the default model. Administrators can select a model in the dashboard. Evaluation runs synchronously and can take several minutes. Run only one pipeline at a time. Restart FastAPI after changing preprocessing settings.

## How the scores are calculated

The pipeline splits source images into training and test groups before extracting non-overlapping 512 x 512 patches. It discards incomplete borders. Each patch has six image statistics. The metadata scaler is fitted on training patches only. The model uses the normalization specified by its checkpoint. The cleaning stage flags contrast outliers using the interquartile range and removes only near-constant training patches among them.

Macro metrics include all seven classes, including Unknown. Undefined precision and recall count as zero. ROC curves use up to 128 seeded pixels per patch and are unavailable for absent classes. Confusion matrices include every labeled pixel. MongoDB stores each report with a timestamp and a hash of the weights and preprocessing configuration.

Set `INDEPENDENT_TEST_CONFIRMED=true` only after verifying that the checkpoint's original training set excluded all test images.

## Compare checkpoints

```powershell
.\.venv\Scripts\python.exe -m backend.pipeline.compare_models
```

Run this after preparing the cleaned patches, preprocessing and checkpoints. It appends one MongoDB report per configured model. Sign in and open Metrics to download the comparison CSV or select a model for its JSON report. See [validation notes](VALIDATION.md) and [reported results](../README.md#evaluation-results).

## Kaggle setup

Leave `KAGGLE_DATASET_SLUG` empty for the sample above. For the full dataset, set it to the approved Kaggle `owner/dataset` containing `*_sat.jpg` and `*_mask.png` pairs. Accept the dataset terms on Kaggle. For CLI downloads, set `KAGGLE_USERNAME` and `KAGGLE_KEY` in your local `.env` or point `KAGGLE_CONFIG_DIR` to your credentials directory.
