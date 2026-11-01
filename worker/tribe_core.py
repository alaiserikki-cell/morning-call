"""Shared TRIBE v2 logic for the Modal worker and run_local.py (Colab).

Everything returned here is computed from the model's predictions; nothing is invented.
"""

from __future__ import annotations

import os
import tempfile
from functools import lru_cache

import numpy as np

# TRIBE v2 predictions are already shifted 5s back for hemodynamic lag (see the tribev2 README),
# so row times line up with stimulus time. If you find otherwise on Colab, set LAG_SHIFT_S=5.
LAG_SHIFT_S = float(os.environ.get("LAG_SHIFT_S", "0"))
# Used only when the model's segments carry no timing.
FALLBACK_TR_S = float(os.environ.get("FALLBACK_TR_S", "1.0"))
WINDOW_S = 3.0

# Destrieux label substrings per coarse region.
REGION_PATTERNS = {
    "visual": ["G_cuneus", "S_calcarine", "G_oc-temp_med-Lingual", "Pole_occipital", "G_occipital_middle", "G_occipital_sup", "S_oc_middle_and_Lunatus", "S_oc_sup_and_transversal", "G_and_S_occipital_inf"],
    "auditory": ["G_temp_sup-G_T_transv", "S_temporal_transverse", "G_temp_sup-Plan_tempo", "Lat_Fis-post"],
    "language": ["G_front_inf-Opercular", "G_front_inf-Triangul", "G_temp_sup-Lateral", "S_temporal_sup", "G_pariet_inf-Angular", "G_pariet_inf-Supramar"],
    # Fusiform and lateral occipito-temporal cortex hold the face- and body-selective areas.
    "face_body": ["G_oc-temp_lat-fusifor", "S_oc-temp_lat", "S_occipital_ant"],
}


class GatedModelError(RuntimeError):
    """Hugging Face refused access to a gated model (Llama 3.2)."""


def classify_error(e: Exception) -> Exception:
    msg = f"{type(e).__name__}: {e}"
    if any(k in msg for k in ("GatedRepo", "gated", "401", "403", "awaiting a review", "restricted")):
        return GatedModelError(
            "Hugging Face denied access to a gated model (meta-llama/Llama-3.2). "
            "Request access on the model page with the account that owns HF_TOKEN, then redeploy."
        )
    return e


# TRIBE v2's config points at the gated meta-llama/Llama-3.2-3B. Setting TRIBE_TEXT_MODEL to an
# ungated copy of the same weights (e.g. unsloth/Llama-3.2-3B) removes the need for HF_TOKEN.
# The Llama 3.2 Community License applies either way.
TEXT_MODEL = os.environ.get("TRIBE_TEXT_MODEL", "").strip()
# Llama loads in float32 by default (~12.8GB of RAM), which a free Colab runtime can't hold.
# TRIBE_TEXT_FP16=1 uses neuralset's "accelerate" path instead: float16 with device_map="auto".
TEXT_FP16 = os.environ.get("TRIBE_TEXT_FP16") == "1"


def load_model(cache_folder: str):
    from tribev2 import TribeModel

    update = {}
    if TEXT_MODEL:
        update["data.text_feature.model_name"] = TEXT_MODEL
    if TEXT_FP16:
        update["data.text_feature.device"] = "accelerate"
    update = update or None
    try:
        return TribeModel.from_pretrained("facebook/tribev2", cache_folder=cache_folder, config_update=update)
    except Exception as e:  # noqa: BLE001
        raise classify_error(e) from e


@lru_cache(maxsize=1)
def region_masks(data_dir: str | None = None) -> dict[str, np.ndarray]:
    """Boolean vertex masks on fsaverage5 (left hemisphere first, then right)."""
    from nilearn import datasets

    atlas = datasets.fetch_atlas_surf_destrieux(data_dir=data_dir)
    labels = [l.decode() if isinstance(l, bytes) else str(l) for l in atlas["labels"]]
    full = np.concatenate([np.asarray(atlas["map_left"]), np.asarray(atlas["map_right"])])
    masks = {}
    for region, pats in REGION_PATTERNS.items():
        ids = [i for i, name in enumerate(labels) if any(p in name for p in pats)]
        m = np.isin(full, ids)
        if m.any():
            masks[region] = m
    return masks


def _segment_times(segments, n: int) -> np.ndarray:
    for get in (lambda s: s.start, lambda s: s["start"], lambda s: s[0]):
        try:
            t = np.array([float(get(s)) for s in segments], dtype=float)
            if len(t) == n:
                return t
        except Exception:  # noqa: BLE001
            continue
    return np.arange(n) * FALLBACK_TR_S


def _words(df) -> list[dict]:
    try:
        cols = set(df.columns)
        text_col = next((c for c in ("text", "word", "Word") if c in cols), None)
        if text_col is None or "start" not in cols:
            return []
        rows = df[df["type"].astype(str).str.lower().str.contains("word")] if "type" in cols else df
        rows = rows.dropna(subset=[text_col]).sort_values("start")
        return [{"start": float(r["start"]), "word": str(r[text_col])} for _, r in rows.iterrows()]
    except Exception:  # noqa: BLE001
        return []


def _lowest_window(times: np.ndarray, overall: np.ndarray):
    if len(times) == 0:
        return None
    end_t = float(times[-1])
    best = None
    for t0 in times:
        if t0 + WINDOW_S > end_t + 1e-6 and best is not None:
            break
        sel = (times >= t0) & (times < t0 + WINDOW_S)
        if not sel.any():
            continue
        m = float(overall[sel].mean())
        if best is None or m < best["mean"]:
            best = {"start": float(t0), "end": float(min(t0 + WINDOW_S, end_t)), "mean": m}
    return best


def predict(model, *, text: str | None = None, video_path: str | None = None, atlas_dir: str | None = None) -> dict:
    with tempfile.TemporaryDirectory() as d:
        try:
            if text is not None:
                p = os.path.join(d, "script.txt")
                with open(p, "w", encoding="utf-8") as f:
                    f.write(text)
                df = model.get_events_dataframe(text_path=p)  # text → speech internally
            else:
                df = model.get_events_dataframe(video_path=video_path)
            preds, segments = model.predict(events=df)
        except Exception as e:  # noqa: BLE001
            raise classify_error(e) from e

    preds = np.asarray(preds, dtype=np.float32)  # (n_timesteps, n_vertices)
    times = _segment_times(segments, preds.shape[0]) - LAG_SHIFT_S
    keep = times >= 0
    preds, times = preds[keep], times[keep]

    masks = region_masks(atlas_dir)
    regions = {}
    for name, m in masks.items():
        if m.shape[0] == preds.shape[1]:
            regions[name] = preds[:, m].mean(axis=1)
    overall = preds.mean(axis=1)
    first3 = overall[times < WINDOW_S]

    words = _words(df)
    try:
        ends = df["start"] + (df["duration"] if "duration" in df.columns else 0)
        duration = float(ends.max())
    except Exception:  # noqa: BLE001
        duration = float(times[-1]) if len(times) else 0.0

    r = lambda a: [round(float(x), 5) for x in a]  # noqa: E731
    return {
        "times": r(times),
        "regions": {k: r(v) for k, v in regions.items()},
        "overall": r(overall),
        "mean": round(float(overall.mean()), 5) if len(overall) else 0.0,
        "first3_mean": round(float(first3.mean()), 5) if len(first3) else 0.0,
        "lowest_window": _lowest_window(times, overall),
        "words": words,
        "duration": round(duration, 2),
    }
