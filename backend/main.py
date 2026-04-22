import asyncio
import os
import time
from pathlib import Path
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from routers import video, image_to_video, stabilize, quality, watermark, sticker

TEMP_DIR    = Path("temp")
FRONTEND_DIR = Path("frontend_dist")


@asynccontextmanager
async def lifespan(app: FastAPI):
    TEMP_DIR.mkdir(exist_ok=True)
    asyncio.create_task(_cleanup_loop())
    yield


async def _cleanup_loop():
    while True:
        await asyncio.sleep(3600)
        _cleanup_old_files()


def _cleanup_old_files():
    now = time.time()
    for f in TEMP_DIR.iterdir():
        if f.is_file() and (now - f.stat().st_mtime) > 7200:
            f.unlink(missing_ok=True)


app = FastAPI(title="VideoCheck API", lifespan=lifespan)

# CORS solo es necesario en desarrollo (frontend en :5173 ↔ backend en :8000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:4173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Headers requeridos para SharedArrayBuffer (FFmpeg WASM)
@app.middleware("http")
async def security_headers(request: Request, call_next) -> Response:
    response = await call_next(request)
    response.headers["Cross-Origin-Opener-Policy"]   = "same-origin"
    response.headers["Cross-Origin-Embedder-Policy"] = "require-corp"
    return response


# ── API routes ────────────────────────────────────────────────────────────────
app.include_router(video.router,           prefix="/api/video",          tags=["video"])
app.include_router(image_to_video.router,  prefix="/api/image-to-video", tags=["image-to-video"])
app.include_router(stabilize.router,       prefix="/api/stabilize",      tags=["stabilize"])
app.include_router(quality.router,         prefix="/api/quality",        tags=["quality"])
app.include_router(watermark.router,       prefix="/api/watermark",      tags=["watermark"])
app.include_router(sticker.router,         prefix="/api/sticker",        tags=["sticker"])

# Archivos procesados
app.mount("/files", StaticFiles(directory=str(TEMP_DIR)), name="files")


# ── Frontend SPA ──────────────────────────────────────────────────────────────
# Solo activo si existe el build de Vite (producción).
# En desarrollo el frontend corre en el servidor de Vite aparte.
if FRONTEND_DIR.exists():
    class _SPAFiles(StaticFiles):
        """Sirve archivos estáticos; cualquier ruta no encontrada → index.html."""
        async def get_response(self, path: str, scope):
            try:
                return await super().get_response(path, scope)
            except StarletteHTTPException as exc:
                if exc.status_code == 404:
                    return await super().get_response("index.html", scope)
                raise

    app.mount("/", _SPAFiles(directory=str(FRONTEND_DIR), html=True), name="spa")


if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port)
