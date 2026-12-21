"""Compare Sentinel-2 L2A reflectance over a common clear polygon on a 10 m grid."""

from base64 import b64encode
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from io import BytesIO
import math
import re
import time

import certifi
import numpy as np
from PIL import Image
from pydantic import BaseModel, Field
import rasterio
from rasterio.features import geometry_mask
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from rasterio.warp import transform_geom
from rasterio.enums import Resampling
from rasterio.errors import RasterioError
import requests
from shapely.geometry import mapping, Polygon, shape

SEARCH = "https://earth-search.aws.element84.com/v1/search"
COG = re.compile(
    r"https://sentinel-cogs\.s3\.us-west-2\.amazonaws\.com/sentinel-s2-l2a-cogs/[a-zA-Z0-9_/]+/(B04|B08|TCI|SCL)\.tif"
)
LIMIT = 1200


class SatelliteRequest(BaseModel):
    points: list[tuple[float, float]] = Field(min_length=3, max_length=300)
    before: date
    after: date
    window: int = Field(default=10, ge=0, le=30)


def study_grid(body):
    if not date(2017, 1, 1) <= body.before < body.after <= date.today():
        raise ValueError("Use two increasing dates from 2017 through today.")
    if any(not (-80 <= lat <= 84 and -180 <= lon <= 180) for lat, lon in body.points):
        raise ValueError("Use a boundary between 80° south and 84° north.")
    parcel = Polygon([(lon, lat) for lat, lon in body.points])
    if (
        not parcel.is_valid
        or parcel.area <= 0
        or parcel.bounds[2] - parcel.bounds[0] > 2
    ):
        raise ValueError("Draw a valid local polygon without crossing the date line.")
    lon, lat = parcel.centroid.coords[0]
    crs = (32600 if lat >= 0 else 32700) + min(60, int((lon + 180) // 6) + 1)
    projected = shape(transform_geom("EPSG:4326", crs, mapping(parcel)))
    x, y, right, top = projected.bounds
    x, top = math.floor(x / 10) * 10, math.ceil(top / 10) * 10
    w, h = math.ceil((right - x) / 10), math.ceil((top - y) / 10)
    if max(w, h) > LIMIT or min(w, h) < 2:
        raise ValueError(
            "Choose a study area between 20 m and 12 km across in both directions."
        )
    transform = from_origin(x, top, 10, 10)
    inside = geometry_mask([mapping(projected)], (h, w), transform, invert=True)
    if inside.sum() < 25:
        raise ValueError(
            "Select a larger polygon containing at least 25 Sentinel-2 pixels."
        )
    return parcel, dict(crs=crs, transform=transform, width=w, height=h), inside


def candidates(parcel, target, days, start, end):
    first = max(start, target - timedelta(days=days))
    last = min(end, target + timedelta(days=days))
    response = requests.get(
        SEARCH,
        params={
            "collections": "sentinel-2-l2a",
            "limit": 100,
            "bbox": ",".join(str(round(v, 6)) for v in parcel.bounds),
            "datetime": f"{first}T00:00:00Z/{last}T23:59:59Z",
        },
        timeout=(6, 20),
    )
    response.raise_for_status()
    found = []
    for item in response.json()["features"]:
        props = item["properties"]
        acquired = date.fromisoformat(props["datetime"][:10])
        if not first <= acquired <= last or not item.get("geometry"):
            continue
        if not shape(item["geometry"]).covers(parcel):
            continue
        if not all(
            COG.fullmatch(item["assets"].get(key, {}).get("href", ""))
            for key in ("visual", "red", "nir", "scl")
        ):
            continue
        cloud = float(props.get("eo:cloud_cover", 100))
        found.append((abs((acquired - target).days) + cloud / 8, item["id"], item))
    return [i for _, _, i in sorted(found)[:4]]


def read_band(item, key, grid):
    # Reopen a truncated TIFF range rather than using a partial band.
    for attempt in range(2):
        try:
            return _read_band(item, key, grid)
        except (RasterioError, OSError):
            if attempt:
                raise
            time.sleep(1)


def _read_band(item, key, grid):
    asset = item["assets"][key]
    url = asset["href"]
    if not COG.fullmatch(url):
        raise ValueError("Unsupported imagery source.")
    with rasterio.Env(
        GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
        GDAL_HTTP_TIMEOUT="45",
        GDAL_HTTP_CONNECTTIMEOUT="8",
        CPL_VSIL_CURL_NON_CACHED="/vsicurl/" + url,
        CURL_CA_BUNDLE=certifi.where(),
    ):
        with rasterio.open(url) as source:
            method = Resampling.nearest if key == "scl" else Resampling.bilinear
            with WarpedVRT(source, **grid, resampling=method, nodata=0) as raster:
                if key == "visual":
                    return raster.read([1, 2, 3]).transpose(1, 2, 0)
                values = raster.read(1)
    if key == "scl":
        return values
    meta = asset.get("raster:bands", [{}])[0]
    offset = (
        0
        if item["properties"].get("earthsearch:boa_offset_applied")
        else meta.get("offset", 0)
    )
    result = values.astype("float32") * meta.get("scale", 0.0001) + offset
    result[values == 0] = np.nan
    return result


def choose(items, grid, inside):
    for item in items:
        clear = inside & np.isin(read_band(item, "scl", grid), [4, 5, 6])
        if clear.sum() >= 0.7 * inside.sum():
            return item, clear
    raise ValueError(
        "No scene with at least 70% usable coverage for one date. Try a wider date window, different dates or a smaller boundary."
    )


def png(array):
    buffer = BytesIO()
    Image.fromarray(array).save(buffer, format="PNG")
    return "data:image/png;base64," + b64encode(buffer.getvalue()).decode("ascii")


def summarize(inside, scenes):
    valid = inside.copy()
    for scene in scenes:
        valid &= scene["clear"] & np.isfinite(scene["index"])
    count = int(valid.sum())
    if count < 20 or count < inside.sum() * 0.6:
        raise ValueError(
            "Too little clear overlap. Choose other dates or a wider window."
        )
    difference = scenes[1]["index"] - scenes[0]["index"]
    threshold = 0.15
    gain = valid & (difference >= threshold)
    loss = valid & (difference <= -threshold)
    mask = np.zeros((*inside.shape, 4), dtype=np.uint8)
    mask[inside] = [113, 119, 123, 255]
    mask[valid] = [32, 53, 56, 255]
    mask[gain] = [153, 224, 107, 255]
    mask[loss] = [255, 150, 87, 255]
    output = []
    for scene in scenes:
        rgb = scene["rgb"].copy()
        rgb[~valid] = [113, 119, 123]
        output.append(
            dict(
                id=scene["id"],
                date=scene["date"],
                mean=float(scene["index"][valid].mean()),
                image=png(np.dstack((rgb, inside.astype("uint8") * 255))),
            )
        )
    return dict(
        scenes=output,
        pixels=count,
        total=int(inside.sum()),
        threshold=threshold,
        gain=int(gain.sum()),
        loss=int(loss.sum()),
        mask=png(mask),
        mean_change=float(difference[valid].mean()),
    )


def compare(body):
    parcel, grid, inside = study_grid(body)
    midpoint = body.before + (body.after - body.before) // 2

    def retrieve(target, start, end):
        items = candidates(parcel, target, body.window, start, end)
        item, clear = choose(items, grid, inside)
        # The dates already run concurrently. Limit each to one stream on slow connections.
        rgb, red, nir = (read_band(item, k, grid) for k in ["visual", "red", "nir"])
        with np.errstate(invalid="ignore", divide="ignore"):
            index = (nir - red) / (nir + red)
        index[(red < 0) | (nir < 0)] = np.nan
        return dict(
            id=item["id"],
            date=item["properties"]["datetime"][:10],
            rgb=rgb,
            index=index,
            clear=clear,
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        earlier = pool.submit(retrieve, body.before, date(2017, 1, 1), midpoint)
        later = pool.submit(
            retrieve, body.after, midpoint + timedelta(days=1), date.today()
        )
        return summarize(inside, [earlier.result(), later.result()])
