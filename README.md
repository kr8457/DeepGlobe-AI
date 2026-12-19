# DeepGlobe AI — Satellite Land-Cover Segmentation

Web Engineering & AI · BS AI-V-A/B

This application provides seven-class semantic segmentation, authenticated prediction history, analysis project CRUD, evaluation charts and an Express feedback service. Model weights, labeled imagery and local settings are excluded from source control. Keep an existing installation's .env and artifacts. The local best.pt checkpoint uses U-Net with ResNet-50, seven outputs, 512-pixel input, ImageNet normalization and canonical channel order. For another checkpoint, match its training configuration.

## What you need for predictions

The repository excludes third-party model weights. Download compatible pretrained weights from the original authors under their terms, or train a compatible seven-class model separately. This repository handles inference and evaluation. It does not include a training script. Accounts, uploads and evaluation records stay in your own MongoDB instance. A fresh database starts empty.

For the simplest setup, use one compatible U-Net checkpoint. Create `backend/artifacts/weights/`, save the checkpoint as `best.pt`, and match the encoder and preprocessing in `.env` to its training settings. The local ResNet-50 checkpoint came from Hugging Face. Its exact source URL remains unverified. The [model setup](#model-setup) section lists three other sources. The evaluation results below apply only to the tested checkpoints.

## Windows setup (PowerShell)

Install Python 3.11/3.12, Node.js 22, Docker Desktop and Git. Start Docker Desktop. Run these steps from the project root for a fresh installation. Skip both environment file copies and secret generation on an existing setup.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
$secret = .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))"
(Get-Content .env) -replace '^JWT_SECRET=$', "JWT_SECRET=$secret" | Set-Content .env -Encoding ASCII
notepad .env
docker compose up -d mongo
```

If you already have best.pt, put it in backend/artifacts/weights and set MODEL_ENCODER=resnet50 for the checkpoint used here. For the reproducible 65-scene subset, use the dataset command below and leave the dataset slug empty. For a full download, set `KAGGLE_DATASET_SLUG` to the approved dataset `owner/dataset` containing `*_sat.jpg` and `*_mask.png` pairs, `KAGGLE_WEIGHTS_DATASET_SLUG` to the dataset containing the checkpoint, and `MODEL_FILENAME` to its exact `.pt` basename. Configure your Kaggle username/key, or set `KAGGLE_CONFIG_DIR` to the directory containing your Kaggle credentials file. Accept dataset terms on Kaggle. The downloader uses the installed CLI. If a checkpoint is already present under `backend/artifacts/weights/`, it skips the download. Supported architecture names are `unet`, `unetplusplus`, `deeplabv3plus`, `fpn` using segmentation-models-pytorch, with configurable encoder. The default is SMP U-Net/ResNet34, seven logits, 512 pixels and ImageNet normalization; **verify these against the checkpoint author before running**. MODEL_CLASS_ORDER lists canonical class IDs in checkpoint channel order. Custom architectures or decoder options require adapting `pipeline/model.py`. Full pickled model objects must be converted by their trusted author to tensor state dictionaries; no unsafe deserialization fallback. A mismatch is logged and predictions return 503, rather than using partially loaded weights.

Create the admin and start the API (root terminal):

```powershell
.\.venv\Scripts\python.exe -m backend.create_admin
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

New terminal, root:

```powershell
cd frontend
npm install
npm run dev
```

New terminal, root:

```powershell
cd express-service
npm install
npm start
```

Visit http://localhost:3000 and http://localhost:8000/docs. Register an ordinary user or sign in with the admin you created. A missing checkpoint does not block authentication/CRUD; inspect server logs, configure assets, then restart or use admin reload (environment edits require process restart). For a production rendering demonstration, stop the frontend dev server and run `npm run build` then `npm start` with backend running. Development mode does not demonstrate production ISR caching. Use one backend worker so it keeps one instance of each enabled model and one pipeline lock. CPU works; for NVIDIA acceleration install the matching CUDA-enabled PyTorch/torchvision distribution from the official PyTorch installation instructions and set MODEL_DEVICE=auto. Verify with `python -c "import torch; print(torch.cuda.is_available())"` in the venv.

## Analysis workspace

The home page lets visitors drag a divider over the illustrative river scene and change the assumed footprint. The preview uses a saved U-Net ResNet-50 prediction of that exact image. Its three example classes cover only part of the scene.

After signing in, open **Overview** for account-specific totals, recent studies, seven days of activity and a project filter. Mean coverage weights every run equally, including repeated images. Inspect a recent run to open its saved imagery and PDF controls.

### Map and study area

1. Open **Map** and find a city or enter decimal coordinates in latitude, longitude order. Click consecutive corners or type each coordinate pair. Drag markers to adjust the shape.
2. Review the estimated area in hectares, acres and square kilometres. Export GeoJSON to keep the polygon. The exported ring follows GeoJSON longitude, latitude order. Turf computes the spherical area. Avoid crossing the international date line or drawing self-intersections.
3. Choose a project and select **Use area in this tab**. Open Analyze image or Compare dates from the map. The boundary and location are temporary tab data, cleared on sign-out. Predictions are saved to the chosen project.
4. **Compare dates** opens the satellite workflow for this polygon. For uploaded JPEG or PNG files, choose **Use matching map area** only when the final analyzed crop covers the entire footprint with equal-area pixels. The polygon does not georeference uploaded screenshots.

Online street tiles come from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). The browser requests tiles for the current map view. The app does not prefetch offline map packs. With local services running, coordinate entry, measurement and city search work without internet. The local city list in `frontend/public/cities.json` is adapted from [GeoNames cities15000](https://download.geonames.org/export/dump/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It contains 34,296 ASCII city names, country codes and coordinates ordered by population. It is a city index, so use coordinates for individual addresses or small villages.

### Comparing dates and generating reports

Update existing installations with `python -m pip install -r backend/requirements.txt` in the active Python environment and restart FastAPI. The two comparison modes use different measurements.

**Satellite from map** requires internet and a boundary saved in the same tab. Pick two dates from 2017 onward and a search window. The authenticated `POST /compare/satellite` endpoint sends the bounding box and date ranges to [Earth Search](https://earth-search.aws.element84.com/v1/) and reads portions of public [Sentinel-2 Level-2A imagery](https://registry.opendata.aws/sentinel-2/) without an API key. Reports contain modified Copernicus Sentinel data. Select an area spanning at most 12 km in each direction with at least 25 grid cells. The search considers up to four candidates per date ranked by proximity and scene cloudiness. A single scene must cover the polygon on each date. The two date windows are separated at the midpoint. The report records the actual acquisitions.

The server projects both scenes onto a shared 10 m UTM grid and keeps pixel centers inside the boundary. The 20 m scene classification mask retains vegetation, non-vegetated land and water and excludes clouds, shadows, snow and ambiguous pixels. Each date needs 70% usable coverage. Common valid coverage must be at least 60% and 20 pixels. NDVI is (near infrared minus red) divided by (near infrared plus red). Green and orange indicate increases and decreases of at least 0.15 respectively. This threshold is a heuristic for greenness. Season, weather and residual cloud can affect it. Download the PDF, CSV or PNG before leaving. These observations are separate from AI prediction history.

**Upload images** accepts different JPEG or PNG sizes. Use overhead views of the same place and trim toolbars with **Trim screenshot edges**. The browser scales and center-crops previews without stretching them, up to 1,600 pixels per side. The authenticated `POST /compare/align` endpoint uses OpenCV SIFT feature matches and RANSAC to estimate translation, rotation and uniform scale. The previews go to your FastAPI server. A weak match falls back to a centered preview. Drag the later image or use the sliders and check landmarks by adjusting opacity. Tilt, terrain parallax and major viewpoint changes may prevent a reliable match.

Confirm the outlined area before clicking **Detect changes**. Only the largest fully shared rectangular crop is submitted for each prediction. Both use the same checkpoint. Pink marks pixels whose predicted class differs. Percentage points describe net differences in class share. Each aligned crop is saved separately in History with a dated filename. Download the combined report before leaving.

**Download PDF** creates a report locally in the browser with images, class shares, observations, checkpoint and optional area estimates. The comparison report adds an overview and change mask. The observations use fixed rules, including a review reminder below 70% mean confidence. The threshold is a display heuristic. Confidence is not an accuracy measurement.

Run tests from the repository root with `node --test frontend/tests/*.mjs` and `python -m pytest backend/tests`.

Upload a JPEG or PNG, or use the illustrative sample, and run one model or compare two models on the same scene. The viewer supports the original, mask, adjustable overlay, and a swipe view. The comparison reports class share differences in percentage points and pixel agreement on the smaller mask grid using nearest-neighbor resampling. Agreement measures how often the two predictions match.

For class areas, enter the surveyed footprint of the full scene in hectares below the viewer. Export area CSV includes the footprint and estimated hectares per class for each model. This assumes equal ground area per pixel and a valid image across the entire frame. Cropped or padded tiles require the corresponding valid footprint. Enter the area again when reopening history. The app does not infer scale from JPEG or PNG metadata.

Analyze from a project or select it before running to group the resulting records. History supports filename search, model and project filters, saved image previews, and CSV export. Mask and overlay downloads are PNGs. Deleting a project keeps its prediction records in history.

The built-in ImageGen tool produced `frontend/public/river-valley.jpg` for the landing page and sample upload. Generation prompt:

> Use case: photorealistic-natural. Asset type: geospatial analysis website hero and illustrative test image. Generate a convincing true-color, straight-down satellite orthophoto of a meandering dark teal river crossing a green and ochre agricultural floodplain. Irregular patchwork farm fields, thick deep green riparian woodland, a small textured rural settlement and roads near the right edge. Clear midday, crisp high-resolution land texture, restrained colors, entirely top-down, landscape 3:2 framing. River moves across center from upper left toward lower right. Fill frame with the ground, no sky, no perspective tilt, no typography, no interface, no graphic overlay, no labels, no border, no watermark.

### Model setup

The following settings reproduce the local model configuration once the four compatible checkpoint files are present in `backend/artifacts/weights/`. Copy these settings into the root `.env` in place of the corresponding entries. Omit any optional profiles you do not have.

```dotenv
MODEL_FILENAME=best.pt
MODEL_ARCHITECTURE=unet
MODEL_ENCODER=resnet50
MODEL_PROFILES='{"unet-resnet34":{"name":"U-Net (ResNet-34)","filename":"deepglobe-unet-resnet34.pt","architecture":"unet","encoder":"resnet34","size":512,"mean":[0.4085,0.3798,0.2822],"std":[0.141,0.1051,0.0927]},"segformer-b0":{"name":"SegFormer B0","filename":"deepglobe-segformer-b0.pt","architecture":"segformer","encoder":"mit_b0","size":512},"deeplabv3plus-resnet50":{"name":"DeepLabV3+ (ResNet-50)","filename":"deepglobe-deeplabv3plus-resnet50.pt","architecture":"deeplabv3plus","encoder":"resnet50","size":1024}}'
```

Checkpoints must contain compatible PyTorch tensor state dictionaries. Changing a filename alone cannot convert a serialized model or a Safetensors file. For SegFormer, load the publisher's model with Transformers and save a dictionary containing `model_config` from `model.config.to_dict()` and `state_dict` from `model.state_dict()` using `torch.save`. After starting FastAPI, check `http://localhost:8000/public/model-versions` for the loaded models.

The workspace and metrics pages let you select a model. The existing `MODEL_*` settings configure the `default` entry. To add another model, place its trained PyTorch `.pt` checkpoint in `backend/artifacts/weights/` and add a profile to `.env`. Use the checkpoint's actual architecture, encoder and preprocessing. For example, for a trained SMP DeepLabV3+ / ResNet-34 checkpoint:

```dotenv
MODEL_PROFILES='{"deeplab-resnet34":{"name":"DeepLabV3+ (ResNet-34)","filename":"deeplab-resnet34.pt","architecture":"deeplabv3plus","encoder":"resnet34","size":512,"mean":[0.485,0.456,0.406],"std":[0.229,0.224,0.225],"order":[0,1,2,3,4,5,6],"device":"cpu"}}'
```

Use a unique ID for each entry. The loader supports the four SMP architectures and `segformer`, and every model must output the seven DeepGlobe classes. A SegFormer `.pt` file contains the Transformers `model_config` dictionary and a tensor `state_dict`. The API loads each configured checkpoint at startup, so allow enough RAM or GPU memory for the profiles you enable. Restart the API after editing `.env`. The admin page can reload a configured checkpoint and evaluate a selected model. Set a profile's `independent_test_confirmed` flag only after checking its training split.

- `deepglobe-unet-resnet34.pt` is David Mora's epoch-20 U-Net checkpoint. Its profile uses the RGB normalization documented in the training code. [Checkpoint and training source](https://github.com/DavidFM43/landcover-segmentation)
- `deepglobe-segformer-b0.pt` packages Florian Morel's published Safetensors weights and configuration. The publisher does not specify preprocessing, so the profile uses 512-pixel inputs and ImageNet normalization. [Published weights and configuration](https://huggingface.co/florian-morel22/segformer-b0-deepglobe-land-cover/tree/bef722a)
- `deepglobe-deeplabv3plus-resnet50.pt` contains the tensor weights extracted from the downloaded `best_model (1).pth`. The profile uses the notebook's class order, 1024-pixel input size, and ImageNet normalization. The app resizes uploaded images to that size. [Training notebook](https://www.kaggle.com/code/balraj98/deepglobe-land-cover-classification-deeplabv3?scriptVersionId=46628687)

`GET /public/model-versions` lists the ready model IDs. Send `model_id` as a multipart form field with `POST /predict` or as a query parameter to `GET /metrics`, `POST /admin/model/reload`, and `POST /admin/pipeline/evaluate`. Omitting it selects the default model.

## Dataset and evaluation

The reproducible subset comes from [the public DeepGlobe dataset on Kaggle](https://www.kaggle.com/datasets/balraj98/deepglobe-land-cover-classification-dataset). Check the dataset terms and instructor approval before use. The sample downloader selects 65 distinct labeled training scenes using seed 42. Start with an empty backend/data/raw folder to reproduce this split, since gather processes every pair under raw. Interrupted downloads can be resumed by repeating the sample command. For a complete local dataset, skip that command. Use one pipeline at a time from the root folder.

```powershell
.\.venv\Scripts\python.exe -m backend.pipeline.sample_dataset
.\.venv\Scripts\python.exe -m backend.pipeline.run_pipeline all
```

Or run gather, clean, features and evaluate separately (replace `all` with stage name). The admin interface exposes these stages as synchronous requests; evaluation can take considerable time, and serializes inference. The CLI loads the default model for evaluation. The API loads the configured models at startup. Metrics are saved to MongoDB and associated with a checkpoint/preprocessing hash. Restart/reload the server after changing preprocessing. Do not run CLI and admin pipeline concurrently. Test patches are deterministic non-overlapping 512-pixel crops; image borders not fitting a patch are omitted. Source-image hashing and grouped 80/20 splitting precede patch generation. Patch records carry six image statistics; they are not independent original images. Instructor must approve this interpretation of 1,000 rows / five features. The metadata scaler is fitted only on training rows; the network uses the checkpoint's original normalization, not the metadata scaler. IQR flags contrast outliers; only near-constant flagged training patches are removed to avoid eliminating unusual valid terrain. Unknown is included as the seventh class. Macro metrics average all seven classes with zero for undefined precision/recall; ROC for absent classes is unavailable. ROC uses up to 128 seeded pixels per test patch, whereas confusion matrix uses all valid pixels. Existing external checkpoint training membership is not known: a fresh split does not prove independence. Set INDEPENDENT_TEST_CONFIRMED=true only after verifying that test sources were excluded from checkpoint training; otherwise dashboard labels results unverified. For strict independent testing, use an approved checkpoint trained on the exact grouped training set or a separate labeled dataset whose provenance is documented. No reported accuracy is fabricated.

## Evaluation on 19 December 2026

All four checkpoints were tested on the same 208 patches from 13 source images, covering 54,525,952 pixels per model. The other 52 images supplied 832 training patches for feature fitting. Original checkpoint training overlap is unknown. These results are exploratory and require validation on new imagery before operational use.

| Model | Pixel accuracy | Macro precision | Macro recall | Macro F1 | Mean IoU | Median CPU time per patch |
| --- | --- | --- | --- | --- | --- | --- |
| DeepLabV3+ ResNet-50 | 53.62% | 45.57% | 46.81% | 38.08% | 27.79% | 5145.2 ms |
| U-Net ResNet-50 | 42.57% | 31.51% | 43.64% | 30.85% | 19.67% | 1161.5 ms |
| SegFormer B0 | 26.18% | 46.30% | 35.41% | 23.45% | 15.41% | 753.9 ms |
| U-Net ResNet-34 | 26.24% | 19.57% | 20.39% | 16.67% | 9.69% | 678.7 ms |

Once the cleaned patches, preprocessing and checkpoints are ready, run `python -m backend.pipeline.compare_models` from the project root. This appends one MongoDB report per configured model. Sign in and open Metrics to download the comparison CSV or select a model for its JSON report. See [local checks and limitations](docs/VALIDATION.md).

![Four-model comparison](docs/screenshots/comparison-metrics.png)

![Classification scores and sampled ROC](docs/screenshots/charts.png)

![Pixel confusion matrix and intersection over union](docs/screenshots/matrix.png)

![Two-model comparison using the illustrative sample](docs/screenshots/workspace-comparison.png)

## Architecture and rubric evidence

- A1/5.1: functional React components in `frontend/components`, controlled forms, keyed lists, CSS Grid/Flexbox, `useFetch` custom hook, loading/error/empty states.
- A2: `/` and `/model-docs` SSG; login/register and private workspace/metrics/history/projects/admin use client state and API calls; `/leaderboard` ISR (60 seconds), public release registry only. Protected layout verifies `/me`; API checks authorization independently.
- A3: metrics page renders dynamic confusion matrix, sampled ROC, metric bars and IoU from `/metrics`.
- B1–B5: `backend/pipeline/{gather,clean,features,model,evaluate}.py` implement the stages. Versioned model hash, evaluation timestamp and actual results are persisted. Raw files/manifests live in backend/data. The pipeline logs rejected source records and cleaning counts. Admin endpoints expose each stage; model deployment is through lifespan/reload.
- B6: full owner-scoped project CRUD, query pagination and path IDs; validation exception handler, meaningful status codes.
- C1–C6: Argon2id salted password hashes; unique email; OAuth2 form login; 20-minute HS256 JWT, environment secret, `Depends`, 401/403, active-user check against database; restricted CORS. No C5 in the supplied rubric. Session token stored in sessionStorage for local educational demo; use HTTPS and hardened session handling for deployment. MongoDB is localhost-only and unauthenticated in the provided development compose; enable authentication for deployment. No refresh token (optional).
- Integration: Express feedback validates bearer token via FastAPI `/me` and writes MongoDB feedback.
- 5.3/D5: README, env example, ignore rules and academic acknowledgment included. The group must supply member names and roll numbers and create the submission repository. See docs/VALIDATION.md for the local test scope.

## API overview

Public: POST /register, POST /token, GET /health, GET /public/model-versions. Authenticated: GET /me, POST /predict (multipart file), GET /metrics, GET /history, GET /history/{id}/mask, GET /history/{id}/assets/{original|mask|overlay}, GET/POST /projects, GET/PUT/DELETE /projects/{id}. Admin: GET /admin/models, GET /admin/users, PUT /admin/users/{id} (activate/deactivate), GET /admin/logs, POST /admin/model/reload, POST /admin/pipeline/{gather|clean|features|evaluate}. Express: POST /feedback. All private AI routes require bearer token; Swagger OAuth2 username is the email address. Uploaded files are stored under private artifacts/predictions; only owner can download mask. Prediction log records user, input metadata/hash, output and timestamp.

## Viva guide

Explain why semantic segmentation predicts a class per pixel, why masks use nearest-neighbor resizing, why normalization must match training, and why grouped split avoids leakage. Trace upload through Pydantic metadata, PIL validation, inference_mode, softmax, argmax, color palette, MongoDB log, response and chart. Explain Argon2 salts vs JWT signatures, 401 vs 403, unique email index and ownership filters. Demonstrate CRUD and admin rejection for ordinary user. Explain SSG/CSR/ISR and why metrics remain private. Explain precision (TP/predicted positives), recall (TP/actual positives), F1, IoU and ROC probabilities. Each member should read and run every module and explain it independently.

## Acknowledgments and completion evidence

Dataset: DeepGlobe Land Cover Classification Challenge (2018). Record actual Kaggle dataset URL, license/version and checkpoint author, URL, license, architecture/training split in your final report. Libraries: Python, PyTorch, segmentation-models-pytorch, NumPy, Pillow, scikit-learn, FastAPI, Pydantic, PyMongo, Argon2, PyJWT, Next.js, React, Recharts, Express, MongoDB, Kaggle CLI. This codebase was generated with ChatGPT assistance; team must review, test, adapt, and disclose that assistance under D5. Add the team's real names and roll numbers before submission. See docs/VALIDATION.md for the scope and limitations of local testing.
