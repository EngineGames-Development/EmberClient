// HTTP helpers. Uses Electron's net module so the Windows certificate store is honoured
// (some antivirus tools re-sign HTTPS, which breaks Node's bundled CA list).
const { net } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');

/** fetch with retries on network errors and 5xx. Only HTTPS is allowed. */
async function fetchRaw(url, opts = {}, attempt = 0) {
  if (!/^https:\/\//i.test(url)) throw new Error('Refusing a non-HTTPS request: ' + url);
  try {
    const res = await net.fetch(url, opts);
    if (!res.ok && res.status >= 500 && attempt < 3) throw new Error(`HTTP ${res.status}`);
    return res;
  } catch (e) {
    if (attempt < 3) {
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      return fetchRaw(url, opts, attempt + 1);
    }
    throw new Error(`Request failed: ${url} (${e instanceof Error ? e.message : e})`);
  }
}

async function getJson(url, opts) {
  const res = await fetchRaw(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

/** Reads a body as JSON without throwing on HTML error pages. */
async function readBody(res) {
  const text = await res.text();
  try { return JSON.parse(text); } catch { return { raw: text.slice(0, 500), error_description: `Unexpected reply (HTTP ${res.status}).` }; }
}

async function postJson(url, body, headers = {}) {
  const res = await fetchRaw(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return { status: res.status, ok: res.ok, data: await readBody(res) };
}

async function postForm(url, form) {
  const res = await fetchRaw(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  });
  return { status: res.status, ok: res.ok, data: await readBody(res) };
}

function sha1File(file) {
  return new Promise((resolve) => {
    const h = crypto.createHash('sha1');
    const s = fs.createReadStream(file);
    s.on('data', (d) => h.update(d));
    s.on('end', () => resolve(h.digest('hex')));
    s.on('error', () => resolve(null));
  });
}

async function isValid(file, sha1, size) {
  try {
    const st = fs.statSync(file);
    if (size != null && st.size !== size) return false;
    if (!sha1) return st.size > 0;
    return (await sha1File(file)) === sha1;
  } catch { return false; }
}

let tmpCounter = 0;

/**
 * @typedef {{ url: string, dest: string, sha1?: string, size?: number, reuse?: string }} DownloadTask
 */

/**
 * @param {DownloadTask} task
 * Download one file, streaming to disk while hashing. Verifies sha1 and size when given,
 * and only moves the file into place once it checks out. `reuse` is an optional existing copy to try first.
 */
async function download({ url, dest, sha1, size, reuse }) {
  if (await isValid(dest, sha1, size)) return 0;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (reuse && sha1 && (await isValid(reuse, sha1, size))) {
    fs.copyFileSync(reuse, dest);
    return 0;
  }
  const res = await fetchRaw(url);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} for ${url}`);
  const tmp = `${dest}.${process.pid}.${++tmpCounter}.part`;
  const hash = crypto.createHash('sha1');
  let bytes = 0;
  const meter = new Transform({
    transform(chunk, _enc, cb) {
      bytes += chunk.length;
      if (size != null && bytes > size) return cb(new Error(`${path.basename(dest)} is larger than expected`));
      hash.update(chunk);
      cb(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(/** @type {any} */ (res.body)), meter, fs.createWriteStream(tmp));
    if (size != null && bytes !== size) throw new Error(`Size mismatch for ${path.basename(dest)}`);
    if (sha1 && hash.digest('hex') !== sha1) throw new Error(`Checksum mismatch for ${path.basename(dest)}`);
    fs.renameSync(tmp, dest);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch {}
    throw e;
  }
  return bytes;
}

/**
 * Download many files with limited concurrency and a progress callback(done, total, bytes).
 * @param {DownloadTask[]} tasks
 * @param {(done: number, total: number, bytes: number) => void} [onProgress]
 */
async function downloadAll(tasks, onProgress, concurrency = 16) {
  // The same file can be listed twice (e.g. shared libraries); download it once.
  const seen = new Set();
  const unique = tasks.filter((t) => { const k = path.resolve(t.dest).toLowerCase(); return !seen.has(k) && seen.add(k); });
  let done = 0, bytes = 0, idx = 0;
  const total = unique.length;
  async function worker() {
    while (idx < unique.length) {
      const t = unique[idx++];
      bytes += await download(t);
      done++;
      onProgress?.(done, total, bytes);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, unique.length || 1) }, worker));
}

module.exports = { getJson, postJson, postForm, download, downloadAll, sha1File, fetchRaw };
