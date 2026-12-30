# /// script
# requires-python = ">=3.15"
# dependencies = ["numpy==2.5.4", "Pillow==13.0.0", "scipy"]
# ///
"""Larger copies of three printed line maps, for a large view: replacements/<image>-sharp.jpg.

The book prints them at about 700 px, black lines on white, and no better scan was found (pd-sources/REPORT.md). Each is
enlarged, the pixel steps are smoothed, and a soft threshold puts every point back to ink or paper. No line is drawn or removed by hand.
Usage: uv run scripts/sharpen_line_art.py EXTRACTED_IMAGES_DIR   (the printed images, before any replacement)
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

OUT = Path(__file__).resolve().parents[1] / "replacements"
for name, scale in (("p040-x169.jpeg", 2.5), ("p042-x177.png", 2.5), ("p045-x189.png", 2.25)):
    page = Image.open(Path(sys.argv[1]) / name).convert("L")
    big = page.resize((round(page.width * scale), round(page.height * scale)), Image.BICUBIC)
    grey = gaussian_filter(np.asarray(big, float), 0.85)
    low, high = np.percentile(grey, 1), np.percentile(grey, 60)
    ink = 1 / (1 + np.exp(-((grey - low) / (high - low) - 0.56) * 11))
    ink = (ink - ink.min()) / (ink.max() - ink.min())
    Image.fromarray((ink * 255).astype("uint8")).save(OUT / f"{Path(name).stem}-sharp.jpg", quality=82, optimize=True)
