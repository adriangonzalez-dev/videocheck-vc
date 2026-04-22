# ── Stage 1: Build del frontend ───────────────────────────────────────────────
FROM node:20-alpine AS frontend-build
WORKDIR /frontend
COPY frontend/package*.json ./
RUN npm install
COPY frontend/ ./
RUN npm run build

# ── Stage 2: FFmpeg estático con todos los plugins ────────────────────────────
FROM mwader/static-ffmpeg:latest AS ffmpeg-bin

# ── Stage 3: Backend Python + frontend embebido ───────────────────────────────
FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    fontconfig \
    fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

COPY --from=ffmpeg-bin /ffmpeg  /usr/local/bin/ffmpeg
COPY --from=ffmpeg-bin /ffprobe /usr/local/bin/ffprobe
RUN chmod +x /usr/local/bin/ffmpeg /usr/local/bin/ffprobe

WORKDIR /app

COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ .
RUN mkdir -p temp

# Build del frontend copiado como archivos estáticos
COPY --from=frontend-build /frontend/dist ./frontend_dist

EXPOSE 8000
CMD ["python", "main.py"]
