import { streamForm } from '../services/api.js';

export function render() {
  const el = document.getElementById('page-content');
  el.innerHTML = `
    <div class="page-header">
      <h1 class="page-title"><span class="page-title-accent">◎</span> Estabilización</h1>
      <p class="page-subtitle">Corrección de vibración 2-pass con vidstab — imposible en el navegador</p>
    </div>

    <div class="card">
      <div class="card-title">Video de entrada</div>
      <div class="drop-zone" id="drop-zone">
        <svg class="drop-zone-icon" viewBox="0 0 40 40" fill="none">
          <rect x="4" y="8" width="28" height="22" rx="2" stroke="currentColor" stroke-width="1.5"/>
          <path d="M12 19L18 14L22 18L26 13L32 19" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          <path d="M20 30V36M16 36H24" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
        <div class="drop-zone-text">Arrastrá tu video aquí</div>
        <div class="drop-zone-hint">MP4, MOV, AVI, MKV</div>
        <div class="drop-zone-filename hidden" id="filename"></div>
        <input type="file" id="file-input" accept="video/*" />
      </div>
    </div>

    <div class="card">
      <div class="card-title">Parámetros</div>
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">Shakiness (1-10)</label>
          <input type="range" id="shakiness" min="1" max="10" value="5" />
          <span id="shakiness-val" class="text-accent" style="font-size:var(--text-sm)">5</span>
        </div>
        <div class="form-group">
          <label class="form-label">Smoothing (frames)</label>
          <input type="range" id="smoothing" min="1" max="100" value="10" />
          <span id="smoothing-val" class="text-accent" style="font-size:var(--text-sm)">10</span>
        </div>
        <div class="form-group">
          <label class="form-label">Zoom compensación (%)</label>
          <input type="number" id="zoom" class="input" value="0" min="-50" max="50" step="1" />
        </div>
      </div>
      <div class="form-grid mt-4">
        <div class="form-group">
          <label class="form-label">Bitrate (kbps)</label>
          <input type="number" id="bitrate" class="input" value="4000" min="100" max="10000" />
        </div>
        <div class="form-group">
          <label class="form-label">FPS</label>
          <input type="number" id="fps" class="input" value="30" min="1" max="60" />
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
      <div class="msg msg-info mt-4">
        <strong>Pass 1:</strong> análisis de movimiento (vidstabdetect) —
        <strong>Pass 2:</strong> corrección + sharpening (vidstabtransform + unsharp)
      </div>
    </div>

    <div class="process-section">
      <button class="btn btn-primary btn-lg" id="process-btn" disabled>▶ Estabilizar</button>
    </div>

    <div id="progress-wrap" class="progress-wrap hidden">
      <div class="progress-label">
        <span class="progress-status" id="progress-text">Analizando movimiento...</span>
        <span class="progress-pct" id="progress-pct">0%</span>
      </div>
      <div class="progress-bar-bg"><div class="progress-bar-fill" id="progress-fill"></div></div>
    </div>
    <div id="result" class="mt-5"></div>
  `;

  let currentFile = null;
  const processBtn   = el.querySelector('#process-btn');
  const progressWrap = el.querySelector('#progress-wrap');
  const progressFill = el.querySelector('#progress-fill');
  const progressPct  = el.querySelector('#progress-pct');
  const progressText = el.querySelector('#progress-text');
  const result       = el.querySelector('#result');
  const dropZone     = el.querySelector('#drop-zone');

  [['#shakiness', '#shakiness-val'], ['#smoothing', '#smoothing-val']].forEach(([inp, out]) => {
    const i = el.querySelector(inp), o = el.querySelector(out);
    i.addEventListener('input', () => o.textContent = i.value);
  });

  function setFile(file) {
    currentFile = file;
    const label = el.querySelector('#filename');
    label.textContent = file.name;
    label.classList.remove('hidden');
    dropZone.classList.add('has-file');
    processBtn.removeAttribute('disabled');
  }

  el.querySelector('#file-input').addEventListener('change', e => e.target.files[0] && setFile(e.target.files[0]));
  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]);
  });

  processBtn.addEventListener('click', async () => {
    if (!currentFile) return;

    const fd = new FormData();
    fd.append('file', currentFile);
    fd.append('shakiness', el.querySelector('#shakiness').value);
    fd.append('smoothing', el.querySelector('#smoothing').value);
    fd.append('zoom',      el.querySelector('#zoom').value);
    fd.append('bitrate',   el.querySelector('#bitrate').value);
    fd.append('fps',       el.querySelector('#fps').value);
    fd.append('profile',   el.querySelector('#profile').value);
    fd.append('level',     el.querySelector('#level').value);
    fd.append('keep_audio', el.querySelector('#keep-audio').checked);

    processBtn.setAttribute('disabled', '');
    progressWrap.classList.remove('hidden');
    progressText.textContent = 'Pass 1: analizando movimiento...';
    result.innerHTML = '';

    try {
      const url = await streamForm('/stabilize/process', fd, pct => {
        progressFill.style.width = `${pct}%`;
        progressPct.textContent  = `${pct.toFixed(1)}%`;
        if (pct > 50) progressText.textContent = 'Pass 2: aplicando corrección...';
      });

      progressFill.style.width = '100%';
      progressPct.textContent  = '100%';
      progressText.textContent = 'Estabilizado';

      const name = currentFile.name.replace(/\.[^.]+$/, '') + '_stable.mp4';
      result.innerHTML = `
        <div class="result-box">
          <div class="result-info">
            <span class="result-label">Video estabilizado</span>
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
