# Local verification on 18 December 2026

The checks used a locally running Next.js site, FastAPI, Express, MongoDB, CPU checkpoints and separate Chrome test profiles. No public deployment was performed.

## Browser and API checks

- Checked landing page width at 1440 and 390 pixels, protected-route redirect, registration, weak password feedback, login, logout, model documentation and registry.
- Created a project, cancelled an edit, saved an edit, entered analysis from the project and deleted the test project.
- Tested a JPEG file upload, sample image, single and paired inference, original, mask, opacity, swipe, project history, image previews, filename search, CSV and PNG downloads, and feedback submission. The area CSV totals for each of two models matched a 100 hectare input to within 0.00001 hectares.
- Verified all four model IDs accepted a labeled dataset image and returned seven shares summing to one, plus PNG mask and overlay bytes.
- Checked duplicate registration, wrong password, missing and invalid tokens, a malformed image and regular-user denial on admin endpoints. Exercised admin activation and deactivation on a disposable fixture and reloaded U-Net ResNet-34. The test admin accounts were removed.
- Verified that another user could not access a project, edit it, delete it, list its history or fetch saved original, mask and overlay files. Invalid query bounds and blank feedback were rejected.
- Tested Next, Previous, project and model filtering, View runs, New analysis and Open history with 13 temporary history records. The pagination fixtures were removed after testing.
- Ran the gather stage through the protected API, then clean, features and evaluation in Python. These stages were not all clicked in the admin UI.
- Three Python tests cover preprocessing, palette mapping and a controlled regression case for cleaning, duplicate detection, confusion matrix orientation and pixel counts. The regression test uses fixtures isolated from MongoDB.
- The Next.js production build ran in a separate copy to keep the local development server available. The public registry reports a one-minute revalidation period.

## Evaluation scope

The extended browser check verified the interactive home preview at 1440 and 390 pixels, Islamabad city search, a four-corner parcel with undo and GeoJSON export, handoff of area to a comparison, date validation, two model calls on the same checkpoint, the overview activity chart and reopening a saved run. Identical image inputs returned zero changed pixels. A separate test with different images exercised the difference mask without establishing any real land change. Chrome downloaded a three-page comparison PDF and separate one-page reports from history and analysis. The three geometry tests also passed. These checks cover functionality. Real change detection still needs independently labeled, spatially aligned imagery.

The public Kaggle subset contains 65 labeled sources. The fixed grouped split produced 52 training sources and 13 test sources. Each contributed 16 non-overlapping 512 by 512 patches. The six measurements are mean red, green and blue, grayscale mean, grayscale standard deviation and grayscale entropy. Cleaning retained 1,040 patches, with no missing or invalid rows and no duplicates. Eleven unusual training contrasts were flagged. None met the near-constant removal threshold. StandardScaler was fitted on 832 training records. The external segmentation network uses RGB normalization from the checkpoint profile.

The 208 test patches are held out from local feature fitting. Original checkpoint training membership is unknown. Do not claim an independent accuracy benchmark or treat these 1,040 patches as 1,040 independent scenes.

## Remaining limits

Instructor approval for the dataset and use of patch rows, checkpoint provenance and redistribution rights, group names and roll numbers, repository publication and submission remain with the team. Test coverage does not certify every browser, every control state, token expiry over time, production security, concurrent load, GPS accuracy or GPU execution. The initial evaluation on 18 December covered the default model.

## Comparing checkpoints

Run `python -m backend.pipeline.compare_models` after preparing the cleaned dataset. Each checkpoint receives the same 208 original patches. DeepLabV3+ takes 1024 × 1024 inputs. Its class probabilities are averaged over each 2 × 2 block before assigning a class on the original 512 × 512 grid. All models are scored against the original masks. The test fingerprint covers the ordered patch records, RGB crops and label crops. The Metrics page enables ranking only for matching fingerprints and pixel counts.

Each CPU model runs sequentially with three PyTorch threads. The median time covers image preprocessing, inference and conversion to probabilities for 207 patches after one warm-up. It excludes file reads, evaluation grid conversion, scoring and HTTP traffic. Device load can affect timing. The dashboard marks the highest mean IoU because it gives equal weight to all seven classes, including Unknown.

## Local environment

The original .venv pointed to a missing Python installation. The local tests and evaluation used a fresh Python 3.12 environment at `.runtime\audit-env\Scripts\python.exe`. Use that executable in place of `.venv\Scripts\python.exe` for this copy of the project. A clean checkout should use the README installation steps. FastAPI was restarted in this environment with all four model versions available.

The authenticated metrics page passed refresh, model switching, mobile page width and JSON download checks. The exported confusion matrix contained 54,525,952 pixels. Its diagonal reproduced the reported 42.57% accuracy. All five displayed aggregate scores matched the downloaded report.

## Comparison checks on 19 December 2026

Eight Python and five JavaScript tests passed. They cover registration, rejection of blank matches, shared clear pixels, polygon limits, retrying a truncated tile, different image dimensions and excluding transparent borders. Both new routes returned 401 without a bearer token.

The [live satellite check](screenshots/satellite-results.png) used latitude 33.68–33.69 and longitude 73.02–73.03 in Islamabad. With a ten-day search window around 13 October in 2024 and 2025, the selected scenes were S2B_43SCT_20241011_0_L2A and S2A_43SCT_20251013_0_L2A. Chrome displayed 10,287 shared clear pixels, mean NDVI change of −0.030 and downloaded the CSV and PDF. Contains modified Copernicus Sentinel data (2024 and 2025). The threshold describes greenness differences and has not been validated as a land-use classifier.

The [manual check](screenshots/registration.png) used the 1536 × 1024 illustrative river image and a cropped and resized 980 × 641 copy. OpenCV identified 1,379 inliers. The app ran both predictions on the common 953 × 624 crop and exported a three-page report. This controlled test verifies unequal dimensions. It does not establish alignment accuracy on real historical screenshots.
