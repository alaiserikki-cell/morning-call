"""Morning Call — TRIBE v2 brain-check worker on Modal.

Deploy:  modal deploy worker/app.py
Secret:  modal secret create morning-call-tribe TRIBE_WORKER_SECRET=... TRIBE_TEXT_MODEL=unsloth/Llama-3.2-3B
         (or HF_TOKEN=hf_... instead of TRIBE_TEXT_MODEL to use the gated meta-llama repo)
"""

import hashlib
import hmac
import json
import os
import subprocess
import tempfile
import threading
import time

import modal

app = modal.App("morning-call-tribe")
volume = modal.Volume.from_name("tribe-cache", create_if_missing=True)
results = modal.Dict.from_name("tribe-results", create_if_missing=True)  # sha256(text) → result

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "git")
    .pip_install(
        "tribev2 @ git+https://github.com/facebookresearch/tribev2",
        # tribev2 pins torch<2.7: transformers 5.x breaks LlamaModel there, and V-JEPA 2 video needs >=4.53 (found on Colab).
        "transformers>=4.53,<4.54",
        "nilearn",
        "langdetect",  # used by tribev2's text-to-speech step
        "uv",  # tribev2 runs whisperx through uvx for word timings
        "fastapi[standard]",
        "python-multipart",
    )
    # Every model download (TRIBE, Llama 3.2, V-JEPA, whisperx large-v3) lands on the volume.
    .env({"HF_HOME": "/cache/hf", "TORCH_HOME": "/cache/torch", "UV_CACHE_DIR": "/cache/uv", "XDG_CACHE_HOME": "/cache/xdg"})
    .add_local_python_source("tribe_core")
)

MAX_VIDEO_BYTES = 200 * 1024 * 1024
MAX_VIDEO_SECONDS = 300.5


def _authorized(header: str | None) -> bool:
    secret = os.environ.get("TRIBE_WORKER_SECRET", "")
    if not secret or not header or not header.startswith("Bearer "):
        return False
    tok = header[7:]
    if hmac.compare_digest(tok, secret):  # server-to-server
        return True
    # Short-lived browser token from the Next.js app: "<exp>.<hmac(exp)>".
    exp, _, sig = tok.partition(".")
    if not exp.isdigit() or int(exp) < time.time():
        return False
    want = hmac.new(secret.encode(), exp.encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, want)


@app.cls(
    image=image,
    gpu=os.environ.get("TRIBE_GPU", "A10G"),
    volumes={"/cache": volume},
    secrets=[modal.Secret.from_name("morning-call-tribe")],
    timeout=600,
    scaledown_window=300,
    max_containers=1,
)
@modal.concurrent(max_inputs=8)
class Tribe:
    @modal.enter()
    def load(self):
        import tribe_core

        self.lock = threading.Lock()  # one prediction on the GPU at a time; others queue
        self.load_error = None
        self.model = None
        try:
            self.model = tribe_core.load_model("/cache/tribe")
            tribe_core.region_masks("/cache/nilearn")
            volume.commit()
        except Exception as e:  # noqa: BLE001
            self.load_error = str(e)

    @modal.asgi_app()
    def web(self):
        from fastapi import FastAPI, Request
        from fastapi.middleware.cors import CORSMiddleware
        from fastapi.responses import JSONResponse

        import tribe_core

        api = FastAPI()
        api.add_middleware(
            CORSMiddleware,
            allow_origins=os.environ.get("ALLOWED_ORIGINS", "*").split(","),
            allow_methods=["GET", "POST", "OPTIONS"],
            allow_headers=["authorization", "content-type"],
        )

        def err(status: int, msg: str):
            return JSONResponse({"error": msg}, status_code=status)

        @api.get("/health")
        def health():
            return {"ok": self.model is not None, "error": self.load_error}

        @api.post("/predict")
        async def predict(request: Request):
            if not _authorized(request.headers.get("authorization")):
                return err(401, "unauthorized")
            if self.model is None:
                gated = self.load_error and "gated" in self.load_error.lower()
                return err(403 if gated else 503, self.load_error or "model not loaded")

            ctype = request.headers.get("content-type", "")
            try:
                if ctype.startswith("application/json"):
                    body = await request.json()
                    text = str(body.get("text", "")).strip()
                    if not text or len(text) > 5000:
                        return err(400, "text must be 1-5000 characters")
                    key = hashlib.sha256(text.encode()).hexdigest()
                    cached = results.get(key)
                    if cached:
                        return json.loads(cached)
                    with self.lock:
                        out = tribe_core.predict(self.model, text=text, atlas_dir="/cache/nilearn")
                    results[key] = json.dumps(out)
                    volume.commit()  # keep first-run downloads (e.g. whisperx) for the next cold start
                    return out

                if ctype.startswith("multipart/form-data"):
                    if int(request.headers.get("content-length", "0")) > MAX_VIDEO_BYTES + 1_000_000:
                        return err(413, "video over 200MB")
                    form = await request.form()
                    up = form.get("video")
                    if up is None or not hasattr(up, "read"):
                        return err(400, "missing 'video' file field")
                    with tempfile.TemporaryDirectory() as d:
                        path = os.path.join(d, "upload.mp4")
                        size = 0
                        with open(path, "wb") as f:
                            while chunk := await up.read(1 << 20):
                                size += len(chunk)
                                if size > MAX_VIDEO_BYTES:
                                    return err(413, "video over 200MB")
                                f.write(chunk)
                        dur = float(
                            subprocess.run(
                                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                                capture_output=True, text=True, check=True,
                            ).stdout.strip() or 0
                        )
                        if dur > MAX_VIDEO_SECONDS:
                            return err(400, "video longer than 5 minutes")
                        with self.lock:
                            return tribe_core.predict(self.model, video_path=path, atlas_dir="/cache/nilearn")

                return err(415, "send JSON {text} or multipart with a 'video' file")
            except tribe_core.GatedModelError as e:
                return err(403, str(e))
            except Exception as e:  # noqa: BLE001
                return err(500, f"prediction failed: {type(e).__name__}: {e}")

        return api
