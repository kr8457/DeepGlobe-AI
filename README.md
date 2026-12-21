# DeepGlobe AI — Satellite Land-Cover Segmentation

DeepGlobe AI labels seven types of land cover in satellite images. Upload an image to see a segmentation mask, compare two models or track changes between dates.

**Stack** | Next.js and React, FastAPI, PyTorch, MongoDB and Express

## Group members

| Name                 | Registration ID |
| -------------------- | --------------- |
| Khalid Rafique       | 241371          |
| Muhammad Mutahir     | 241440          |
| Muhammad             | 241393          |
| Syed Zain Abbas Shah | 231217          |

## Windows setup (PowerShell)

Install Python 3.11 or 3.12, Node.js 22 and Docker Desktop. Start Docker Desktop. Open PowerShell in the downloaded project folder containing `docker-compose.yml`. If you already installed the project, skip to [Start the website](#start-the-website).

### 1. Add the model for predictions

GitHub excludes model weights. For the team's U-Net ResNet-50 model, obtain an authorized copy of `best.pt` and save it at `backend/artifacts/weights/best.pt`. Create the folders if needed. See [model sources and settings](docs/MODELS.md) for other checkpoints.

You can start the site and register without weights. Predictions require a loaded model.

### 2. Install dependencies and create local settings

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
npm.cmd --prefix frontend ci
npm.cmd --prefix express-service ci

if (!(Test-Path .env)) {
    $secret = .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))"
    (Get-Content .env.example) -replace '^JWT_SECRET=$', "JWT_SECRET=$secret" -replace '^MODEL_ENCODER=.*$', 'MODEL_ENCODER=resnet50' | Set-Content .env -Encoding ASCII
}
if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
```

This creates a private signing key and selects ResNet-50 for the team's `best.pt`. Existing settings are preserved. Keep `.env` private.

## Start the website

Open three PowerShell terminals in the project folder. Run each block in its own terminal and leave it open.

**1. Database and API**

```powershell
docker compose up -d mongo
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

**2. Feedback service**

```powershell
npm.cmd --prefix express-service start
```

**3. Website**

```powershell
npm.cmd --prefix frontend run dev
```

Open [localhost:3000](http://localhost:3000), register and sign in. In **Analyze image**, try the sample and run a prediction. Check [loaded models](http://localhost:8000/public/model-versions) if the model is missing.

For admin access, run `.\.venv\Scripts\python.exe -m backend.create_admin` once in another terminal with a new email. To populate **Metrics** on a fresh database, [run the evaluation](docs/AI_PIPELINE.md).

## Evaluation results

On 19 December 2026, we tested four checkpoints on the same 208 patches from 13 images. DeepLabV3+ scored highest on mean IoU (27.79%). These results are exploratory because the original training data may overlap with the test images.

| Model                | Pixel accuracy | Macro precision | Macro recall | Macro F1 | Mean IoU | Median CPU time per patch |
| -------------------- | -------------- | --------------- | ------------ | -------- | -------- | ------------------------- |
| DeepLabV3+ ResNet-50 | 53.62%         | 45.57%          | 46.81%       | 38.08%   | 27.79%   | 5145.2 ms                 |
| U-Net ResNet-50      | 42.57%         | 31.51%          | 43.64%       | 30.85%   | 19.67%   | 1161.5 ms                 |
| SegFormer B0         | 26.18%         | 46.30%          | 35.41%       | 23.45%   | 15.41%   | 753.9 ms                  |
| U-Net ResNet-34      | 26.24%         | 19.57%          | 20.39%       | 16.67%   | 9.69%    | 678.7 ms                  |

### Screenshots

![Four-model comparison](docs/screenshots/comparison-metrics.png)

![Classification scores and sampled ROC](docs/screenshots/charts.png)

![Pixel confusion matrix and intersection over union](docs/screenshots/matrix.png)

## Guides

[Using the workspace](docs/WORKSPACE.md) | [Models](docs/MODELS.md) | [AI pipeline](docs/AI_PIPELINE.md) | [API](docs/API.md) | [Troubleshooting](docs/TROUBLESHOOTING.md) | [Validation](docs/VALIDATION.md)

## Credits

The evaluation uses the [DeepGlobe Land Cover Classification Challenge dataset](https://www.kaggle.com/datasets/balraj98/deepglobe-land-cover-classification-dataset). See [checkpoint credits](docs/MODELS.md) and [map and sample image credits](docs/WORKSPACE.md).

The project uses PyTorch, segmentation-models-pytorch, Transformers, NumPy, Pillow, scikit-learn, FastAPI, Pydantic, PyMongo, Argon2, PyJWT, Next.js, React, Recharts, Express, MongoDB and the Kaggle CLI. ChatGPT assisted with code generation and documentation.
