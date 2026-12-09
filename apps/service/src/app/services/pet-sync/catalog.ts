import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseJsonc } from './jsonc';
import { safeSourcePath } from './source';
import { SHA, SOURCE_URL, WEBM_PREFIX, type CachedCatalog, type PetClip, type SourceClip } from './types';

const categories = new Set(['idle', 'turn', 'drag', 'click', 'impact', 'move', 'small', 'play', 'food', 'seasonal', 'text', 'balance', 'speech', 'work', 'sleep', 'meal']);
const safeId = /^[a-z0-9][a-z0-9-]{0,120}$/;

export const publicClip = ({ id, label, category, src, noMirror, duration }: PetClip): PetClip =>
  ({ id, label, category, src, noMirror, ...(duration ? { duration } : {}) });

export const revisionOf = (clips: PetClip[]) => createHash('sha256').update(JSON.stringify(clips.map(publicClip))).digest('hex');

export const readBundledCatalog = async (root: string): Promise<CachedCatalog> => {
  const provenance = JSON.parse(await readFile(path.join(root, 'provenance.json'), 'utf8'));
  if (provenance.upstream !== SOURCE_URL || provenance.license !== 'CC-BY-NC-SA-4.0' ||
    !SHA.test(provenance.sourceCommit) || !Array.isArray(provenance.clips) || !provenance.clips.length || provenance.clips.length > 1000) throw new Error('The bundled animation catalog is unavailable.');
  const sources: SourceClip[] = provenance.clips.map((clip: Record<string, unknown>) => {
    if (typeof clip.id !== 'string' || !safeId.test(clip.id) || typeof clip.label !== 'string' || clip.label.length > 160 ||
      typeof clip.category !== 'string' || !categories.has(clip.category) || typeof clip.file !== 'string' || !/^[a-z0-9][a-z0-9.-]*\.webm$/.test(clip.file) ||
      typeof clip.sourcePath !== 'string' || !safeSourcePath(clip.sourcePath) || typeof clip.gitBlobSha !== 'string' || !SHA.test(clip.gitBlobSha) ||
      typeof clip.bytes !== 'number' || !Number.isSafeInteger(clip.bytes) || clip.bytes < 1 || typeof clip.noMirror !== 'boolean') throw new Error('The bundled animation catalog is invalid.');
    const duration = (clip.media as { duration?: number } | undefined)?.duration;
    return {
      id: clip.id, label: clip.label, category: clip.category, noMirror: clip.noMirror,
      src: `/assets/pets/bigfish/${clip.file}`, sourcePath: clip.sourcePath, gitBlobSha: clip.gitBlobSha,
      bytes: clip.bytes, ...(typeof duration === 'number' && duration > 0 && duration <= 60 ? { duration } : {}),
    };
  });
  if (new Set(sources.map((clip) => clip.id)).size !== sources.length || new Set(sources.map((clip) => clip.sourcePath)).size !== sources.length) throw new Error('The bundled animation catalog has duplicate entries.');
  const clips = sources.map(publicClip);
  return { format: 1, revision: revisionOf(clips), sourceCommit: null, checkedAt: null, sourceUrl: SOURCE_URL, clips, sources };
};

interface Pool { category: string; noMirror?: boolean }
const asRecord = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
  ? value as Record<string, unknown> : {};
const asList = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

export const readAnimationPools = (source: string, bundled: SourceClip[]): Map<string, Pool> => {
  let config: Record<string, unknown>;
  try { config = asRecord(parseJsonc(source)); } catch { throw new Error('The animation source returned invalid JSON metadata.'); }
  const animations = asRecord(config.animations);
  if (!Object.keys(animations).length) throw new Error('The animation source has no supported animation metadata.');
  const pools = new Map<string, Pool>();
  const known = new Map(bundled.map((clip) => [clip.sourcePath, clip]));
  const toPath = (name: unknown) => {
    if (typeof name !== 'string') throw new Error('An upstream animation name is invalid.');
    const candidate = WEBM_PREFIX + (name.endsWith('.webm') ? name : `${name}.webm`);
    if (!safeSourcePath(candidate)) throw new Error('An upstream animation path is unsupported.');
    return candidate;
  };
  const add = (items: unknown, category: string, noMirror?: boolean) => {
    for (const item of asList(items)) {
      const sourcePath = toPath(item);
      pools.set(sourcePath, { category, ...(noMirror === undefined ? {} : { noMirror }) });
    }
  };
  for (const [key, category] of Object.entries({ idle: 'idle', turn: 'turn', drag: 'drag', clicks: 'click', impacts: 'impact', baifan: 'meal' })) add(animations[key], category);
  add(asList(asRecord(animations.moves).actions).map((item) => asRecord(item).name), 'move');
  for (const value of asList(animations.categories)) {
    const group = asRecord(value);
    const members = asList(group.actions);
    const knownCategory = members.map((name) => known.get(toPath(name))?.category).find(Boolean);
    const category = knownCategory ?? (typeof group.id === 'string' && categories.has(group.id) ? group.id : 'small');
    add(members, category, group.noMirror === true);
  }
  const events = asRecord(animations.events);
  add(events.balance, 'balance'); add(events.whisper, 'speech'); add(events.workStatus, 'work');
  for (const value of asList(animations.sleep)) {
    const sleep = asRecord(value);
    for (const key of ['start', 'loop', 'end']) add(sleep[key], 'sleep');
  }
  return pools;
};

export const describeSourceClip = (sourcePath: string, pool: Pool | undefined, bundled: SourceClip | undefined) => {
  if (bundled) return { id: bundled.id, label: bundled.label, category: bundled.category, noMirror: bundled.noMirror || pool?.noMirror === true };
  const category = pool?.category && !['work', 'sleep', 'drag', 'impact'].includes(pool.category) ? pool.category : 'small';
  const suffix = createHash('sha256').update(sourcePath).digest('hex').slice(0, 12);
  return {
    id: `synced-${suffix}`, label: `${category[0].toUpperCase()}${category.slice(1)} action ${suffix.slice(0, 6)}`,
    category, noMirror: pool?.noMirror ?? true,
  };
};
