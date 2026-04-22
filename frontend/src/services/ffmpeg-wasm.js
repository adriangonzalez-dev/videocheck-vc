import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';

let ffmpeg = null;
let loading = false;
let loadPromise = null;

export async function getFFmpeg() {
  if (ffmpeg?.loaded) return ffmpeg;
  if (loadPromise) return loadPromise;

  loading = true;
  ffmpeg = new FFmpeg();

  loadPromise = ffmpeg.load({
    coreURL:  '/ffmpeg/ffmpeg_core.js',
    wasmURL:  '/ffmpeg/ffmpeg-core.wasm',
  }).then(() => {
    loading = false;
    return ffmpeg;
  });

  return loadPromise;
}

export function isLoading() { return loading; }

/* ── Presets (must match VideoLab exactly) ──────────────────────── */

export function bitrateToTCrf(bitrate) {
  if (bitrate >= 8000) return 18;
  if (bitrate >= 4000) return 23;
  if (bitrate >= 2000) return 28;
  return 32;
}

export function buildVideoFilters(config) {
  const filters = [];
  const { crop, rotation = 0, width = 1920, height = 1080 } = config;

  if (crop) {
    filters.push(`crop=${crop.w}:${crop.h}:${crop.x}:${crop.y}`);
  }

  if (rotation === 90)       filters.push('transpose=2');
  else if (rotation === 270) filters.push('transpose=1');
  else if (rotation === 180) filters.push('transpose=1,transpose=1');

  filters.push(`scale=${width}:${height}:flags=fast_bilinear`);
  filters.push('format=yuv420p');

  return filters.join(',');
}

export function buildEncodeArgs(config) {
  const {
    bitrate = 4000, profile = 'baseline', level = '4.0',
    fps = 30, bufsize = 8192,
  } = config;

  return [
    '-c:v',    'libx264',
    '-preset', 'ultrafast',
    '-tune',   'fastdecode',
    '-profile:v', profile,
    '-level',  String(level),
    '-crf',    String(bitrateToTCrf(bitrate)),
    '-r',      String(fps),
    '-bufsize', `${bufsize}k`,
    '-threads', '0',
    '-pix_fmt', 'yuv420p',
  ];
}

/**
 * Process video file with given config.
 * Runs entirely in WASM (client-side).
 * Returns Uint8Array of output MP4.
 */
export async function processVideo(file, config, onProgress) {
  const ff = await getFFmpeg();
  ff.on('progress', ({ progress }) => onProgress?.(progress * 100));

  const inputName  = 'input' + (file.name.match(/\.\w+$/) || ['.mp4'])[0];
  const outputName = 'output.mp4';

  await ff.writeFile(inputName, await fetchFile(file));

  const args = [];

  if (config.trimStart > 0) args.push('-ss', String(config.trimStart));
  args.push('-i', inputName);
  if (config.trimDuration) args.push('-t', String(config.trimDuration));

  const vf = buildVideoFilters(config);
  args.push('-vf', vf);
  args.push(...buildEncodeArgs(config));

  if (config.keepAudio !== false) args.push('-c:a', 'copy');
  else args.push('-an');

  args.push('-y', outputName);

  await ff.exec(args);

  const data = await ff.readFile(outputName);
  await ff.deleteFile(inputName).catch(() => {});
  await ff.deleteFile(outputName).catch(() => {});
  return data;
}

/**
 * Two-pass GIF conversion (VideoLab spec).
 */
export async function processGif(file, config, onProgress) {
  const ff = await getFFmpeg();
  const inputName   = 'gif_input' + (file.name.match(/\.\w+$/) || ['.mp4'])[0];
  const paletteName = 'palette.png';
  const outputName  = 'output.gif';

  await ff.writeFile(inputName, await fetchFile(file));

  const { width = 1920, height = 1080, fps = 30, rotation = 0, crop, trimStart = 0, trimDuration } = config;
  const quality = config.gifQuality || 'medium';
  const maxColors = quality === 'high' ? 256 : quality === 'low' ? 64 : 128;
  const dither = quality === 'high' ? 'bayer:bayer_scale=5' : quality === 'low' ? 'none' : 'bayer:bayer_scale=3';
  const gifFps = Math.min(15, fps);
  const gw = Math.floor(width / 2);
  const gh = Math.floor(height / 2);

  const baseFilters = [];
  if (crop) baseFilters.push(`crop=${crop.w}:${crop.h}:${crop.x}:${crop.y}`);
  if (rotation === 90)       baseFilters.push('transpose=2');
  else if (rotation === 270) baseFilters.push('transpose=1');
  else if (rotation === 180) baseFilters.push('transpose=1,transpose=1');
  baseFilters.push(`scale=${gw}:${gh}:flags=fast_bilinear`);
  baseFilters.push(`fps=${gifFps}`);
  const base = baseFilters.join(',');

  const commonArgs = () => {
    const a = [];
    if (trimStart > 0) a.push('-ss', String(trimStart));
    a.push('-i', inputName);
    if (trimDuration) a.push('-t', String(trimDuration));
    return a;
  };

  // Pass 1
  ff.on('progress', ({ progress }) => onProgress?.(progress * 50));
  await ff.exec([
    ...commonArgs(),
    '-vf', `${base},palettegen=max_colors=${maxColors}:reserve_transparent=0`,
    '-y', paletteName,
  ]);

  // Pass 2
  ff.on('progress', ({ progress }) => onProgress?.(50 + progress * 50));
  await ff.exec([
    ...commonArgs(),
    '-i', paletteName,
    '-lavfi', `${base}[v];[v][1:v]paletteuse=dither=${dither}`,
    '-y', outputName,
  ]);

  const data = await ff.readFile(outputName);
  await ff.deleteFile(inputName).catch(() => {});
  await ff.deleteFile(paletteName).catch(() => {});
  await ff.deleteFile(outputName).catch(() => {});
  return data;
}

export function uint8ToBlob(data, mime) {
  return new Blob([data.buffer], { type: mime });
}
