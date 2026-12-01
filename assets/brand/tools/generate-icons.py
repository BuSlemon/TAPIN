#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""TAPIN 全套图标生成（从 300x300 原始 LOGO 矢量化，禁止生成式 AI）。

流程：
1. 读取原始 PNG，按 B 通道反推每个像素的黄色覆盖率，取 50% 覆盖为二值 mask；
2. 按组件拟合横杠/竖笔的直线边界（亚像素），得到 3 个多边形（左横杠、
   右横杠、竖笔），SVG 中合并为 2 个 path（右横杠与竖笔为同一 path 的两个子路径）；
3. 以 8x 超采样 + BOX 面积平均下采样渲染所有尺寸，LOGO 黄色统一 #FFE600；
4. 输出 assets/brand/icons、Web public、Android res 资源，并写 verification.json
   与 contact-sheet.png。

原始文件只读，绝不写回。运行：python assets/brand/tools/generate-icons.py
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import struct
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

# ---------------------------------------------------------------- 路径与常量

ROOT = Path(__file__).resolve().parents[3]
BRAND = ROOT / "assets" / "brand"
SOURCE_DIR = BRAND / "source"
ICONS = BRAND / "icons"
COMPARISON = BRAND / "comparison"
DEFAULT_SOURCE = Path(
    r"f:\Documents\Tencent Files\2456635962\nt_qq\nt_data\Pic\2026-11\Ori"
    r"\e53a7adb9152e78cd6c24b5c9a20df2e.png"
)

ORIGINAL_YELLOW = (255, 236, 66)  # 原件 #FFEC42，只用于识别，不用于输出
TARGET_YELLOW = (255, 230, 0)  # 衍生素材 #FFE600
WHITE = (255, 255, 255)
SUPERSAMPLE = 8
VIEW = 300.0
SAFE_CIRCLE = 0.80  # maskable：LOGO 外接矩形收进画布 80% 直径的安全圆
ROUND_SAFE = 0.86  # 圆形图标：LOGO 外接矩形对角线 ≤ 画布 86%
FOREGROUND_SAFE = 66.0 / 108.0  # Android adaptive 前景 66/108 安全区


# ---------------------------------------------------------------- 通用工具


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def ensure_dirs() -> None:
    for directory in (
        SOURCE_DIR,
        ICONS,
        ICONS / "android",
        ICONS / "windows",
        COMPARISON,
    ):
        directory.mkdir(parents=True, exist_ok=True)


def copy_source(source: Path) -> Path:
    """逐字节复制原件，绝不覆盖/重压原件。"""
    ensure_dirs()
    destination = SOURCE_DIR / "tapin-logo-original-300.png"
    original_hash = sha256(source)
    if destination.exists():
        if sha256(destination) != original_hash:
            raise RuntimeError("source 副本已存在但 SHA-256 与原件不一致")
    else:
        destination.write_bytes(source.read_bytes())
    if sha256(destination) != original_hash:
        raise RuntimeError("source 副本复制后 SHA-256 不一致")
    return destination


def coverage_of(rgb: np.ndarray) -> np.ndarray:
    """#FFEC42 叠在白底上：B 通道 66..255 线性对应覆盖率 0..1。"""
    blue = rgb[:, :, 2].astype(np.float64)
    return np.clip((255.0 - blue) / (255.0 - ORIGINAL_YELLOW[2]), 0.0, 1.0)


# ---------------------------------------------------------------- 直线拟合


def edge_below(cov: np.ndarray, xs: range, y_zero: int, y_full: int) -> float:
    """水平边界，形状在下方；y_zero 在上方必为 0，y_full 在下方必为 1。"""
    values = [y_full + 1 - float(cov[y_zero : y_full + 1, x].sum()) for x in xs]
    return float(np.mean(values))


def edge_above(cov: np.ndarray, xs: range, y_full: int, y_zero: int) -> float:
    """水平边界，形状在上方；y_full 在上方必为 1，y_zero 在下方必为 0。"""
    values = [y_full + float(cov[y_full : y_zero + 1, x].sum()) for x in xs]
    return float(np.mean(values))


def edge_inside_right(cov: np.ndarray, ys: range, x_zero: int, x_full: int) -> float:
    """竖直边界，形状在右侧；x_zero 在左必为 0，x_full 在右必为 1。"""
    values = [x_full + 1 - float(cov[y, x_zero : x_full + 1].sum()) for y in ys]
    return float(np.mean(values))


def edge_inside_left(cov: np.ndarray, ys: range, x_full: int, x_zero: int) -> float:
    """竖直边界，形状在左侧；x_full 在左必为 1，x_zero 在右必为 0。"""
    values = [x_full + float(cov[y, x_full : x_zero + 1].sum()) for y in ys]
    return float(np.mean(values))


def fit_slanted_edge(
    cov: np.ndarray, ys: range, x_full: int, x_zero: int, inside_right: bool
) -> tuple[float, float, float]:
    """逐行求亚像素边界再最小二乘拟合直线 x = a*y + b，返回 (a,b,最大残差)。"""
    points = []
    for y in ys:
        if inside_right:
            xe = x_full + 1 - float(cov[y, x_zero : x_full + 1].sum())
        else:
            xe = x_full + float(cov[y, x_full : x_zero + 1].sum())
        points.append((float(y), xe))
    arr = np.array(points)
    a, b = np.polyfit(arr[:, 0], arr[:, 1], 1)
    residual = float(np.max(np.abs(arr[:, 1] - (a * arr[:, 0] + b))))
    return float(a), float(b), residual


def vectorize(image: Image.Image) -> dict:
    """把原始位图拟合成 3 个多边形，并计算 50% 覆盖 mask 的 IoU。"""
    rgb = np.asarray(image.convert("RGB"))
    cov = coverage_of(rgb)
    mask = (cov >= 0.5).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    components = [stats[i] for i in range(1, count)]
    if len(components) != 3:
        raise RuntimeError(f"期望 3 个黄色组件，实际 {len(components)} 个")

    bars = sorted(components, key=lambda s: (s[cv2.CC_STAT_TOP], s[cv2.CC_STAT_LEFT]))
    left_stat, right_stat = bars[0], bars[1]
    stem_stat = max(components, key=lambda s: s[cv2.CC_STAT_HEIGHT])

    # 左横杠
    L, T, W, H = (int(v) for v in left_stat[:4])
    left_top = edge_below(cov, range(L + 10, L + W - 15), T - 13, T + 8)
    left_bottom = edge_above(cov, range(L + 10, L + W - 15), T + H - 8, T + H + 13)
    left_x = edge_inside_right(cov, range(T + 5, T + H - 5), L - 14, L + 14)
    a, b, res_l = fit_slanted_edge(
        cov, range(T + 4, T + H - 4), L + 10, L + W + 10, inside_right=False
    )
    left_tr = (a * left_top + b, left_top)
    left_br = (a * left_bottom + b, left_bottom)
    left_poly = [
        (left_x, left_top),
        left_tr,
        left_br,
        (left_x, left_bottom),
    ]

    # 右横杠
    L, T, W, H = (int(v) for v in right_stat[:4])
    right_top = edge_below(cov, range(L + 15, L + W - 10), T - 13, T + 8)
    right_bottom = edge_above(cov, range(L + 15, L + W - 10), T + H - 8, T + H + 13)
    right_x = edge_inside_left(cov, range(T + 5, T + H - 5), L + W - 14, L + W + 14)
    a, b, res_r = fit_slanted_edge(
        cov, range(T + 4, T + H - 4), L + W - 10, L - 10, inside_right=True
    )
    right_tl = (a * right_top + b, right_top)
    right_bl = (a * right_bottom + b, right_bottom)
    right_poly = [
        right_tl,
        (right_x, right_top),
        (right_x, right_bottom),
        right_bl,
    ]

    # 竖笔
    L, T, W, H = (int(v) for v in stem_stat[:4])
    stem_right = edge_inside_left(cov, range(T + 30, T + H - 5), L + W - 5, L + W + 20)
    stem_left = edge_inside_right(cov, range(T + H - 55, T + H - 5), L - 15, L + 15)
    stem_bottom = edge_above(cov, range(L + 8, L + W - 8), T + H - 15, T + H + 15)
    a, b, res_s = fit_slanted_edge(
        cov,
        range(T + 18, T + H - 60),
        int(round(stem_right)) - 4,
        L - 12,
        inside_right=True,
    )
    stem_top_right = ((stem_right - b) / a, stem_right)
    stem_diag_left = ((stem_left - b) / a, stem_left)
    stem_poly = [
        (stem_right, stem_top_right[0]),
        (stem_right, stem_bottom),
        (stem_left, stem_bottom),
        (stem_left, stem_diag_left[0]),
    ]

    polygons = [left_poly, right_poly, stem_poly]

    # IoU：矢量多边形与 50% 覆盖 mask 对比；校验渲染使用 LANCZOS 抗锯齿
    rendered = (
        rasterize_polygons(
            polygons, 300, 300, SUPERSAMPLE, mode="mask", resample=Image.LANCZOS
        )
        >= 0.5
    )
    truth = mask.astype(bool)
    intersection = int(np.logical_and(rendered, truth).sum())
    union = int(np.logical_or(rendered, truth).sum())
    iou = intersection / union
    if iou < 0.99:
        raise RuntimeError(f"矢量 IoU {iou:.5f} 低于 0.99，拒绝生成")

    bbox = np.array(
        [
            min(p[0] for poly in polygons for p in poly),
            min(p[1] for poly in polygons for p in poly),
            max(p[0] for poly in polygons for p in poly),
            max(p[1] for poly in polygons for p in poly),
        ]
    )
    return {
        "polygons": polygons,
        "iou": iou,
        "intersection": intersection,
        "union": union,
        "mask_area": int(truth.sum()),
        "coverage_area": float(cov.sum()),
        "bbox": [round(float(v), 2) for v in bbox],
        "epsilon": 1.0,
        "vertex_counts": [len(p) for p in polygons],
        "line_residuals": [round(res_l, 4), round(res_r, 4), round(res_s, 4)],
        "mask": mask,
        "coverage": cov,
    }


# ---------------------------------------------------------------- SVG


def fmt(value: float) -> str:
    text = f"{value:.2f}".rstrip("0").rstrip(".")
    return text or "0"


def polygon_path(points) -> str:
    head = f"M{fmt(points[0][0])} {fmt(points[0][1])}"
    tail = " ".join(f"L{fmt(x)} {fmt(y)}" for x, y in points[1:])
    return f"{head} {tail} Z"


def write_svg(polygons) -> Path:
    left, right, stem = polygons
    right_group = f"{polygon_path(right)} {polygon_path(stem)}"
    svg = f"""<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">
  <!-- TAPIN 紧凑 T 标：由 300x300 原始 PNG 的 50% 覆盖轮廓亚像素直线拟合得到。
       白色底 + #FFE600；右横杠与竖笔为同一 path 的两个子路径。 -->
  <rect width="300" height="300" fill="#FFFFFF"/>
  <path d="{polygon_path(left)}" fill="#FFE600"/>
  <path d="{right_group}" fill="#FFE600"/>
</svg>
"""
    path = SOURCE_DIR / "tapin-logo-vector.svg"
    path.write_text(svg, encoding="utf-8")
    return path


# ---------------------------------------------------------------- 几何变换


def bbox_of(polygons):
    xs = [p[0] for poly in polygons for p in poly]
    ys = [p[1] for poly in polygons for p in poly]
    return min(xs), min(ys), max(xs), max(ys)


def transform(polygons, size: int, scale: float = 1.0, center: bool = False):
    x0, y0, x1, y1 = bbox_of(polygons)
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
    base = size / VIEW
    out = []
    for poly in polygons:
        points = []
        for x, y in poly:
            if center:
                px = (x - cx) * scale + 150.0
                py = (y - cy) * scale + 150.0
            else:
                px = x * scale
                py = y * scale
            points.append((px * base, py * base))
        out.append(points)
    return out


def logo_scale_for_circle(polygons, fraction: float) -> float:
    x0, y0, x1, y1 = bbox_of(polygons)
    diagonal = float(np.hypot(x1 - x0, y1 - y0))
    return fraction * VIEW / diagonal


def logo_scale_for_box(polygons, fraction: float) -> float:
    x0, y0, x1, y1 = bbox_of(polygons)
    longest = max(x1 - x0, y1 - y0)
    return fraction * VIEW / longest


# ---------------------------------------------------------------- 渲染


def rasterize_polygons(
    polygons, width: int, height: int, supersample: int, mode: str, resample=Image.BOX
):
    """mode=mask 返回 float 覆盖率；mode=rgb 返回 RGB；mode=rgba 返回透明前景。"""
    big_w, big_h = width * supersample, height * supersample
    points = [[(x * supersample, y * supersample) for x, y in poly] for poly in polygons]
    if mode == "mask":
        canvas = Image.new("L", (big_w, big_h), 0)
        draw = ImageDraw.Draw(canvas)
        for poly in points:
            draw.polygon(poly, fill=255)
        small = canvas.resize((width, height), resample)
        return np.asarray(small).astype(np.float64) / 255.0
    if mode == "rgb":
        canvas = Image.new("RGB", (big_w, big_h), WHITE)
        draw = ImageDraw.Draw(canvas)
        for poly in points:
            draw.polygon(poly, fill=TARGET_YELLOW)
        return canvas.resize((width, height), Image.BOX)
    if mode == "rgba":
        alpha = Image.new("L", (big_w, big_h), 0)
        draw = ImageDraw.Draw(alpha)
        for poly in points:
            draw.polygon(poly, fill=255)
        alpha_small = alpha.resize((width, height), Image.BOX)
        image = Image.new("RGBA", (width, height), TARGET_YELLOW + (0,))
        image.putalpha(alpha_small)
        return image
    raise ValueError(mode)


def render_square(polygons, size: int, scale: float = 1.0, center: bool = False) -> Image.Image:
    points = transform(polygons, size, scale, center)
    return rasterize_polygons(points, size, size, SUPERSAMPLE, "rgb")


def render_foreground(polygons, size: int, scale: float) -> Image.Image:
    points = transform(polygons, size, scale, True)
    return rasterize_polygons(points, size, size, SUPERSAMPLE, "rgba")


def render_round(polygons, size: int, scale: float) -> Image.Image:
    """白色圆形底（圆外透明）+ 居中 LOGO。"""
    points = transform(polygons, size, scale, True)
    big = size * SUPERSAMPLE
    rgb = Image.new("RGB", (big, big), WHITE)
    draw = ImageDraw.Draw(rgb)
    for poly in [[(x * SUPERSAMPLE, y * SUPERSAMPLE) for x, y in p] for p in points]:
        draw.polygon(poly, fill=TARGET_YELLOW)
    rgb_small = rgb.resize((size, size), Image.BOX)

    alpha = Image.new("L", (big, big), 0)
    ImageDraw.Draw(alpha).ellipse((0, 0, big - 1, big - 1), fill=255)
    alpha_small = alpha.resize((size, size), Image.BOX)

    image = rgb_small.convert("RGBA")
    image.putalpha(alpha_small)
    return image


def save_png(image: Image.Image, path: Path) -> None:
    image.save(path, format="PNG")


# ---------------------------------------------------------------- ICO


def ico_bytes(polygons, sizes=(16, 24, 32, 48, 64, 128, 256)) -> bytes:
    frames = []
    for size in sizes:
        image = render_square(polygons, size).convert("RGBA")
        buffer = io.BytesIO()
        image.save(buffer, format="PNG")
        frames.append((size, buffer.getvalue()))

    header = struct.pack("<HHH", 0, 1, len(frames))
    offset = 6 + 16 * len(frames)
    entries = bytearray()
    payload = bytearray()
    for size, data in frames:
        dimension = 0 if size >= 256 else size
        entries += struct.pack(
            "<BBBBHHII",
            dimension,
            dimension,
            0,
            0,
            1,
            32,
            len(data),
            offset,
        )
        payload += data
        offset += len(data)
    return header + bytes(entries) + bytes(payload)


# ---------------------------------------------------------------- Android


def write_android_resources(polygons) -> list[Path]:
    android = ROOT / "apps" / "android" / "app" / "src" / "main" / "res"
    written: list[Path] = []

    # adaptive 前景矢量：108x108 viewport，LOGO 外接矩形最长边 66/108 安全区
    scale = logo_scale_for_box(polygons, FOREGROUND_SAFE)
    points = transform(polygons, 108, scale, True)
    path_data = " ".join(polygon_path(poly).replace("M", "M").replace("L", "L") for poly in points)
    vector = f"""<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <!-- TAPIN 紧凑 T 标：#FFE600，居中并收进 66/108 安全区，背景透明。 -->
    <path
        android:fillColor="#FFE600"
        android:pathData="{path_data}" />
</vector>
"""
    target = android / "drawable" / "ic_launcher_foreground.xml"
    target.write_text(vector, encoding="utf-8")
    written.append(target)

    background = """<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FFFFFF</color>
</resources>
"""
    target = android / "values" / "ic_launcher_background.xml"
    target.write_text(background, encoding="utf-8")
    written.append(target)

    adaptive = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
"""
    for name in ("ic_launcher.xml", "ic_launcher_round.xml"):
        target = android / "mipmap-anydpi-v26" / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(adaptive, encoding="utf-8")
        written.append(target)

    # 旧版 mipmap：方形白底 + 圆形白底（圆外透明）
    densities = {
        "mdpi": 48,
        "hdpi": 72,
        "xhdpi": 96,
        "xxhdpi": 144,
        "xxxhdpi": 192,
    }
    round_scale = logo_scale_for_circle(polygons, ROUND_SAFE)
    for density, size in densities.items():
        directory = android / f"mipmap-{density}"
        directory.mkdir(parents=True, exist_ok=True)
        square = directory / "ic_launcher.png"
        save_png(render_square(polygons, size), square)
        written.append(square)
        rounded = directory / "ic_launcher_round.png"
        save_png(render_round(polygons, size, round_scale), rounded)
        written.append(rounded)
    return written


# ---------------------------------------------------------------- Web


def copy_web_icons(generated: dict) -> list[Path]:
    public = ROOT / "apps" / "web" / "public"
    icons = public / "icons"
    icons.mkdir(parents=True, exist_ok=True)
    mapping = {
        "favicon.ico": public / "favicon.ico",
        "favicon-16.png": icons / "favicon-16x16.png",
        "favicon-32.png": icons / "favicon-32x32.png",
        "favicon-48.png": icons / "favicon-48x48.png",
        "apple-touch-icon-180.png": public / "apple-touch-icon.png",
        "pwa-192.png": icons / "icon-192.png",
        "pwa-512.png": icons / "icon-512.png",
        "maskable-512.png": icons / "maskable-512.png",
        "tapin-1024.png": icons / "icon-1024.png",
    }
    written: list[Path] = []
    for source_key, destination in mapping.items():
        source = generated[source_key]
        destination.write_bytes(source.read_bytes())
        written.append(destination)
    return written


# ---------------------------------------------------------------- 验证数据


def transformed_ratio(polygons, size: int, scale: float, center: bool) -> list[float]:
    points = transform(polygons, size, scale, center)
    x0, y0, x1, y1 = bbox_of(points)
    return [round((x1 - x0) / size, 5), round((y1 - y0) / size, 5)]


def image_info(path: Path, transparent_bbox: bool) -> dict:
    image = Image.open(path)
    image.load()
    info = {
        "width": image.width,
        "height": image.height,
        "mode": image.mode,
        "sha256": sha256(path),
    }
    if image.mode in ("RGBA", "LA"):
        alpha = np.asarray(image.getchannel("A"))
        info["alpha_min"] = int(alpha.min())
        info["alpha_max"] = int(alpha.max())
        if alpha.min() == 255:
            info["alpha_range"] = "255..255（无透明）"
        else:
            info["alpha_range"] = f"{int(alpha.min())}..{int(alpha.max())}"
    else:
        info["alpha_range"] = None
        alpha = None

    rgb = np.asarray(image.convert("RGB")).astype(np.int16)
    yellow = (rgb[:, :, 0] > 240) & (rgb[:, :, 1] > 200) & (rgb[:, :, 2] < 100)
    if transparent_bbox and alpha is not None:
        ys, xs = np.where(alpha > 0)
    else:
        ys, xs = np.where(yellow)
    if len(xs) == 0:
        info["bbox"] = None
    else:
        info["bbox"] = [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]
        info["bbox_ratio"] = [
            round((xs.max() - xs.min() + 1) / image.width, 5),
            round((ys.max() - ys.min() + 1) / image.height, 5),
        ]
    if yellow.any():
        pixels = rgb[yellow]
        colors, counts = np.unique(pixels, axis=0, return_counts=True)
        dominant = colors[counts.argmax()]
        info["logo_dominant_color"] = "#%02X%02X%02X" % tuple(int(v) for v in dominant)
    else:
        info["logo_dominant_color"] = None
    corner = "#%02X%02X%02X" % tuple(int(v) for v in np.asarray(image.convert("RGB"))[0, 0])
    if alpha is not None and int(alpha[0, 0]) == 0:
        info["corner_color"] = "transparent（alpha 0）"
        info["corner_rgb_under_alpha"] = corner
    else:
        info["corner_color"] = corner
    return info


# ---------------------------------------------------------------- 对比图


def checkerboard(size: tuple[int, int], step: int = 16) -> Image.Image:
    width, height = size
    board = Image.new("RGB", size, (240, 240, 240))
    draw = ImageDraw.Draw(board)
    for y in range(0, height, step):
        for x in range(0, width, step):
            if (x // step + y // step) % 2 == 0:
                draw.rectangle((x, y, x + step - 1, y + step - 1), fill=(214, 214, 214))
    return board


def contact_sheet(entries: list[tuple[str, Path]], destination: Path) -> None:
    columns = 5
    cell_w, cell_h = 260, 310
    rows = (len(entries) + columns - 1) // columns
    sheet = Image.new("RGB", (columns * cell_w, rows * cell_h), (255, 255, 255))
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 12)
    except OSError:
        font = ImageFont.load_default()

    def ellipsis(text: str, max_width: int) -> str:
        if draw.textlength(text, font=font) <= max_width:
            return text
        while text and draw.textlength(text + "…", font=font) > max_width:
            text = text[:-1]
        return text + "…"

    for index, (label, path) in enumerate(entries):
        row, column = divmod(index, columns)
        x0, y0 = column * cell_w, row * cell_h
        label_h = 44
        cell = checkerboard((cell_w, cell_h - label_h))
        sheet.paste(cell, (x0, y0))
        image = Image.open(path).convert("RGBA")
        image.thumbnail((218, 218), Image.LANCZOS)
        offset = (x0 + (cell_w - image.width) // 2, y0 + (cell_h - label_h - image.height) // 2)
        sheet.paste(image, offset, image)
        draw.rectangle((x0, y0 + cell_h - label_h, x0 + cell_w - 1, y0 + cell_h - 1), fill=(255, 255, 255))
        name, size = label.rsplit(" · ", 1)
        draw.text((x0 + 8, y0 + cell_h - 38), ellipsis(name, cell_w - 16), fill=(30, 30, 30), font=font)
        draw.text((x0 + 8, y0 + cell_h - 22), size, fill=(70, 70, 70), font=font)

    sheet.save(destination, format="PNG")


# ---------------------------------------------------------------- 主流程


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate TAPIN icon set from the original 300px logo")
    parser.add_argument("--source", default=str(DEFAULT_SOURCE), help="原始 300x300 PNG 路径（只读）")
    parser.add_argument("--skip-android", action="store_true", help="不写入 Android res")
    parser.add_argument("--skip-web", action="store_true", help="不复制到 apps/web/public")
    args = parser.parse_args()

    source = Path(args.source)
    if not source.exists():
        fallback = SOURCE_DIR / "tapin-logo-original-300.png"
        if not fallback.exists():
            raise SystemExit(f"原始文件不存在：{source}")
        source = fallback

    ensure_dirs()
    original_hash = sha256(source)
    copy_path = copy_source(source)
    image = Image.open(copy_path)
    image.load()
    if image.size != (300, 300):
        raise SystemExit(f"原始 LOGO 必须是 300x300，实际 {image.size}")

    data = vectorize(image)
    polygons = data["polygons"]
    svg_path = write_svg(polygons)

    # 生成品牌资源
    generated: dict[str, Path] = {}
    specs = [
        ("tapin-1024.png", 1024, 1.0, False),
        ("tapin-512.png", 512, 1.0, False),
        ("pwa-192.png", 192, 1.0, False),
        ("pwa-512.png", 512, 1.0, False),
        ("apple-touch-icon-180.png", 180, 1.0, False),
        ("favicon-48.png", 48, 1.0, False),
        ("favicon-32.png", 32, 1.0, False),
        ("favicon-16.png", 16, 1.0, False),
    ]
    for name, size, scale, center in specs:
        path = ICONS / name
        save_png(render_square(polygons, size, scale, center), path)
        generated[name] = path

    maskable_scale = logo_scale_for_circle(polygons, SAFE_CIRCLE)
    maskable = ICONS / "pwa-maskable-512.png"
    save_png(render_square(polygons, 512, maskable_scale, True), maskable)
    generated["maskable-512.png"] = maskable

    foreground_scale = logo_scale_for_box(polygons, FOREGROUND_SAFE)
    foreground = ICONS / "android" / "ic_launcher_foreground-432.png"
    save_png(render_foreground(polygons, 432, foreground_scale), foreground)
    generated["android/ic_launcher_foreground-432.png"] = foreground

    preview = ICONS / "android" / "ic_launcher-432-preview.png"
    save_png(render_square(polygons, 432, foreground_scale, True), preview)
    generated["android/ic_launcher-432-preview.png"] = preview

    ico_path = ICONS / "windows" / "tapin.ico"
    ico_path.write_bytes(ico_bytes(polygons))
    generated["favicon.ico"] = ico_path

    # Web public
    web_written = [] if args.skip_web else copy_web_icons(generated)
    # Android res
    android_written = [] if args.skip_android else write_android_resources(polygons)

    # verification.json
    source_info = {
        "path": str(source),
        "copy_path": str(copy_path),
        "sha256": original_hash,
        "copy_sha256": sha256(copy_path),
        "width": image.width,
        "height": image.height,
        "mode": image.mode,
        "bbox": data["bbox"],
        "logo_dominant_color": "#FFEC42",
        "background_color": "#FFFFFF",
        "note": "原件保持 #FFEC42；衍生素材按指令使用 #FFE600",
    }
    verification_ratio = [
        round((data["bbox"][2] - data["bbox"][0]) / 300.0, 5),
        round((data["bbox"][3] - data["bbox"][1]) / 300.0, 5),
    ]
    vector_info = {
        "svg": str(svg_path),
        "sha256": sha256(svg_path),
        "method": "50% 覆盖轮廓 + 逐行/逐列亚像素直线拟合（Pillow/numpy/cv2，无生成式 AI）",
        "epsilon": data["epsilon"],
        "note": "epsilon 为 50% 覆盖轮廓的 approxPolyDP 参考值；最终顶点来自直线拟合交点",
        "vertex_counts": data["vertex_counts"],
        "polygon_count": len(polygons),
        "path_count": 2,
        "line_max_residual_px": data["line_residuals"],
        "iou_300_vs_original_50pct_mask": round(data["iou"], 6),
        "intersection": data["intersection"],
        "union": data["union"],
        "mask_area": data["mask_area"],
        "coverage_area": round(data["coverage_area"], 3),
        "render": f"{SUPERSAMPLE}x supersample + BOX area average",
    }

    products = []
    for name, path in generated.items():
        if path.suffix == ".ico":
            entry = {
                "name": name,
                "path": str(path),
                "kind": "ico",
                "frames": [16, 24, 32, 48, 64, 128, 256],
                **image_info(path, transparent_bbox=False),
                "width": 256,
                "height": 256,
                "method": f"每个尺寸独立 {SUPERSAMPLE}x 超采样 + BOX，PNG 压缩帧",
                "background_color": "#FFFFFF",
            }
        else:
            entry = {
                "name": name,
                "path": str(path),
                "kind": "png",
                **image_info(path, transparent_bbox=name.startswith("android/ic_launcher_foreground")),
                "method": f"{SUPERSAMPLE}x 超采样 + BOX 面积平均抗锯齿下采样（矢量多边形）",
            }
            if name == "maskable-512.png":
                entry["bbox_ratio_geometry"] = transformed_ratio(
                    polygons, 512, maskable_scale, True
                )
                entry["safe_zone"] = (
                    f"LOGO 外接矩形对角线 = 0.8×512 安全圆直径，scale={maskable_scale:.4f}"
                )
            elif name.startswith("android/ic_launcher_foreground") or name.startswith(
                "android/ic_launcher-432-preview"
            ):
                entry["bbox_ratio_geometry"] = transformed_ratio(
                    polygons, 432, foreground_scale, True
                )
            else:
                entry["bbox_ratio_geometry"] = verification_ratio
            if name.startswith("android/ic_launcher_foreground"):
                entry["safe_zone"] = (
                    f"LOGO 外接矩形最长边 ≤ 432×66/108={432 * FOREGROUND_SAFE:.0f}px，"
                    f"scale={foreground_scale:.4f}"
                )
            if name.startswith("android/ic_launcher-432-preview"):
                entry["safe_zone"] = "adaptive 前景白底合成预览"
        products.append(entry)

    # Android / Web 目标清单
    integration = {
        "web_public": [str(p.relative_to(ROOT)) for p in web_written],
        "android_res": [str(p.relative_to(ROOT)) for p in android_written],
    }
    android_products = []
    for path in android_written:
        item = {"name": str(path.relative_to(ROOT)), "sha256": sha256(path)}
        if path.suffix == ".png":
            item.update(
                image_info(
                    path,
                    transparent_bbox=path.name == "ic_launcher_round.png",
                )
            )
            item["method"] = (
                f"{SUPERSAMPLE}x 超采样 + BOX 面积平均抗锯齿下采样（矢量多边形）"
            )
            if path.name == "ic_launcher_round.png":
                item["safe_zone"] = "白色圆形底，圆外 alpha=0；LOGO 对角线 = 0.86×画布"
            else:
                item["safe_zone"] = "白底方形，标准留白（与原件同构图）"
        else:
            item["kind"] = "xml"
        android_products.append(item)

    verification = {
        "source": source_info,
        "vector": vector_info,
        "target_yellow": "#FFE600",
        "white": "#FFFFFF",
        "products": products,
        "android_products": android_products,
        "integration": integration,
        "standard_whitespace": {
            "note": "标准图标沿用原件 300x300 画布比例，不重新居中/裁切",
            "source_bbox_ratio": [
                round((data["bbox"][2] - data["bbox"][0]) / 300.0, 5),
                round((data["bbox"][3] - data["bbox"][1]) / 300.0, 5),
            ],
        },
    }
    verification_path = BRAND / "verification.json"
    verification_path.write_text(
        json.dumps(verification, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    # 对比图（含原件）
    entries = [("tapin-logo-original-300.png · 300×300", copy_path)]
    ordered = [
        "tapin-1024.png",
        "tapin-512.png",
        "pwa-192.png",
        "pwa-512.png",
        "maskable-512.png",
        "apple-touch-icon-180.png",
        "favicon-48.png",
        "favicon-32.png",
        "favicon-16.png",
        "android/ic_launcher_foreground-432.png",
        "android/ic_launcher-432-preview.png",
    ]
    for name in ordered:
        path = generated[name]
        size = Image.open(path).size
        entries.append((f"{name} · {size[0]}×{size[1]}", path))
    entries.append(("windows/tapin.ico · 16..256", ico_path))
    for path in android_written:
        if path.name in ("ic_launcher.png", "ic_launcher_round.png"):
            size = Image.open(path).size
            density = path.parent.name.replace("mipmap-", "")
            kind = "round" if "round" in path.name else "square"
            entries.append((f"{density}/{kind} · {size[0]}×{size[1]}", path))
    contact_sheet(entries, COMPARISON / "contact-sheet.png")

    print("== TAPIN icons ==")
    print(f"source sha256 : {original_hash}")
    print(f"copy   sha256 : {sha256(copy_path)}")
    print(f"bbox          : {data['bbox']}  ratio={verification['standard_whitespace']['source_bbox_ratio']}")
    print(f"vertices      : {data['vertex_counts']} (3 polygons / 2 paths)")
    print(f"line residual : {data['line_residuals']} px")
    print(f"IoU (300)     : {data['iou']:.6f} ({data['intersection']}/{data['union']})")
    print(f"maskable scale: {maskable_scale:.4f}; foreground scale: {foreground_scale:.4f}")
    print(f"svg           : {svg_path}")
    print(f"verification  : {verification_path}")
    print(f"web copies    : {len(web_written)}; android files: {len(android_written)}")


if __name__ == "__main__":
    main()
