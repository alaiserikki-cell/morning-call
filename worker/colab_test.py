"""Colab end-to-end check of the worker logic (tribe_core.py) on real Morning Call scripts.

Runs each script and one short public video through tribe_core.predict, then prints a
summary of exactly what the app would receive. Expects scripts.json next to it.
"""

import json
import os
import time
import urllib.request

os.environ.setdefault("TRIBE_TEXT_MODEL", "unsloth/Llama-3.2-3B")

import tribe_core  # noqa: E402

SAMPLE_VIDEO = "https://download.blender.org/durian/trailer/sintel_trailer-480p.mp4"  # 52s, CC BY


def summarize(name, r, secs):
    lw = r["lowest_window"]
    return {
        "name": name,
        "seconds": round(secs, 1),
        "timesteps": len(r["times"]),
        "t_first_last": [r["times"][0], r["times"][-1]] if r["times"] else None,
        "duration": r["duration"],
        "regions": {k: len(v) for k, v in r["regions"].items()},
        "mean": r["mean"],
        "first3_mean": r["first3_mean"],
        "lowest_window": lw,
        "words": len(r["words"]),
        "first_words": r["words"][:4],
    }


def main():
    t0 = time.time()
    model = tribe_core.load_model("./cache")
    print(f"MODEL_LOADED in {time.time() - t0:.0f}s with text model {tribe_core.TEXT_MODEL or 'default'}", flush=True)

    out = []
    for s in json.load(open("scripts.json", encoding="utf-8")):
        t = time.time()
        r = tribe_core.predict(model, text=s["text"])
        out.append(summarize(s["name"], r, time.time() - t))
        json.dump(r, open(f"result_{len(out)}.json", "w"))
        print("RESULT", json.dumps(out[-1]), flush=True)

    urllib.request.urlretrieve(SAMPLE_VIDEO, "sample.mp4")
    t = time.time()
    r = tribe_core.predict(model, video_path="sample.mp4")
    print("RESULT", json.dumps(summarize("sample video (Sintel trailer, 52s)", r, time.time() - t)), flush=True)
    print("ALL_DONE", flush=True)


if __name__ == "__main__":
    main()
