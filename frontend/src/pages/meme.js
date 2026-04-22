/* Meme generator — 100% client-side, Canvas API */

export function render() {
  const el = document.getElementById('page-content');
  el.innerHTML = `
    <div class="page-header">
      <h1 class="page-title"><span class="page-title-accent">■</span> Generador de Memes</h1>
      <p class="page-subtitle">Subí una imagen, agregá texto y descargá tu meme — todo en el navegador</p>
    </div>

    <div class="meme-wrap">
      <!-- Canvas preview -->
      <div>
        <div class="meme-canvas-wrap" id="canvas-wrap">
          <canvas id="meme-canvas"></canvas>
        </div>
        <div class="btn-row mt-4">
          <button class="btn btn-primary btn-lg" id="download-btn" disabled>↓ Descargar PNG</button>
          <select id="download-format" class="input" style="width:auto">
            <option value="png">PNG</option>
            <option value="jpeg">JPEG</option>
          </select>
        </div>
      </div>

      <!-- Controls -->
      <div>
        <div class="card">
          <div class="card-title">Imagen base</div>
          <div class="drop-zone" id="drop-zone" style="padding:var(--space-6)">
            <svg class="drop-zone-icon" viewBox="0 0 40 40" fill="none">
              <rect x="4" y="6" width="32" height="28" rx="2" stroke="currentColor" stroke-width="1.5"/>
              <circle cx="14" cy="14" r="3" stroke="currentColor" stroke-width="1.5"/>
              <path d="M4 24L12 18L18 22L26 15L36 24" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
            <div class="drop-zone-text">Clic o arrastrá imagen</div>
            <div class="drop-zone-hint" id="img-filename">JPG, PNG, WebP, GIF</div>
            <input type="file" id="file-input" accept="image/*" />
          </div>
        </div>

        <div class="card">
          <div class="card-title">Texto</div>
          <div class="form-group mb-4">
            <label class="form-label">Texto superior</label>
            <input type="text" id="text-top" class="input" placeholder="TEXTO ARRIBA" />
          </div>
          <div class="form-group mb-4">
            <label class="form-label">Texto inferior</label>
            <input type="text" id="text-bottom" class="input" placeholder="texto abajo" />
          </div>
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Tamaño fuente</label>
              <input type="number" id="font-size" class="input" value="60" min="10" max="200" />
            </div>
            <div class="form-group">
              <label class="form-label">Color texto</label>
              <input type="color" id="text-color" value="#ffffff" style="height:38px;padding:2px 4px" class="input" />
            </div>
            <div class="form-group">
              <label class="form-label">Color borde</label>
              <input type="color" id="stroke-color" value="#000000" style="height:38px;padding:2px 4px" class="input" />
            </div>
            <div class="form-group">
              <label class="form-label">Grosor borde</label>
              <input type="number" id="stroke-width" class="input" value="3" min="0" max="20" />
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  const canvas      = el.querySelector('#meme-canvas');
  const ctx         = canvas.getContext('2d');
  const fileInput   = el.querySelector('#file-input');
  const dropZone    = el.querySelector('#drop-zone');
  const downloadBtn = el.querySelector('#download-btn');
  const imgFilename = el.querySelector('#img-filename');

  let img = null;

  function getConfig() {
    return {
      textTop:      el.querySelector('#text-top').value,
      textBottom:   el.querySelector('#text-bottom').value,
      fontSize:     parseInt(el.querySelector('#font-size').value) || 60,
      textColor:    el.querySelector('#text-color').value,
      strokeColor:  el.querySelector('#stroke-color').value,
      strokeWidth:  parseInt(el.querySelector('#stroke-width').value) || 3,
    };
  }

  function drawMeme() {
    if (!img) return;
    const c = getConfig();
    canvas.width  = img.naturalWidth;
    canvas.height = img.naturalHeight;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);

    const fontSize = Math.max(c.fontSize, 12);
    ctx.font          = `900 ${fontSize}px Impact, Arial Black, sans-serif`;
    ctx.textAlign     = 'center';
    ctx.textBaseline  = 'top';
    ctx.fillStyle     = c.textColor;
    ctx.strokeStyle   = c.strokeColor;
    ctx.lineWidth     = c.strokeWidth * 2;
    ctx.lineJoin      = 'round';

    const maxW = canvas.width * 0.9;
    const cx   = canvas.width / 2;
    const pad  = fontSize * 0.3;

    if (c.textTop) {
      ctx.strokeText(c.textTop, cx, pad, maxW);
      ctx.fillText(c.textTop, cx, pad, maxW);
    }

    if (c.textBottom) {
      ctx.textBaseline = 'bottom';
      const y = canvas.height - pad;
      ctx.strokeText(c.textBottom, cx, y, maxW);
      ctx.fillText(c.textBottom, cx, y, maxW);
    }

    downloadBtn.removeAttribute('disabled');
  }

  function loadImage(file) {
    const reader = new FileReader();
    reader.onload = e => {
      img = new Image();
      img.onload = () => {
        imgFilename.textContent = file.name;
        drawMeme();
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  fileInput.addEventListener('change', e => e.target.files[0] && loadImage(e.target.files[0]));
  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    if (e.dataTransfer.files[0]) loadImage(e.dataTransfer.files[0]);
  });

  ['#text-top', '#text-bottom', '#font-size', '#text-color', '#stroke-color', '#stroke-width'].forEach(sel => {
    el.querySelector(sel).addEventListener('input', drawMeme);
  });

  downloadBtn.addEventListener('click', () => {
    const fmt = el.querySelector('#download-format').value;
    const mime = fmt === 'jpeg' ? 'image/jpeg' : 'image/png';
    const quality = fmt === 'jpeg' ? 0.92 : undefined;
    const dataUrl = canvas.toDataURL(mime, quality);
    const a = document.createElement('a');
    a.href     = dataUrl;
    a.download = `meme.${fmt}`;
    a.click();
  });
}
