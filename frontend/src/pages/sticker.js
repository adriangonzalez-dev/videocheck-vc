import { postForm } from '../services/api.js';

export function render() {
  const el = document.getElementById('page-content');
  el.innerHTML = `
    <div class="page-header">
      <h1 class="page-title"><span class="page-title-accent">◆</span> Generador de Stickers</h1>
      <p class="page-subtitle">Recortá, agregá borde y exportá como PNG/WebP (512×512 Telegram, 100×100 WhatsApp)</p>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--space-6);align-items:start">
      <!-- Preview -->
      <div>
        <div class="card-title mb-4">Vista previa</div>
        <div class="sticker-preview" id="preview-wrap">
          <img id="preview-img" style="max-width:100%;max-height:400px;display:none" />
          <span id="preview-placeholder" style="color:var(--text-muted);font-size:var(--text-sm)">Sin imagen</span>
        </div>
        <div class="btn-row mt-4">
          <a id="download-png" class="btn btn-primary hidden" download="sticker.png">↓ Descargar PNG</a>
          <a id="download-webp" class="btn btn-secondary hidden" download="sticker.webp">↓ WebP (Telegram)</a>
        </div>
      </div>

      <!-- Controls -->
      <div>
        <div class="card">
          <div class="card-title">1 — Subir imagen</div>
          <div class="drop-zone" id="drop-zone" style="padding:var(--space-5)">
            <div class="drop-zone-text">Clic o arrastrá imagen</div>
            <div class="drop-zone-filename hidden" id="filename"></div>
            <input type="file" id="file-input" accept="image/*" />
          </div>
        </div>

        <div class="card" id="ops-card">
          <div class="card-title">2 — Operaciones</div>

          <!-- Crop -->
          <div class="card-title">Recorte manual</div>
          <div class="form-grid mt-4 mb-4">
            <div class="form-group">
              <label class="form-label">X</label>
              <input type="number" id="crop-x" class="input" value="0" min="0" />
            </div>
            <div class="form-group">
              <label class="form-label">Y</label>
              <input type="number" id="crop-y" class="input" value="0" min="0" />
            </div>
            <div class="form-group">
              <label class="form-label">Ancho</label>
              <input type="number" id="crop-w" class="input" value="512" min="1" />
            </div>
            <div class="form-group">
              <label class="form-label">Alto</label>
              <input type="number" id="crop-h" class="input" value="512" min="1" />
            </div>
          </div>
          <button class="btn btn-secondary w-full" id="btn-crop" disabled>✂ Aplicar recorte</button>

          <!-- Border -->
          <div class="card-title mt-5">Agregar borde</div>
          <div class="form-grid mt-4 mb-4">
            <div class="form-group">
              <label class="form-label">Grosor (px)</label>
              <input type="number" id="border-px" class="input" value="8" min="1" max="100" />
            </div>
            <div class="form-group">
              <label class="form-label">Color</label>
              <input type="color" id="border-color" value="#ffffff" style="height:38px;padding:2px 4px" class="input" />
            </div>
          </div>
          <button class="btn btn-secondary w-full" id="btn-border" disabled>□ Aplicar borde</button>

          <!-- Resize + Export -->
          <div class="card-title mt-5">Exportar</div>
          <div class="form-group mt-4 mb-4">
            <label class="form-label">Tamaño canvas (px)</label>
            <select id="export-size" class="input">
              <option value="512" selected>512×512 (Telegram)</option>
              <option value="100">100×100 (WhatsApp)</option>
              <option value="256">256×256</option>
              <option value="1024">1024×1024</option>
            </select>
          </div>
          <button class="btn btn-primary w-full" id="btn-export" disabled>▣ Exportar PNG + WebP</button>
        </div>
      </div>
    </div>
    <div id="msg-area" class="mt-4"></div>
  `;

  let currentUrl  = null;
  let currentBlob = null;

  const previewImg    = el.querySelector('#preview-img');
  const previewPlaceholder = el.querySelector('#preview-placeholder');
  const dropZone      = el.querySelector('#drop-zone');
  const fileInput     = el.querySelector('#file-input');
  const filename      = el.querySelector('#filename');
  const btnCrop       = el.querySelector('#btn-crop');
  const btnBorder     = el.querySelector('#btn-border');
  const btnExport     = el.querySelector('#btn-export');
  const downloadPng   = el.querySelector('#download-png');
  const downloadWebp  = el.querySelector('#download-webp');
  const msgArea       = el.querySelector('#msg-area');

  function setMsg(text, type = 'info') {
    msgArea.innerHTML = `<div class="msg msg-${type}">${text}</div>`;
  }

  async function updatePreview(url) {
    currentUrl = url;
    previewImg.src = url;
    previewImg.style.display = 'block';
    previewPlaceholder.style.display = 'none';
    [btnCrop, btnBorder, btnExport].forEach(b => b.removeAttribute('disabled'));
  }

  function loadFile(file) {
    filename.textContent = file.name;
    filename.classList.remove('hidden');
    dropZone.classList.add('has-file');

    const fd = new FormData();
    fd.append('file', file);

    // Directly upload and store first-pass URL via a simple approach
    currentBlob = file;
    const url = URL.createObjectURL(file);
    updatePreview(url);
  }

  fileInput.addEventListener('change', e => e.target.files[0] && loadFile(e.target.files[0]));
  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]);
  });

  async function doOperation(endpoint, extraFields = {}) {
    if (!currentBlob) return;

    const fd = new FormData();
    const isBlob = currentBlob instanceof Blob && !(currentBlob instanceof File);
    fd.append('file', isBlob ? new File([currentBlob], 'image.png', { type: 'image/png' }) : currentBlob);
    Object.entries(extraFields).forEach(([k, v]) => fd.append(k, v));

    try {
      setMsg('Procesando...', 'info');
      const data = await postForm(endpoint, fd);
      const res  = await fetch(data.url);
      currentBlob = await res.blob();
      const url = URL.createObjectURL(currentBlob);
      await updatePreview(url);
      setMsg('Listo.', 'success');
    } catch (err) {
      setMsg(err.message, 'error');
    }
  }

  btnCrop.addEventListener('click', () => doOperation('/sticker/crop', {
    x: el.querySelector('#crop-x').value,
    y: el.querySelector('#crop-y').value,
    w: el.querySelector('#crop-w').value,
    h: el.querySelector('#crop-h').value,
  }));

  btnBorder.addEventListener('click', () => doOperation('/sticker/add-border', {
    border_px: el.querySelector('#border-px').value,
    color:     el.querySelector('#border-color').value,
  }));

  btnExport.addEventListener('click', async () => {
    if (!currentBlob) return;
    const size = el.querySelector('#export-size').value;

    // Export PNG
    try {
      setMsg('Exportando...', 'info');
      const fdPng = new FormData();
      const file = currentBlob instanceof File ? currentBlob : new File([currentBlob], 'image.png', { type: 'image/png' });
      fdPng.append('file', file);
      fdPng.append('size', size);
      const pngData = await postForm('/sticker/resize', fdPng);
      downloadPng.href = pngData.url;
      downloadPng.classList.remove('hidden');

      // Export WebP
      const fdWebp = new FormData();
      fdWebp.append('file', file);
      fdWebp.append('size', size);
      const webpData = await postForm('/sticker/export-webp', fdWebp);
      downloadWebp.href = webpData.url;
      downloadWebp.classList.remove('hidden');

      setMsg('Listos para descargar.', 'success');
    } catch (err) {
      setMsg(err.message, 'error');
    }
  });
}
