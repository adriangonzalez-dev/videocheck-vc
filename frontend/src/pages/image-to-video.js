import { streamForm } from '../services/api.js';

const MODES = {
  static:     { label: 'Estática', endpoint: '/image-to-video/static' },
  'ken-burns':{ label: 'Ken Burns', endpoint: '/image-to-video/ken-burns' },
  breathing:  { label: 'Breathing', endpoint: '/image-to-video/breathing' },
  slideshow:  { label: 'Slideshow', endpoint: '/image-to-video/slideshow' },
  'with-audio':{ label: '+ Audio', endpoint: '/image-to-video/with-audio' },
  'title-card':{ label: 'Title Card', endpoint: '/image-to-video/title-card' },
};

export function render() {
  const el = document.getElementById('page-content');
  el.innerHTML = `
    <div class="page-header">
      <h1 class="page-title"><span class="page-title-accent">◈</span> Imagen → Video</h1>
      <p class="page-subtitle">Convertí imágenes a MP4 con efectos — Ken Burns, Slideshow, Breathing y más</p>
    </div>

    <div class="card">
      <div class="card-title">Modo</div>
      <div class="tabs" id="mode-tabs">
        ${Object.entries(MODES).map(([k,v]) => `<button class="tab-btn ${k==='static'?'active':''}" data-mode="${k}">${v.label}</button>`).join('')}
      </div>
    </div>

    <!-- File inputs -->
    <div class="card" id="file-card">
      <div class="card-title">Imagen(es)</div>
      <div class="drop-zone" id="drop-zone">
        <svg class="drop-zone-icon" viewBox="0 0 40 40" fill="none">
          <rect x="4" y="6" width="32" height="28" rx="2" stroke="currentColor" stroke-width="1.5"/>
          <circle cx="14" cy="14" r="3" stroke="currentColor" stroke-width="1.5"/>
          <path d="M4 24L12 18L18 22L26 15L36 24" stroke="currentColor" stroke-width="1.5"/>
        </svg>
        <div class="drop-zone-text">Arrastrá imagen(es) aquí</div>
        <div class="drop-zone-hint">JPG, PNG, WebP — para Slideshow seleccioná múltiples</div>
        <div class="drop-zone-filename hidden" id="filename-label"></div>
        <input type="file" id="file-input" accept="image/*" multiple />
      </div>
      <!-- Audio input (hidden unless with-audio mode) -->
      <div id="audio-card" class="hidden mt-4">
        <div class="drop-zone" id="audio-drop">
          <div class="drop-zone-text">Archivo de audio</div>
          <div class="drop-zone-hint">MP3, WAV, AAC, OGG</div>
          <div class="drop-zone-filename hidden" id="audio-filename"></div>
          <input type="file" id="audio-input" accept="audio/*" />
        </div>
      </div>
    </div>

    <!-- Presets -->
    <div class="card">
      <div class="card-title">Presets de salida</div>
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">Ancho (px)</label>
          <input type="number" id="width" class="input" value="1920" min="2" max="3840" />
        </div>
        <div class="form-group">
          <label class="form-label">Alto (px)</label>
          <input type="number" id="height" class="input" value="1080" min="2" max="2160" />
        </div>
        <div class="form-group">
          <label class="form-label">Duración (seg)</label>
          <input type="number" id="duration" class="input" value="5" min="0.5" max="300" step="0.5" />
        </div>
        <div class="form-group">
          <label class="form-label">FPS</label>
          <input type="number" id="fps" class="input" value="30" min="1" max="60" />
        </div>
        <div class="form-group">
          <label class="form-label">Bitrate (kbps)</label>
          <input type="number" id="bitrate" class="input" value="4000" min="100" max="10000" />
        </div>
        <div class="form-group">
          <label class="form-label">Buffer (KB)</label>
          <input type="number" id="bufsize" class="input" value="8192" min="1024" max="65536" />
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
            <option value="4.2">4.2</option>
            <option value="5.0">5.0</option>
            <option value="5.1">5.1</option>
          </select>
        </div>
      </div>
    </div>

    <!-- Mode-specific options -->
    <div class="card" id="mode-options"></div>

    <div class="process-section">
      <button class="btn btn-primary btn-lg" id="process-btn" disabled>▶ Generar Video</button>
      <span id="status-badge"></span>
    </div>

    <div id="progress-wrap" class="progress-wrap hidden">
      <div class="progress-label">
        <span class="progress-status" id="progress-text">Generando...</span>
        <span class="progress-pct" id="progress-pct">0%</span>
      </div>
      <div class="progress-bar-bg"><div class="progress-bar-fill" id="progress-fill"></div></div>
    </div>
    <div id="result" class="mt-5"></div>
  `;

  let currentMode = 'static';
  let files = [];
  let audioFile = null;

  const processBtn  = el.querySelector('#process-btn');
  const progressWrap = el.querySelector('#progress-wrap');
  const progressFill = el.querySelector('#progress-fill');
  const progressPct  = el.querySelector('#progress-pct');
  const progressText = el.querySelector('#progress-text');
  const result       = el.querySelector('#result');
  const modeOptions  = el.querySelector('#mode-options');
  const audioCard    = el.querySelector('#audio-card');

  function updateModeOptions() {
    const durationRow = el.querySelector('#duration').closest('.form-group');

    if (currentMode === 'title-card') {
      modeOptions.innerHTML = `
        <div class="card-title">Title Card</div>
        <div class="form-grid">
          <div class="form-group" style="grid-column:1/-1">
            <label class="form-label">Texto</label>
            <input type="text" id="tc-text" class="input" placeholder="Tu título aquí" />
          </div>
          <div class="form-group">
            <label class="form-label">Tamaño fuente</label>
            <input type="number" id="tc-font-size" class="input" value="80" />
          </div>
          <div class="form-group">
            <label class="form-label">Color texto</label>
            <input type="color" id="tc-font-color" value="#ffffff" style="height:38px;padding:2px 4px" class="input"/>
          </div>
          <div class="form-group">
            <label class="form-label">Color fondo</label>
            <input type="color" id="tc-bg-color" value="#000000" style="height:38px;padding:2px 4px" class="input"/>
          </div>
        </div>`;
    } else if (currentMode === 'ken-burns') {
      modeOptions.innerHTML = `
        <div class="card-title">Ken Burns — Opciones</div>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">Zoom inicial</label>
            <input type="number" id="zoom-from" class="input" value="1.0" min="0.5" max="3" step="0.05" />
          </div>
          <div class="form-group">
            <label class="form-label">Zoom final</label>
            <input type="number" id="zoom-to" class="input" value="1.3" min="0.5" max="3" step="0.05" />
          </div>
          <div class="form-group">
            <label class="form-label">Pan X (-1 a 1)</label>
            <input type="number" id="pan-x" class="input" value="0" min="-1" max="1" step="0.1" />
          </div>
          <div class="form-group">
            <label class="form-label">Pan Y (-1 a 1)</label>
            <input type="number" id="pan-y" class="input" value="0" min="-1" max="1" step="0.1" />
          </div>
        </div>`;
    } else if (currentMode === 'breathing') {
      modeOptions.innerHTML = `
        <div class="card-title">Breathing — Opciones</div>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">Zoom mínimo</label>
            <input type="number" id="zoom-min" class="input" value="1.0" step="0.01" />
          </div>
          <div class="form-group">
            <label class="form-label">Zoom máximo</label>
            <input type="number" id="zoom-max" class="input" value="1.08" step="0.01" />
          </div>
          <div class="form-group">
            <label class="form-label">Ciclos</label>
            <input type="number" id="cycles" class="input" value="2" min="0.5" max="20" step="0.5" />
          </div>
        </div>`;
    } else if (currentMode === 'slideshow') {
      modeOptions.innerHTML = `
        <div class="card-title">Slideshow — Opciones</div>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">Duración por slide (seg)</label>
            <input type="number" id="slide-duration" class="input" value="3" min="0.5" max="30" step="0.5" />
          </div>
          <div class="form-group">
            <label class="form-label">Transición (seg)</label>
            <input type="number" id="transition" class="input" value="0.5" min="0.1" max="3" step="0.1" />
          </div>
        </div>`;
    } else {
      modeOptions.innerHTML = '';
    }
  }

  function setFiles(newFiles) {
    files = Array.from(newFiles);
    const label = el.querySelector('#filename-label');
    label.textContent = files.length === 1 ? files[0].name : `${files.length} imágenes seleccionadas`;
    label.classList.remove('hidden');
    el.querySelector('#drop-zone').classList.add('has-file');
    processBtn.removeAttribute('disabled');
  }

  el.querySelector('#file-input').addEventListener('change', e => e.target.files.length && setFiles(e.target.files));
  const dropZone = el.querySelector('#drop-zone');
  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    if (e.dataTransfer.files.length) setFiles(e.dataTransfer.files);
  });

  el.querySelector('#audio-input').addEventListener('change', e => {
    if (e.target.files[0]) {
      audioFile = e.target.files[0];
      const label = el.querySelector('#audio-filename');
      label.textContent = audioFile.name;
      label.classList.remove('hidden');
    }
  });

  el.querySelector('#mode-tabs').addEventListener('click', e => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    el.querySelectorAll('#mode-tabs .tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentMode = btn.dataset.mode;
    audioCard.classList.toggle('hidden', currentMode !== 'with-audio');
    el.querySelector('#file-input').multiple = currentMode === 'slideshow';
    el.querySelector('#duration').closest('.form-group').classList.toggle('hidden', currentMode === 'slideshow' || currentMode === 'with-audio');
    updateModeOptions();
  });

  processBtn.addEventListener('click', async () => {
    if (!files.length && currentMode !== 'title-card') return;

    const fd = new FormData();
    const mode = MODES[currentMode];

    const w       = parseInt(el.querySelector('#width').value) || 1920;
    const h       = parseInt(el.querySelector('#height').value) || 1080;
    const fps     = parseInt(el.querySelector('#fps').value) || 30;
    const bitrate = parseInt(el.querySelector('#bitrate').value) || 4000;
    const bufsize = parseInt(el.querySelector('#bufsize').value) || 8192;
    const profile = el.querySelector('#profile').value;
    const level   = el.querySelector('#level').value;

    fd.append('width', w); fd.append('height', h);
    fd.append('fps', fps); fd.append('bitrate', bitrate);
    fd.append('bufsize', bufsize); fd.append('profile', profile); fd.append('level', level);

    if (currentMode === 'slideshow') {
      files.forEach(f => fd.append('files', f));
      fd.append('slide_duration', el.querySelector('#slide-duration')?.value || 3);
      fd.append('transition', el.querySelector('#transition')?.value || 0.5);
    } else if (currentMode === 'with-audio') {
      fd.append('image', files[0]);
      if (audioFile) fd.append('audio', audioFile);
    } else if (currentMode === 'title-card') {
      const col = el.querySelector('#tc-bg-color')?.value?.slice(1) || '000000';
      fd.append('duration', el.querySelector('#duration').value);
      fd.append('text', el.querySelector('#tc-text')?.value || '');
      fd.append('font_size', el.querySelector('#tc-font-size')?.value || 80);
      fd.append('font_color', el.querySelector('#tc-font-color')?.value || 'white');
      fd.append('bg_color', `0x${col}`);
    } else {
      fd.append('file', files[0]);
      fd.append('duration', el.querySelector('#duration').value);
      if (currentMode === 'ken-burns') {
        fd.append('zoom_from', el.querySelector('#zoom-from')?.value || 1.0);
        fd.append('zoom_to',   el.querySelector('#zoom-to')?.value   || 1.3);
        fd.append('pan_x',     el.querySelector('#pan-x')?.value     || 0);
        fd.append('pan_y',     el.querySelector('#pan-y')?.value     || 0);
      } else if (currentMode === 'breathing') {
        fd.append('zoom_min', el.querySelector('#zoom-min')?.value || 1.0);
        fd.append('zoom_max', el.querySelector('#zoom-max')?.value || 1.08);
        fd.append('cycles',   el.querySelector('#cycles')?.value   || 2);
      }
    }

    processBtn.setAttribute('disabled', '');
    progressWrap.classList.remove('hidden');
    result.innerHTML = '';

    try {
      const url = await streamForm(mode.endpoint, fd, pct => {
        progressFill.style.width = `${pct}%`;
        progressPct.textContent  = `${pct.toFixed(1)}%`;
      });

      progressFill.style.width = '100%';
      progressPct.textContent  = '100%';
      progressText.textContent = 'Completado';

      result.innerHTML = `
        <div class="result-box">
          <div class="result-info">
            <span class="result-label">Video generado</span>
            <span class="result-filename">output.mp4</span>
          </div>
          <a href="${url}" download="output.mp4" class="btn btn-primary">↓ Descargar</a>
        </div>`;
    } catch (err) {
      result.innerHTML = `<div class="msg msg-error">${err.message}</div>`;
    } finally {
      processBtn.removeAttribute('disabled');
    }
  });

  updateModeOptions();
}
