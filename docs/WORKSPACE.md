# Using the analysis workspace

The home page lets visitors drag a divider over the illustrative river scene and change the assumed footprint. The preview uses a saved U-Net ResNet-50 prediction of that exact image. Its three example classes cover only part of the scene.

After signing in, open **Overview** for account-specific totals, recent studies, seven days of activity and a project filter. Mean coverage weights every run equally, including repeated images. Inspect a recent run to open its saved imagery and PDF controls.

## Analyze an image and save results

![Two models compared on the sample image](screenshots/workspace-comparison.png)

Upload a JPEG or PNG, or use the illustrative sample, and run one model or compare two models on the same scene. The viewer supports the original, mask, adjustable overlay, and a swipe view. The comparison reports class share differences in percentage points and pixel agreement on the smaller mask grid using nearest-neighbor resampling. Agreement measures how often the two predictions match.

For class areas, enter the surveyed footprint of the full scene in hectares below the viewer. Export area CSV includes the footprint and estimated hectares per class for each model. This assumes equal ground area per pixel and a valid image across the entire frame. Cropped or padded tiles require the corresponding valid footprint. Enter the area again when reopening history. The app does not infer scale from JPEG or PNG metadata.

Analyze from a project or select it before running to group the resulting records. History supports filename search, model and project filters, saved image previews, and CSV export. Mask and overlay downloads are PNGs. Deleting a project keeps its prediction records in history.

## Map and study area

1. Open **Map** and find a city or enter decimal coordinates in latitude, longitude order. Click consecutive corners or type each coordinate pair. Drag markers to adjust the shape.
2. Review the estimated area in hectares, acres and square kilometres. Export GeoJSON to keep the polygon. The exported ring follows GeoJSON longitude, latitude order. Turf computes the spherical area. Avoid crossing the international date line or drawing self-intersections.
3. Choose a project and select **Use area in this tab**. Open Analyze image or Compare dates from the map. The boundary and location are temporary tab data, cleared on sign-out. Predictions are saved to the chosen project.
4. **Compare dates** opens the satellite workflow for this polygon. For uploaded JPEG or PNG files, choose **Use matching map area** only when the final analyzed crop covers the entire footprint with equal-area pixels. The polygon does not georeference uploaded screenshots.

Online street tiles come from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). The browser requests tiles for the current map view. The app does not prefetch offline map packs. With local services running, coordinate entry, measurement and city search work without internet. The local city list in `frontend/public/cities.json` is adapted from [GeoNames cities15000](https://download.geonames.org/export/dump/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It contains 34,296 ASCII city names, country codes and coordinates ordered by population. It is a city index, so use coordinates for individual addresses or small villages.

## Comparing dates and generating reports

Update existing installations with `python -m pip install -r backend/requirements.txt` in the active Python environment and restart FastAPI. The two comparison modes use different measurements.

**Satellite from map** requires internet and a boundary saved in the same tab. Pick two dates from 2017 onward and a search window. The authenticated `POST /compare/satellite` endpoint sends the bounding box and date ranges to [Earth Search](https://earth-search.aws.element84.com/v1/) and reads portions of public [Sentinel-2 Level-2A imagery](https://registry.opendata.aws/sentinel-2/) without an API key. Reports contain modified Copernicus Sentinel data. Select an area spanning at most 12 km in each direction with at least 25 grid cells. The search considers up to four candidates per date ranked by proximity and scene cloudiness. A single scene must cover the polygon on each date. The two date windows are separated at the midpoint. The report records the actual acquisitions.

The server projects both scenes onto a shared 10 m UTM grid and keeps pixel centers inside the boundary. The 20 m scene classification mask retains vegetation, non-vegetated land and water and excludes clouds, shadows, snow and ambiguous pixels. Each date needs 70% usable coverage. Common valid coverage must be at least 60% and 20 pixels. NDVI is (near infrared minus red) divided by (near infrared plus red). Green and orange indicate increases and decreases of at least 0.15 respectively. This threshold is a heuristic for greenness. Season, weather and residual cloud can affect it. Download the PDF, CSV or PNG before leaving. These observations are separate from AI prediction history.

**Upload images** accepts different JPEG or PNG sizes. Use overhead views of the same place and trim toolbars with **Trim screenshot edges**. The browser scales and center-crops previews without stretching them, up to 1,600 pixels per side. The authenticated `POST /compare/align` endpoint uses OpenCV SIFT feature matches and RANSAC to estimate translation, rotation and uniform scale. The previews go to your FastAPI server. A weak match falls back to a centered preview. Drag the later image or use the sliders and check landmarks by adjusting opacity. Tilt, terrain parallax and major viewpoint changes may prevent a reliable match.

Confirm the outlined area before clicking **Detect changes**. Only the largest fully shared rectangular crop is submitted for each prediction. Both use the same checkpoint. Pink marks pixels whose predicted class differs. Percentage points describe net differences in class share. Each aligned crop is saved separately in History with a dated filename. Download the combined report before leaving.

**Download PDF** creates a report locally in the browser with images, class shares, observations, checkpoint and optional area estimates. The comparison report adds an overview and change mask. The observations use fixed rules, including a review reminder below 70% mean confidence. The threshold is a display heuristic. Confidence is not an accuracy measurement.

## Sample image credit

The built-in ImageGen tool produced `frontend/public/river-valley.jpg` for the landing page and sample upload. Generation prompt:

> Use case: photorealistic-natural. Asset type: geospatial analysis website hero and illustrative test image. Generate a convincing true-color, straight-down satellite orthophoto of a meandering dark teal river crossing a green and ochre agricultural floodplain. Irregular patchwork farm fields, thick deep green riparian woodland, a small textured rural settlement and roads near the right edge. Clear midday, crisp high-resolution land texture, restrained colors, entirely top-down, landscape 3:2 framing. River moves across center from upper left toward lower right. Fill frame with the ground, no sky, no perspective tilt, no typography, no interface, no graphic overlay, no labels, no border, no watermark.
