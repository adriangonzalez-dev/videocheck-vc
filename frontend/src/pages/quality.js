import { postForm } from '../services/api.js';

export function render() {
  const el = document.getElementById('page-content');
  el.innerHTML = `
    <div class="page-header">
      <h1 class="page-title"><span class="page-title-accent">▲</span> Análisis de Calidad</h1>
      <p class="page-subtitle">VMAF, SSIM y PSNR — compará un video procesado contra su referencia original</p>
    </div>

    <div class="card">
      <div class="card-title">Videos a comparar</div>
      <div class="form-grid-2">
        <div>
          <div class="form-label mb-4">Referencia (original)</div>
          <div class="drop-zone" id="ref-zone">
            <svg class="drop-zone-icon" viewBox="0 0 40 40" fill="none">
              <rect x="4" y="8" width="28" height="22" rx="2" stroke="currentColor" stroke-width="1.5"/>
              <circle cx="18" cy="19" r="5" stroke="currentColor" stroke-width="1.5"/>
              <path d="M21 19L26 23" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
            <div class="drop-zone-text">Video referencia</div>
            <div class="drop-zone-filename hidden" id="ref-name"></div>
            <input type="file" id="ref-input" accept="video/*" />
          </div>
        </div>
        <div>
          <div class="form-label mb-4">Distorted (procesado)</div>
          <div class="drop-zone" id="dist-zone">
            <svg class="drop-zone-icon" viewBox="0 0 40 40" fill="none">
              <rect x="4" y="8" width="28" height="22" rx="2" stroke="currentColor" stroke-width="1.5"/>
              <path d="M10 19L16 14L20 18L26 12L32 19" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
            <div class="drop-zone-text">Video procesado</div>
            <div class="drop-zone-filename hidden" id="dist-name"></div>
            <input type="file" id="dist-input" accept="video/*" />
          </div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">Métricas</div>
      <div class="radio-group">
        <label class="radio-label"><input type="checkbox" id="run-vmaf" checked /> VMAF</label>
        <label class="radio-label"><input type="checkbox" id="run-ssim" checked /> SSIM</label>
        <label class="radio-label"><input type="checkbox" id="run-psnr" checked /> PSNR</label>
      </div>
      <div class="msg msg-info mt-4">
        VMAF requiere que FFmpeg esté compilado con libvmaf. SSIM y PSNR son universalmente soportados.
      </div>
    </div>

    <div class="process-section">
      <button class="btn btn-primary btn-lg" id="analyze-btn" disabled>▶ Analizar</button>
      <div class="progress-bar-fill indeterminate hidden" id="loading-bar" style="height:3px;width:100%;border-radius:2px;background:var(--accent)"></div>
    </div>

    <div id="results" class="mt-5"></div>
  `;

  let refFile = null, distFile = null;
  const analyzeBtn = el.querySelector('#analyze-btn');
  const results    = el.querySelector('#results');

  function checkReady() {
    if (refFile && distFile) analyzeBtn.removeAttribute('disabled');
  }

  function setupDrop(zoneId, inputId, nameId, onFile) {
    const zone  = el.querySelector(`#${zoneId}`);
    const input = el.querySelector(`#${inputId}`);
    const name  = el.querySelector(`#${nameId}`);

    input.addEventListener('change', e => {
      if (!e.target.files[0]) return;
      const f = e.target.files[0];
      name.textContent = f.name;
      name.classList.remove('hidden');
      zone.classList.add('has-file');
      onFile(f);
      checkReady();
    });
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag-over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', e => {
      e.preventDefault();
      zone.classList.remove('drag-over');
      if (!e.dataTransfer.files[0]) return;
      const f = e.dataTransfer.files[0];
      name.textContent = f.name;
      name.classList.remove('hidden');
      zone.classList.add('has-file');
      onFile(f);
      checkReady();
    });
  }

  setupDrop('ref-zone',  'ref-input',  'ref-name',  f => { refFile  = f; });
  setupDrop('dist-zone', 'dist-input', 'dist-name', f => { distFile = f; });

  analyzeBtn.addEventListener('click', async () => {
    if (!refFile || !distFile) return;

    const fd = new FormData();
    fd.append('reference',  refFile);
    fd.append('distorted',  distFile);
    fd.append('run_vmaf', el.querySelector('#run-vmaf').checked);
    fd.append('run_ssim', el.querySelector('#run-ssim').checked);
    fd.append('run_psnr', el.querySelector('#run-psnr').checked);

    analyzeBtn.setAttribute('disabled', '');
    results.innerHTML = `<div class="msg msg-info">Analizando... esto puede tardar varios minutos dependiendo del tamaño del video.</div>`;

    try {
      const data = await postForm('/quality/analyze', fd);
      renderResults(data);
    } catch (err) {
      results.innerHTML = `<div class="msg msg-error">${err.message}</div>`;
    } finally {
      analyzeBtn.removeAttribute('disabled');
    }
  });

  function scoreColor(metric, value) {
    if (value === null || value === undefined) return 'var(--text-muted)';
    if (metric === 'vmaf') {
      if (value >= 93) return 'var(--success)';
      if (value >= 75) return 'var(--warning)';
      return 'var(--error)';
    }
    if (metric === 'ssim') {
      if (value >= 0.95) return 'var(--success)';
      if (value >= 0.80) return 'var(--warning)';
      return 'var(--error)';
    }
    if (metric === 'psnr') {
      if (value >= 40) return 'var(--success)';
      if (value >= 30) return 'var(--warning)';
      return 'var(--error)';
    }
    return 'var(--accent)';
  }

  function scoreLabel(metric, value) {
    if (value === null || value === undefined) return 'N/A';
    if (metric === 'vmaf') {
      if (value >= 93) return 'Excelente';
      if (value >= 75) return 'Buena';
      return 'Baja';
    }
    if (metric === 'ssim') {
      if (value >= 0.95) return 'Excelente';
      if (value >= 0.80) return 'Buena';
      return 'Baja';
    }
    if (metric === 'psnr') {
      if (value >= 40) return 'Excelente';
      if (value >= 30) return 'Aceptable';
      return 'Baja';
    }
    return '';
  }

  function renderResults(data) {
    if (data.vmaf_error) {
      results.innerHTML += `<div class="msg msg-error">VMAF: ${data.vmaf_error}</div>`;
    }

    const metrics = [
      { key: 'vmaf', label: 'VMAF', desc: 'Video MOS (0–100). >93 = transparente', fmt: v => v?.toFixed(2) ?? '—', range: '0–100' },
      { key: 'ssim', label: 'SSIM', desc: 'Similitud estructural (0–1). >0.95 = excelente', fmt: v => v?.toFixed(4) ?? '—', range: '0–1' },
      { key: 'psnr', label: 'PSNR', desc: 'Relación señal/ruido (dB). >40dB = excelente', fmt: v => v?.toFixed(2) + ' dB' ?? '—', range: 'dB' },
    ];

    const cards = metrics.map(m => {
      const val = data[m.key];
      const color = scoreColor(m.key, val);
      const label = scoreLabel(m.key, val);
      return `
        <div class="metric-card">
          <div class="metric-value" style="color:${color}">${m.fmt(val)}</div>
          <div class="metric-label">${m.label}</div>
          <div class="metric-sub">${label ? `<span style="color:${color}">${label}</span> — ` : ''}${m.desc}</div>
        </div>`;
    }).join('');

    let vmafExtra = '';
    if (data.vmaf_min != null) {
      vmafExtra = `<div class="msg msg-info mt-4">VMAF — Min: ${data.vmaf_min?.toFixed(2)} / Max: ${data.vmaf_max?.toFixed(2)}</div>`;
    }

    results.innerHTML = `<div class="metrics-grid">${cards}</div>${vmafExtra}`;
  }
}
