# VideoCheck

## Requisitos

- Python 3.11+
- Node.js 20+
- FFmpeg con soporte para **libvidstab** y **libvmaf** (para estabilización y análisis de calidad)
- (Opcional) GPU para rembg acelerado

### Instalar FFmpeg con plugins en Ubuntu/Debian
```bash
sudo apt install ffmpeg
# Para vidstab:
sudo apt install libvidstab-dev
# Para VMAF:
sudo apt install libvmaf-dev
# Compilar FFmpeg con ambos si el paquete no los incluye:
# https://trac.ffmpeg.org/wiki/CompilationGuide/Ubuntu
```

## Setup Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python main.py
```

Backend corre en: http://localhost:8000
Docs API: http://localhost:8000/docs

## Setup Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend corre en: http://localhost:5173

## Estructura

```
video-check/
├── backend/
│   ├── main.py              # FastAPI app
│   ├── requirements.txt
│   ├── services/
│   │   ├── ffmpeg_service.py   # Presets FFmpeg (= VideoLab exacto)
│   │   └── image_service.py    # Pillow operations
│   └── routers/
│       ├── video.py            # Trim, crop, rotate, scale, GIF
│       ├── image_to_video.py   # Estática, Ken Burns, Slideshow, Breathing, +Audio, Title Card
│       ├── stabilize.py        # vidstab 2-pass
│       ├── quality.py          # VMAF/SSIM/PSNR
│       ├── watermark.py        # Marca de agua (video e imagen)
│       └── sticker.py          # Sticker generator (rembg, crop, border)
└── frontend/
    ├── index.html
    ├── vite.config.js
    ├── public/ffmpeg/          # FFmpeg WASM files
    └── src/
        ├── main.js
        ├── router.js
        ├── services/
        │   ├── api.js           # Backend API client
        │   └── ffmpeg-wasm.js   # FFmpeg WASM (client-side)
        ├── styles/main.css
        └── pages/
            ├── video-tools.js   # WASM (client-side)
            ├── image-to-video.js
            ├── stabilize.js
            ├── quality.js
            ├── watermark.js
            ├── meme.js          # Pure frontend (Canvas)
            └── sticker.js
```

## Presets FFmpeg

Idénticos a VideoLab:

| Bitrate    | CRF |
|------------|-----|
| ≥ 8000 kbps | 18 |
| ≥ 4000 kbps | 23 |
| ≥ 2000 kbps | 28 |
| < 2000 kbps | 32 |

Codec: `libx264 -preset ultrafast -tune fastdecode -threads 0 -pix_fmt yuv420p`

Filter order: `crop → transpose → scale:fast_bilinear → format=yuv420p`

GIF: 2-pass, palettegen + paletteuse, 0.5× escala, max 15fps
