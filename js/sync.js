// Sync: read index.json from the private repo Berean-App-Data (its workflow
// builds it from a read-only copy of Berean's repo) and keep it on this device. Downloaded only when its git fingerprint (sha) changed. Read-only:
// nothing is ever written to the repo.

import { db } from './db.js';

const FILE = 'index.json';
const BRANCH = 'main';

function api(path, { token, apiBase }) {
  const base = (apiBase || 'https://api.github.com').replace(/\/$/, '');
  return fetch(base + path, {
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  }).catch(() => {
    throw new Error('No connection to GitHub. The notes saved on this device still work.');
  }).then(async (res) => {
    if (res.ok) return res.json();
    const err = new Error(
      res.status === 401 ? 'The token was not accepted.'
        : res.status === 404 ? 'Index not found: check the repository, the token, and that the build workflow has run.'
          : res.status === 403 ? 'GitHub refused (rate limit or token permissions).'
            : `GitHub error ${res.status}.`);
    err.status = res.status;
    throw err;
  });
}

function decode(b64) {
  const bin = atob(b64.replace(/\n/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

// cfg: {repo, token, apiBase}. Returns true if a new index was downloaded.
export async function sync(cfg) {
  const entry = await api(`/repos/${cfg.repo}/contents/${FILE}?ref=${BRANCH}`, cfg);
  const local = await db.get('files', FILE);
  if (local && local.sha === entry.sha) return false;
  const blob = await api(`/repos/${cfg.repo}/git/blobs/${entry.sha}`, cfg);
  await db.put('files', { name: FILE, sha: entry.sha, text: decode(blob.content) });
  return true;
}

export async function loadIndex() {
  const f = await db.get('files', FILE);
  return f ? JSON.parse(f.text) : null;
}
