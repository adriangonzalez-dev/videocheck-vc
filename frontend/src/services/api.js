const BASE = '/api';

export async function postForm(endpoint, formData) {
  const res = await fetch(`${BASE}${endpoint}`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

/**
 * POST FormData to a streaming SSE endpoint.
 * Calls onProgress(pct: number) and returns the result URL.
 */
export function streamForm(endpoint, formData, onProgress) {
  return new Promise(async (resolve, reject) => {
    const res = await fetch(`${BASE}${endpoint}`, {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      return reject(new Error(err.error || res.statusText));
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const pump = async () => {
      const { done, value } = await reader.read();
      if (done) {
        reject(new Error('Stream ended without result'));
        return;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();

      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();

        if (data.startsWith('DONE:')) {
          return resolve(data.slice(5));
        }
        if (data.startsWith('ERROR:')) {
          return reject(new Error(data.slice(6)));
        }
        const pct = parseFloat(data);
        if (!isNaN(pct)) onProgress?.(pct);
      }

      pump();
    };

    pump().catch(reject);
  });
}

export function fileUrl(path) {
  return path;
}
