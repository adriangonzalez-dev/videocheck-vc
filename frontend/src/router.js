const routes = {
  'video-tools':    () => import('./pages/video-tools.js'),
  'image-to-video': () => import('./pages/image-to-video.js'),
  'stabilize':      () => import('./pages/stabilize.js'),
  'quality':        () => import('./pages/quality.js'),
  'watermark':      () => import('./pages/watermark.js'),
  'meme':           () => import('./pages/meme.js'),
  'sticker':        () => import('./pages/sticker.js'),
};

let currentCleanup = null;

export async function navigate(hash) {
  const route = hash.replace(/^#/, '') || 'video-tools';
  const loader = routes[route] || routes['video-tools'];

  if (currentCleanup) {
    currentCleanup();
    currentCleanup = null;
  }

  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.page === route);
  });

  const content = document.getElementById('page-content');
  content.innerHTML = '';
  content.className = 'page-enter';

  try {
    const mod = await loader();
    currentCleanup = mod.render() || null;
  } catch (err) {
    content.innerHTML = `<div class="msg msg-error">Error loading page: ${err.message}</div>`;
  }
}

export function initRouter() {
  const onHashChange = () => navigate(location.hash);
  window.addEventListener('hashchange', onHashChange);
  navigate(location.hash || '#video-tools');
}
