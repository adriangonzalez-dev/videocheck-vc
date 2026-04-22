import { processVideo, processGif, uint8ToBlob } from '../services/ffmpeg-wasm.js';

const DROP_SVG = `<svg class="drop-zone-icon" viewBox="0 0 40 40" fill="none">
  <rect x="4" y="8" width="28" height="22" rx="2" stroke="currentColor" stroke-width="1.5"/>
  <path d="M12 20L18 14L22 18L26 13L32 20" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M20 30V36M16 36H24" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
</svg>`;

export function render() {
  const el = document.getElementById('page-content');
  el.innerHTML = `
    <div class="page-header">
      <h1 class="page-title"><span class="page-title-accent">▶</span> Video Tools</h1>
      <p class="page-subtitle">Trim, recortar, rotar, escalar y convertir a GIF — procesado en el navegador (WASM)</p>
    </div>

    <!-- File upload -->
    <div class="card">
      <div class="card-title">Archivo de entrada</div>
      <div class="drop-zone" id="drop-zone">
        ${DROP_SVG}
        <div class="drop-zone-text">Arrastrá tu video aquí</div>
        <div class="drop-zone-hint">MP4, MOV, AVI, MKV, WebM</div>
        <div class="drop-zone-filename hidden" id="filename-label"></div>
        <input type="file" id="file-input" accept="video/*" />
      </div>
      <div id="video-wrap" class="video-player-wrap mt-4 hidden">
        <video id="video-player" controls></video>
      </div>
    </div>

    <!-- Trim -->
    <div class="card">
      <div class="card-title">Recorte temporal (Trim)</div>
      <div class="form-grid-2">
        <div class="form-group">
          <label class="form-label">Inicio (seg)</label>
          <input type="number" id="trim-start" class="input" value="0" min="0" step="0.1" />
        </div>
        <div class="form-group">
          <label class="form-label">Fin (seg, 0 = hasta el final)</label>
          <input type="number" id="trim-end" class="input" value="0" min="0" step="0.1" />
        </div>
      </div>
      <div class="btn-row mt-4">
        <button class="btn btn-ghost btn-sm" id="mark-start">↓ Marcar inicio</button>
        <button class="btn btn-ghost btn-sm" id="mark-end">↓ Marcar fin</button>
      </div>
    </div>

    <!-- Output config -->
    <div class="card">
      <div class="card-title">Configuración de salida</div>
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
      </div>

      <div class="section-toggle" id="adv-toggle">
        <span class="section-toggle-title">Opciones avanzadas H.264</span>
        <span class="section-toggle-arrow">▼</span>
      </div>
      <div id="adv-section" class="hidden">
        <div class="form-grid">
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
              <option value="3.1">3.1</option>
              <option value="3.2">3.2</option>
              <option value="4.0" selected>4.0</option>
              <option value="4.1">4.1</option>
              <option value="4.2">4.2</option>
              <option value="5.0">5.0</option>
              <option value="5.1">5.1</option>
              <option value="5.2">5.2</option>
            </select>
          </div>
        </div>
      </div>
    </div>

    <!-- Rotation + Audio -->
    <div class="card">
      <div class="card-title">Rotación y audio</div>
      <div class="form-grid-2">
        <div class="form-group">
          <label class="form-label">Rotación</label>
          <div class="radio-group">
            <label class="radio-label"><input type="radio" name="rotation" value="0" checked /> Sin rotar</label>
            <label class="radio-label"><input type="radio" name="rotation" value="90" /> 90° Izq</label>
            <label class="radio-label"><input type="radio" name="rotation" value="270" /> 90° Der</label>
            <label class="radio-label"><input type="radio" name="rotation" value="180" /> 180°</label>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Audio</label>
          <div class="checkbox-group">
            <input type="checkbox" id="keep-audio" checked />
            <span>Conservar audio original</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Grid division -->
    <div class="card">
      <div class="card-title">División en grilla</div>
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">Partes horizontales</label>
          <input type="number" id="h-parts" class="input" value="1" min="1" max="20" />
        </div>
        <div class="form-group">
          <label class="form-label">Partes verticales</label>
          <input type="number" id="v-parts" class="input" value="1" min="1" max="20" />
        </div>
      </div>
      <p class="text-muted mt-4" style="font-size:var(--text-xs)">Se procesarán todas las celdas de la grilla como archivos separados.</p>
    </div>

    <!-- Output mode -->
    <div class="card">
      <div class="card-title">Formato de salida</div>
      <div class="tabs" id="output-tabs">
        <button class="tab-btn active" data-mode="mp4">MP4 (H.264)</button>
        <button class="tab-btn" data-mode="gif">GIF animado</button>
      </div>
      <div id="gif-options" class="hidden">
        <div class="form-group">
          <label class="form-label">Calidad GIF</label>
          <select id="gif-quality" class="input" style="max-width:200px">
            <option value="high">Alta (256 colores)</option>
            <option value="medium" selected>Media (128 colores)</option>
            <option value="low">Baja (64 colores)</option>
          </select>
        </div>
      </div>
    </div>

    <!-- Process -->
    <div class="process-section">
      <button class="btn btn-primary btn-lg" id="process-btn" disabled>▶ Procesar</button>
      <span id="process-status"></span>
    </div>

    <div id="progress-wrap" class="progress-wrap hidden">
      <div class="progress-label">
        <span class="progress-status" id="progress-status-text">Procesando...</span>
        <span class="progress-pct" id="progress-pct">0%</span>
      </div>
      <div class="progress-bar-bg"><div class="progress-bar-fill" id="progress-fill"></div></div>
    </div>

    <div id="results" class="mt-5"></div>
  `;

  let currentFile = null;
  let outputMode = 'mp4';

  const dropZone      = el.querySelector('#drop-zone');
  const fileInput     = el.querySelector('#file-input');
  const filenameLabel = el.querySelector('#filename-label');
  const videoWrap     = el.querySelector('#video-wrap');
  const videoPlayer   = el.querySelector('#video-player');
  const processBtn    = el.querySelector('#process-btn');
  const progressWrap  = el.querySelector('#progress-wrap');
  const progressFill  = el.querySelector('#progress-fill');
  const progressPct   = el.querySelector('#progress-pct');
  const progressText  = el.querySelector('#progress-status-text');
  const results       = el.querySelector('#results');
  const advToggle     = el.querySelector('#adv-toggle');
  const advSection    = el.querySelector('#adv-section');
  const gifOptions    = el.querySelector('#gif-options');
  const outputTabs    = el.querySelector('#output-tabs');

  function setFile(file) {
    currentFile = file;
    filenameLabel.textContent = file.name;
    filenameLabel.classList.remove('hidden');
    dropZone.classList.add('has-file');
    processBtn.removeAttribute('disabled');
    const url = URL.createObjectURL(file);
    videoPlayer.src = url;
    videoWrap.classList.remove('hidden');
  }

  fileInput.addEventListener('change', e => e.target.files[0] && setFile(e.target.files[0]));

  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]);
  });

  el.querySelector('#mark-start').addEventListener('click', () => {
    el.querySelector('#trim-start').value = videoPlayer.currentTime.toFixed(2);
  });
  el.querySelector('#mark-end').addEventListener('click', () => {
    el.querySelector('#trim-end').value = videoPlayer.currentTime.toFixed(2);
  });

  advToggle.addEventListener('click', () => {
    advToggle.classList.toggle('open');
    advSection.classList.toggle('hidden');
  });

  outputTabs.addEventListener('click', e => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    outputTabs.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    outputMode = btn.dataset.mode;
    gifOptions.classList.toggle('hidden', outputMode !== 'gif');
  });

  function getConfig() {
    const trimStart = parseFloat(el.querySelector('#trim-start').value) || 0;
    const trimEnd   = parseFloat(el.querySelector('#trim-end').value)   || 0;
    const hParts    = parseInt(el.querySelector('#h-parts').value) || 1;
    const vParts    = parseInt(el.querySelector('#v-parts').value) || 1;
    const width     = parseInt(el.querySelector('#width').value)   || 1920;
    const height    = parseInt(el.querySelector('#height').value)  || 1080;
    const rotation  = parseInt(el.querySelector('input[name="rotation"]:checked').value) || 0;

    return {
      trimStart,
      trimDuration: trimEnd > trimStart ? trimEnd - trimStart : undefined,
      width,  height,  rotation,
      bitrate:    parseInt(el.querySelector('#bitrate').value) || 4000,
      fps:        parseInt(el.querySelector('#fps').value)     || 30,
      bufsize:    parseInt(el.querySelector('#bufsize').value) || 8192,
      profile:    el.querySelector('#profile').value,
      level:      el.querySelector('#level').value,
      keepAudio:  el.querySelector('#keep-audio').checked,
      gifQuality: el.querySelector('#gif-quality').value,
      hParts, vParts,
      cropW: Math.floor(width / hParts),
      cropH: Math.floor(height / vParts),
    };
  }

  processBtn.addEventListener('click', async () => {
    if (!currentFile) return;
    const config = getConfig();
    const isGif  = outputMode === 'gif';

    processBtn.setAttribute('disabled', '');
    progressWrap.classList.remove('hidden');
    results.innerHTML = '';

    const jobs = [];
    for (let row = 0; row < config.vParts; row++) {
      for (let col = 0; col < config.hParts; col++) {
        jobs.push({ row, col });
      }
    }

    const allResults = [];

    for (let i = 0; i < jobs.length; i++) {
      const { row, col } = jobs[i];
      const jobConfig = { ...config };

      if (config.hParts > 1 || config.vParts > 1) {
        jobConfig.crop = {
          w: config.cropW, h: config.cropH,
          x: col * config.cropW,
          y: row * config.cropH,
        };
      }

      progressText.textContent = `Procesando segmento ${i + 1}/${jobs.length}...`;

      try {
        const onProg = pct => {
          const overall = ((i + pct / 100) / jobs.length) * 100;
          progressFill.style.width = `${overall}%`;
          progressPct.textContent  = `${overall.toFixed(1)}%`;
        };

        let data, mime, ext;
        if (isGif) {
          data = await processGif(currentFile, jobConfig, onProg);
          mime = 'image/gif'; ext = 'gif';
        } else {
          data = await processVideo(currentFile, jobConfig, onProg);
          mime = 'video/mp4'; ext = 'mp4';
        }

        const blob     = uint8ToBlob(data, mime);
        const url      = URL.createObjectURL(blob);
        const baseName = currentFile.name.replace(/\.[^.]+$/, '');
        const suffix   = jobs.length > 1 ? `_r${row}c${col}` : '';
        allResults.push({ url, name: `${baseName}${suffix}.${ext}` });
      } catch (err) {
        allResults.push({ error: err.message, job: `r${row}c${col}` });
      }
    }

    progressFill.style.width = '100%';
    progressPct.textContent  = '100%';
    progressText.textContent = 'Completado';

    results.innerHTML = allResults.map(r => r.error
      ? `<div class="msg msg-error">Error en ${r.job}: ${r.error}</div>`
      : `<div class="result-box">
           <div class="result-info">
             <span class="result-label">Resultado</span>
             <span class="result-filename">${r.name}</span>
           </div>
           <a href="${r.url}" download="${r.name}" class="btn btn-primary">↓ Descargar</a>
         </div>`
    ).join('');

    processBtn.removeAttribute('disabled');
  });
}
