// All transforms are in pixels of the common preview, about its center.
export const identity = { zoom: 1, angle: 0, x: 0, y: 0 };
export const full = { left: 0, right: 0, top: 0, bottom: 0 };

export function frame(image, crop) {
  const { naturalWidth: w, naturalHeight: h } = image;
  return {
    x: (w * crop.left) / 100,
    y: (h * crop.top) / 100,
    w: (w * (100 - crop.left - crop.right)) / 100,
    h: (h * (100 - crop.top - crop.bottom)) / 100,
  };
}

export function grid(frames) {
  const width = Math.min(...frames.map((f) => f.w)),
    height = Math.min(...frames.map((f) => f.h));
  const scale = Math.min(1, 1600 / Math.max(width, height));
  return [Math.floor(width * scale), Math.floor(height * scale)];
}

// Largest all-valid axis-aligned rectangle, using one histogram per row.
export function overlap(width, height, alpha) {
  const heights = new Int32Array(width + 1);
  const stack = new Int32Array(width + 1);
  let best = { x: 0, y: 0, w: 0, h: 0 };
  for (let y = 0; y < height; y++) {
    let top = -1;
    for (let x = 0; x <= width; x++) {
      if (x < width)
        heights[x] =
          alpha[(y * width + x) * 4 + 3] === 255 ? heights[x] + 1 : 0;
      while (top >= 0 && heights[stack[top]] > heights[x]) {
        const h = heights[stack[top--]],
          start = top >= 0 ? stack[top] + 1 : 0;
        if ((x - start) * h > best.w * best.h)
          best = { x: start, y: y + 1 - h, w: x - start, h };
      }
      stack[++top] = x;
    }
  }
  return best;
}

function canvas(width, height) {
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  return el;
}

export async function prepare(files, crops) {
  const images = await Promise.all(
    files.map(async (file) => {
      if (
        !["image/png", "image/jpeg"].includes(file.type) ||
        !file.size ||
        file.size > 20971520
      )
        throw Error("Use JPEG or PNG files up to 20 MB each.");
      const image = new Image();
      image.src = URL.createObjectURL(file);
      try {
        await image.decode();
      } catch {
        throw Error("Cannot open this image. Select a valid JPEG or PNG.");
      } finally {
        URL.revokeObjectURL(image.src);
      }
      if (image.naturalWidth * image.naturalHeight > 25000000)
        throw Error("Use images up to 25 megapixels.");
      return image;
    }),
  );
  const frames = images.map((img, i) => frame(img, crops[i]));
  const [w, h] = grid(frames);
  if (Math.min(w, h) < 32)
    throw Error("Use a larger crop with at least 32 pixels per side.");
  return images.map((image, i) => {
    const f = frames[i],
      scale = Math.max(w / f.w, h / f.h);
    const out = canvas(w, h),
      ctx = out.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(
      image,
      f.x + (f.w - w / scale) / 2,
      f.y + (f.h - h / scale) / 2,
      w / scale,
      h / scale,
      0,
      0,
      w,
      h,
    );
    return out;
  });
}

export function warp(image, { x, y, zoom, angle }) {
  const { width: w, height: h } = image;
  const out = canvas(w, h),
    ctx = out.getContext("2d");
  ctx.translate(w / 2 + x, h / 2 + y);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.scale(zoom, zoom);
  ctx.drawImage(image, -w / 2, -h / 2);
  const box = overlap(w, h, ctx.getImageData(0, 0, w, h).data);
  return { out, box };
}

export function clip(image, { x, y, w, h }) {
  const out = canvas(w, h);
  out.getContext("2d").drawImage(image, x, y, w, h, 0, 0, w, h);
  return out;
}

export function jpeg(canvas) {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(Error("Could not encode the preview.")),
      "image/jpeg",
      0.96,
    ),
  );
}
