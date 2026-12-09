import { gitBlobHash } from './media';
import { SHA, SOURCE_REPO, WEBM_PREFIX, type GitBlob } from './types';

const MAX_MEDIA_BYTES = 20 * 1024 * 1024;
const MAX_LIBRARY_BYTES = 256 * 1024 * 1024;
const RAW_ORIGIN = 'https://raw.githubusercontent.com';
const API_ORIGIN = 'https://api.github.com';

export const safeSourcePath = (value: string) => value.startsWith(WEBM_PREFIX) &&
  value.length < 512 && value.endsWith('.webm') && !value.includes('\\') &&
  !Array.from(value).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) &&
  !value.slice(WEBM_PREFIX.length).includes('/') && !value.slice(WEBM_PREFIX.length).startsWith('.');

const rawUrl = (commit: string, file: string) => `${RAW_ORIGIN}/${SOURCE_REPO}/${commit}/${file.split('/').map(encodeURIComponent).join('/')}`;

export const createUpstreamSource = (fetcher: typeof fetch = fetch) => {
  const read = async (url: string, limit: number, signal: AbortSignal) => {
    const parsed = new URL(url);
    if (![API_ORIGIN, RAW_ORIGIN].includes(parsed.origin)) throw new Error('Unsupported animation source.');
    const response = await fetcher(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]), redirect: 'error',
      headers: { Accept: parsed.origin === API_ORIGIN ? 'application/vnd.github+json' : 'application/octet-stream', 'User-Agent': 'CyberFish-animation-sync' },
    });
    if (!response.ok) {
      if (response.status === 403 || response.status === 429) throw new Error('The animation source is rate limited. Try syncing again later.');
      throw new Error('Could not download the animation update. Try again later.');
    }
    const declared = Number(response.headers.get('content-length'));
    if (declared > limit) throw new Error('The animation update exceeds the supported size.');
    if (!response.body) throw new Error('The animation source returned an empty file.');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        bytes += part.value.length;
        if (bytes > limit) throw new Error('The animation update exceeds the supported size.');
        chunks.push(part.value);
      }
    } catch (error) { await reader.cancel().catch(() => undefined); throw error; }
    return Buffer.concat(chunks);
  };
  const json = async (url: string, signal: AbortSignal) => JSON.parse((await read(url, 8 * 1024 * 1024, signal)).toString('utf8'));
  const head = async (signal: AbortSignal): Promise<string> => {
    const result = await json(`${API_ORIGIN}/repos/${SOURCE_REPO}/commits/main`, signal);
    if (typeof result.sha !== 'string' || !SHA.test(result.sha)) throw new Error('The animation source returned an invalid revision.');
    return result.sha;
  };
  const tree = async (commit: string, signal: AbortSignal): Promise<GitBlob[]> => {
    if (!SHA.test(commit)) throw new Error('Invalid animation source revision.');
    const result = await json(`${API_ORIGIN}/repos/${SOURCE_REPO}/git/trees/${commit}?recursive=1`, signal);
    if (result.truncated || !Array.isArray(result.tree) || result.tree.length > 20000) throw new Error('The animation source returned an incomplete file list.');
    const files = result.tree.filter((entry: GitBlob) => entry.type === 'blob');
    const paths = new Set<string>();
    for (const file of files) {
      if (typeof file.path !== 'string' || paths.has(file.path)) throw new Error('Invalid animation source file list.');
      paths.add(file.path);
    }
    const media = files.filter((entry: GitBlob) => entry.path.startsWith(WEBM_PREFIX) && entry.path.endsWith('.webm'));
    if (!media.length || media.length > 1000 || media.some((entry: GitBlob) => !safeSourcePath(entry.path) || entry.mode !== '100644' || !SHA.test(entry.sha) ||
      !Number.isSafeInteger(entry.size) || entry.size <= 0 || entry.size > MAX_MEDIA_BYTES) ||
      media.reduce((sum: number, entry: GitBlob) => sum + entry.size, 0) > MAX_LIBRARY_BYTES) throw new Error('The upstream animation library has an unsupported layout or size.');
    return files;
  };
  const file = async (commit: string, entry: GitBlob, signal: AbortSignal, limit = MAX_MEDIA_BYTES) => {
    const allowed = ['README.md', 'LICENSE', 'dsh-pet/assets/config.jsonc'].includes(entry.path) || safeSourcePath(entry.path);
    if (!allowed || !SHA.test(commit) || !SHA.test(entry.sha) || entry.type !== 'blob' || entry.mode !== '100644' || !Number.isSafeInteger(entry.size) || entry.size < 1 || entry.size > limit) throw new Error('Invalid animation source file.');
    const content = await read(rawUrl(commit, entry.path), limit, signal);
    if (content.length !== entry.size || gitBlobHash(content) !== entry.sha) throw new Error('An animation download failed its integrity check.');
    return content;
  };
  return { head, tree, file };
};
