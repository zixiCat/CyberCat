import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { publicClip, revisionOf } from './catalog';
import { gitBlobHash, validateWebm } from './media';
import { safeSourcePath } from './source';
import { OBJECT_FILE, SHA, SOURCE_URL, type CachedCatalog, type SourceClip } from './types';

export const writeAtomic = async (file: string, value: string | Buffer) => {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, value, { flag: 'wx', mode: 0o600 });
    await rename(temporary, file);
  } finally { await rm(temporary, { force: true }).catch(() => undefined); }
};

export const readVerifiedMedia = async (file: string, sha: string, bytes: number) => {
  try {
    const info = await stat(file);
    if (!info.isFile() || info.size !== bytes || bytes > 20 * 1024 * 1024) return null;
    const content = await readFile(file);
    if (content.length !== bytes || gitBlobHash(content) !== sha) return null;
    return { content, ...validateWebm(content) };
  } catch { return null; }
};

export const readCachedCatalog = async (root: string, bundled: CachedCatalog, allow: Set<string>): Promise<CachedCatalog | null> => {
  let document: CachedCatalog;
  try { document = JSON.parse(await readFile(path.join(root, 'active.json'), 'utf8')); }
  catch { return null; }
  if (!document || document.format !== 1 || document.sourceUrl !== SOURCE_URL || typeof document.sourceCommit !== 'string' || !SHA.test(document.sourceCommit) ||
    typeof document.checkedAt !== 'string' || !Number.isFinite(Date.parse(document.checkedAt)) || !Array.isArray(document.sources) ||
    !document.sources.length || document.sources.length > 2000) return null;
  const byBundledSrc = new Map(bundled.sources.map((clip) => [clip.src, clip]));
  const validated: SourceClip[] = [];
  const objectNames: string[] = [];
  for (const source of document.sources) {
    if (!source || typeof source.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,120}$/.test(source.id) ||
      typeof source.label !== 'string' || !source.label.length || source.label.length > 160 ||
      typeof source.category !== 'string' || !/^[a-z]+$/.test(source.category) || typeof source.noMirror !== 'boolean' ||
      typeof source.src !== 'string' || typeof source.sourcePath !== 'string' || !safeSourcePath(source.sourcePath) || typeof source.gitBlobSha !== 'string' || !SHA.test(source.gitBlobSha) ||
      !Number.isSafeInteger(source.bytes) || source.bytes < 1 || source.bytes > 20 * 1024 * 1024) return null;
    let duration: number | undefined;
    const bundledSource = byBundledSrc.get(source.src);
    if (bundledSource) {
      if (bundledSource.gitBlobSha !== source.gitBlobSha || bundledSource.bytes !== source.bytes) return null;
      duration = bundledSource.duration;
    } else {
      const name = source.src.slice('/pet/assets/'.length);
      if (!source.src.startsWith('/pet/assets/') || !OBJECT_FILE.test(name) || name !== `${source.gitBlobSha}.webm`) return null;
      const media = await readVerifiedMedia(path.join(root, 'objects', name), source.gitBlobSha, source.bytes);
      if (!media) return null;
      duration = media.duration;
      objectNames.push(name);
    }
    validated.push({ ...publicClip(source), ...(duration ? { duration } : {}), sourcePath: source.sourcePath, gitBlobSha: source.gitBlobSha, bytes: source.bytes });
  }
  if (new Set(validated.map((clip) => clip.id)).size !== validated.length || new Set(validated.map((clip) => clip.sourcePath)).size !== validated.length) return null;
  if (bundled.sources.some((clip) => !validated.some((candidate) => candidate.id === clip.id))) return null;
  const clips = validated.map(publicClip);
  if (revisionOf(clips) !== document.revision) return null;
  for (const name of objectNames) allow.add(name);
  return { ...document, clips, sources: validated };
};

export const prepareCache = async (root: string) => {
  await mkdir(path.join(root, 'objects'), { recursive: true });
  await mkdir(path.join(root, 'revisions'), { recursive: true });
};
