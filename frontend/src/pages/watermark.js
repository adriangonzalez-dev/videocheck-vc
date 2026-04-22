import { streamForm, postForm } from '../services/api.js';

const POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'];

export function render() {
  const el = document.getElementById('page-content');
  el.innerHTML = `
    <div class="page-header">
      <h1 class="page-title"><span class="page-title-accent">△</span> Marca de Agua</h1>
      <p class="page-subtitle">Texto o logo sobre video e imagen — procesado en el servidor</p>
    </div>

    <!-- Target type -->
    <div class="card">
      <div class="card-title">Tipo de archivo</div>
      <div class="tabs" id="target-tabs">
        <button class="tab-btn active" data-target="video">Video</button>
        <button class="tab-btn" data-target="image">Imagen</button>
      </div>
    </div>

    <!-- Main file upload -->
    <div class="card">
      <div class="card-title" id="file-card-title">Video de entrada</div>
      <div class="drop-zone" id="drop-zone">
        <svg class="drop-zone-icon" viewBox="0 0 40 40" fill="none">
          <rect x="4" y="8" width="28" height="22" rx="2" stroke="currentColor" stroke-width="1.5"/>
          <path d="M32 8L40 4V24L32 20" stroke="currentColor" stroke-width="1.5"/>
        </svg>
        <div class="drop-zone-text" id="drop-hint">Arrastrá tu video aquí</div>
        <div class="drop-zone-filename hidden" id="main-filename"></div>
        <input type="file" id="file-input" accept="video/*" />
      </div>
    </div>

    <!-- Watermark type -->
    <div class="card">
      <div class="card-title">Tipo de marca de agua</div>
      <div class="tabs" id="wm-tabs">
        <button class="tab-btn active" data-wm="text">Texto</button>
        <button class="tab-btn" data-wm="image">Logo / Imagen</button>
      </div>

      <!-- Text watermark options -->
      <div id="text-opts">
        <div class="form-grid mt-4">
          <div class="form-group" style="grid-column:1/-1">
            <label class="form-label">Texto</label>
            <input type="text" id="wm-text" class="input" value="VideoCheck" />
          </div>
          <div class="form-group">
            <label class="form-label">Tamaño fuente</label>
            <input type="number" id="wm-font-size" class="input" value="36" min="8" max="200" />
          </div>
          <div class="form-group">
            <label class="form-label">Color</label>
            <input type="color" id="wm-color" value="#ffffff" style="height:38px;padding:2px 4px" class="input" />
          </div>
        </div>
      </div>

      <!-- Image watermark options -->
      <div id="image-opts" class="hidden mt-4">
        <div class="drop-zone" id="logo-zone" style="padding:var(--space-5)">
          <div class="drop-zone-text">Logo / imagen PNG</div>
          <div class="drop-zone-filename hidden" id="logo-filename"></div>
          <input type="file" id="logo-input" accept="image/*" />
        </div>
        <div class="form-group mt-4">
          <label class="form-label">Escala (0.05–0.5)</label>
          <input type="number" id="wm-scale" class="input" value="0.15" min="0.05" max="0.5" step="0.01" style="max-width:150px" />
        </div>
      </div>

      <!-- Common options -->
      <div class="form-grid mt-4">
        <div class="form-group">
          <label class="form-label">Posición</label>
          <select id="wm-position" class="input">
            ${POSITIONS.map(p => `<option value="${p}"${p==='bottom-right'?' selected':''}>${p.replace('-',' ')}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Opacidad (0–1)</label>
          <input type="number" id="wm-opacity" class="input" value="0.7" min="0.1" max="1" step="0.05" />
        </div>
      </div>
    </div>

    <!-- Video output options (hidden for image) -->
    <div class="card" id="video-opts-card">
      <div class="card-title">Opciones de video</div>
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">Bitrate (kbps)</label>
          <input type="number" id="bitrate" class="input" value="4000" />
        </div>
        <div class="form-group">
          <label class="form-label">FPS</label>
          <input type="number" id="fps" class="input" value="30" />
        </div>
        <div class="form-group">
          <label class="form-label">Profile</label>
          <select id="profile" class="input">
            <option value="baseline" selected>Baseline</option>
            <option value="main">Main</option>
            <option value="high">High</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Level</label>
          <select id="level" class="input">
            <option value="3.0">3.0</option>
            <option value="4.0" selected>4.0</option>
            <option value="5.0">5.0</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Audio</label>
          <div class="checkbox-group">
            <input type="checkbox" id="keep-audio" checked />
            <span>Conservar audio</span>
          </div>
        </div>
      </div>
    </div>

    <div class="process-section">
      <button class="btn btn-primary btn-lg" id="process-btn" disabled>▶ Aplicar marca</button>
    </div>

    <div id="progress-wrap" class="progress-wrap hidden">
      <div class="progress-label">
        <span class="progress-status">Procesando...</span>
        <span class="progress-pct" id="progress-pct">0%</span>
      </div>
      <div class="progress-bar-bg"><div class="progress-bar-fill" id="progress-fill"></div></div>
    </div>
    <div id="result" class="mt-5"></div>
  `;

  let mainFile = null;
  let logoFile = null;
  let targetType = 'video';
  let wmType = 'text';

  const processBtn  = el.querySelector('#process-btn');
  const progressWrap = el.querySelector('#progress-wrap');
  const progressFill = el.querySelector('#progress-fill');
  const progressPct  = el.querySelector('#progress-pct');
  const result       = el.querySelector('#result');
  const dropZone     = el.querySelector('#drop-zone');
  const fileInput    = el.querySelector('#file-input');
  const videoOptsCard= el.querySelector('#video-opts-card');
  const dropHint     = el.querySelector('#drop-hint');
  const fileCardTitle= el.querySelector('#file-card-title');
  const textOpts     = el.querySelector('#text-opts');
  const imageOpts    = el.querySelector('#image-opts');

  function setMainFile(file) {
    mainFile = file;
    el.querySelector('#main-filename').textContent = file.name;
    el.querySelector('#main-filename').classList.remove('hidden');
    dropZone.classList.add('has-file');
    processBtn.removeAttribute('disabled');
  }

  fileInput.addEventListener('change', e => e.target.files[0] && setMainFile(e.target.files[0]));
  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    if (e.dataTransfer.files[0]) setMainFile(e.dataTransfer.files[0]);
  });

  el.querySelector('#logo-input').addEventListener('change', e => {
    if (e.target.files[0]) {
      logoFile = e.target.files[0];
      el.querySelector('#logo-filename').textContent = logoFile.name;
      el.querySelector('#logo-filename').classList.remove('hidden');
    }
  });

  el.querySelector('#target-tabs').addEventListener('click', e => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    el.querySelectorAll('#target-tabs .tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    targetType = btn.dataset.target;
    const isVideo = targetType === 'video';
    fileInput.accept = isVideo ? 'video/*' : 'image/*';
    dropHint.textContent = isVideo ? 'Arrastrá tu video aquí' : 'Arrastrá tu imagen aquí';
    fileCardTitle.textContent = isVideo ? 'Video de entrada' : 'Imagen de entrada';
    videoOptsCard.classList.toggle('hidden', !isVideo);
    mainFile = null;
    processBtn.setAttribute('disabled', '');
    dropZone.classList.remove('has-file');
    el.querySelector('#main-filename').classList.add('hidden');
  });

  el.querySelector('#wm-tabs').addEventListener('click', e => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    el.querySelectorAll('#wm-tabs .tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    wmType = btn.dataset.wm;
    textOpts.classList.toggle('hidden', wmType !== 'text');
    imageOpts.classList.toggle('hidden', wmType !== 'image');
  });

  processBtn.addEventListener('click', async () => {
    if (!mainFile) return;

    const fd = new FormData();
    fd.append('file', mainFile);
    fd.append('position', el.querySelector('#wm-position').value);
    fd.append('opacity',  el.querySelector('#wm-opacity').value);

    let endpoint, isStream;

    if (targetType === 'video') {
      fd.append('bitrate', el.querySelector('#bitrate').value);
      fd.append('fps',     el.querySelector('#fps').value);
      fd.append('profile', el.querySelector('#profile').value);
      fd.append('level',   el.querySelector('#level').value);
      fd.append('keep_audio', el.querySelector('#keep-audio').checked);

      if (wmType === 'text') {
        fd.append('text',      el.querySelector('#wm-text').value);
        fd.append('font_size', el.querySelector('#wm-font-size').value);
        fd.append('color',     el.querySelector('#wm-color').value);
        endpoint = '/watermark/video-text';
      } else {
        if (!logoFile) return;
        fd.append('wm_image', logoFile);
        fd.append('scale',    el.querySelector('#wm-scale').value);
        endpoint = '/watermark/video-image';
      }
      isStream = true;
    } else {
      if (wmType === 'text') {
        fd.append('text',      el.querySelector('#wm-text').value);
        fd.append('font_size', el.querySelector('#wm-font-size').value);
        fd.append('color',     el.querySelector('#wm-color').value);
        endpoint = '/watermark/image-text';
      } else {
        if (!logoFile) return;
        fd.append('logo',  logoFile);
        fd.append('scale', el.querySelector('#wm-scale').value);
        endpoint = '/watermark/image-logo';
      }
      isStream = false;
    }

    processBtn.setAttribute('disabled', '');
    progressWrap.classList.remove('hidden');
    result.innerHTML = '';

    try {
      let url;
      if (isStream) {
        url = await streamForm(endpoint, fd, pct => {
          progressFill.style.width = `${pct}%`;
          progressPct.textContent  = `${pct.toFixed(1)}%`;
        });
      } else {
        progressFill.classList.add('indeterminate');
        const data = await postForm(endpoint, fd);
        progressFill.classList.remove('indeterminate');
        url = data.url;
      }

      progressFill.style.width = '100%';
      progressPct.textContent  = '100%';

      const ext  = targetType === 'video' ? 'mp4' : 'jpg';
      const name = mainFile.name.replace(/\.[^.]+$/, '') + `_wm.${ext}`;
      result.innerHTML = `
        <div class="result-box">
          <div class="result-info">
            <span class="result-label">Resultado</span>
            <span class="result-filename">${name}</span>
          </div>
          <a href="${url}" download="${name}" class="btn btn-primary">↓ Descargar</a>
        </div>`;
    } catch (err) {
      result.innerHTML = `<div class="msg msg-error">${err.message}</div>`;
    } finally {
      processBtn.removeAttribute('disabled');
    }
  });
}
