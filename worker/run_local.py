"""Test one input on Colab (GPU runtime) before deploying to Modal.

In a Colab cell:
    !uv pip install --system -q "tribev2 @ git+https://github.com/facebookresearch/tribev2" "transformers>=4.53,<4.54" nilearn langdetect
    import os; os.environ["TRIBE_TEXT_MODEL"] = "unsloth/Llama-3.2-3B"   # public Llama copy, no HF login
    # upload tribe_core.py and run_local.py next to the notebook, then:
    !python run_local.py --text "Your 30 second script here."
    !python run_local.py --video clip.mp4
"""

import argparse
import json

import tribe_core


def main():
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--text")
    g.add_argument("--video")
    ap.add_argument("--cache", default="./tribe-cache")
    args = ap.parse_args()

    model = tribe_core.load_model(args.cache)
    out = tribe_core.predict(model, text=args.text, video_path=args.video)

    print(json.dumps({k: out[k] for k in ("mean", "first3_mean", "lowest_window", "duration")}, indent=2))
    print("regions:", list(out["regions"]))
    print("timesteps:", len(out["times"]), "first times:", out["times"][:5])
    print("first words:", out["words"][:8])
    with open("tribe_result.json", "w") as f:
        json.dump(out, f)
    print("full result written to tribe_result.json")


if __name__ == "__main__":
    main()
