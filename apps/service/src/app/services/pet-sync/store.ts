import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describeSourceClip, publicClip, readAnimationPools, readBundledCatalog, revisionOf } from './catalog';
import { prepareCache, readCachedCatalog, readVerifiedMedia, writeAtomic } from './cache';
import { validateWebm } from './media';
import { createUpstreamSource } from './source';
import { OBJECT_FILE, SOURCE_URL, WEBM_PREFIX, type CachedCatalog, type GitBlob, type PetCatalog, type PetSyncOptions, type PetSyncState, type SourceClip } from './types';

const safeError = (error: unknown) => {
  const value = error as { name?: string; code?: string; message?: string };
  return value.name === 'Error' && !value.code && value.message && /^[\x20-\x7e]{1,180}$/.test(value.message)
    ? value.message : 'Could not sync animations. Your current animation library is unchanged. Try again later.';
};

export const createPetSyncStore = async (options: PetSyncOptions) => {
  const bundled = await readBundledCatalog(options.petBundledRoot);
  const allowedObjects = new Set<string>();
  let current = await readCachedCatalog(options.petCacheRoot, bundled, allowedObjects) ?? bundled;
  const listeners = new Set<(state: PetSyncState) => void>();
  let state: PetSyncState = {
    phase: 'idle', completed: 0, total: current.clips.length, added: 0, updated: 0,
    message: current.checkedAt ? 'Your saved animation library is ready.' : 'Bundled animations are ready. Sync to check for updates.', catalogRevision: current.revision,
  };
  const source = createUpstreamSource(options.petFetch);
  let task: Promise<void> | null = null;
  let controller: AbortController | null = null;
  let closed = false;
  const publish = (patch: Partial<PetSyncState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) { try { listener({ ...state }); } catch { /* A disconnected viewer cannot interrupt sync. */ } }
  };
  const publicCatalog = (): PetCatalog => ({ revision: current.revision, sourceCommit: current.sourceCommit, checkedAt: current.checkedAt, sourceUrl: SOURCE_URL, clips: current.clips.map(publicClip) });
  const cachedObjectsIntact = async () => {
    for (const clip of current.sources) {
      if (clip.src.startsWith('/pet/assets/') && !await readVerifiedMedia(path.join(options.petCacheRoot, 'objects', path.posix.basename(clip.src)), clip.gitBlobSha, clip.bytes)) return false;
    }
    return true;
  };
  const activate = async (catalog: CachedCatalog, signal: AbortSignal) => {
    signal.throwIfAborted();
    await writeAtomic(path.join(options.petCacheRoot, 'active.json'), JSON.stringify(catalog, null, 2) + '\n');
    current = catalog;
    for (const clip of catalog.clips) if (clip.src.startsWith('/pet/assets/')) allowedObjects.add(path.posix.basename(clip.src));
  };
  const synchronize = async (signal: AbortSignal) => {
    const commit = await source.head(signal);
    await prepareCache(options.petCacheRoot);
    if (current.sourceCommit === commit && await cachedObjectsIntact()) {
      await activate({ ...current, checkedAt: new Date().toISOString() }, signal);
      publish({ phase: 'complete', completed: current.clips.length, total: current.clips.length, message: 'Animations are already up to date.', catalogRevision: current.revision });
      return;
    }
    const tree = await source.tree(commit, signal);
    const selected = (file: string) => {
      const entry = tree.find((candidate) => candidate.path === file);
      if (!entry) throw new Error('The animation source is missing required metadata or license files.');
      return entry;
    };
    const [config, readme, license] = await Promise.all([
      source.file(commit, selected('dsh-pet/assets/config.jsonc'), signal, 2 * 1024 * 1024),
      source.file(commit, selected('README.md'), signal, 2 * 1024 * 1024),
      source.file(commit, selected('LICENSE'), signal, 256 * 1024),
    ]);
    if (!/CC\s*BY-NC-SA\s*4\.0/i.test(readme.toString('utf8')) || !/MIT License/.test(license.toString('utf8'))) throw new Error('The animation source license changed. Your current library is unchanged.');
    const pools = readAnimationPools(config.toString('utf8'), bundled.sources);
    const files = tree.filter((entry) => entry.path.startsWith(WEBM_PREFIX) && entry.path.endsWith('.webm')).sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0);
    const byPath = new Map(bundled.sources.map((clip) => [clip.sourcePath, clip]));
    const byHash = new Map(bundled.sources.map((clip) => [clip.gitBlobSha, clip]));
    const previous = new Map(current.sources.map((clip) => [clip.id, clip]));
    const sources: SourceClip[] = new Array(files.length);
    let completed = 0;
    let added = 0;
    let updated = 0;
    let cursor = 0;
    let failed: unknown;
    publish({ phase: 'checking', completed: 0, total: files.length, message: 'Checking animation files.' });
    const resolveMedia = async (entry: GitBlob) => {
      const existing = byHash.get(entry.sha);
      if (existing && existing.bytes === entry.size) {
        const media = await readVerifiedMedia(path.join(options.petBundledRoot, path.posix.basename(existing.src)), entry.sha, entry.size);
        if (media) return { src: existing.src, duration: media.duration };
      }
      const name = `${entry.sha}.webm`;
      const target = path.join(options.petCacheRoot, 'objects', name);
      const cached = await readVerifiedMedia(target, entry.sha, entry.size);
      if (cached) return { src: `/pet/assets/${name}`, duration: cached.duration };
      publish({ phase: 'downloading', message: 'Downloading new or updated animations.' });
      const content = await source.file(commit, entry, signal);
      const media = validateWebm(content);
      signal.throwIfAborted();
      await writeAtomic(target, content);
      return { src: `/pet/assets/${name}`, duration: media.duration };
    };
    const worker = async () => {
      while (cursor < files.length && !failed) {
        const index = cursor++;
        try {
          signal.throwIfAborted();
          const entry = files[index];
          const clip: SourceClip = {
            ...describeSourceClip(entry.path, pools.get(entry.path), byPath.get(entry.path)),
            ...await resolveMedia(entry), sourcePath: entry.path, gitBlobSha: entry.sha, bytes: entry.size,
          };
          const old = previous.get(clip.id);
          if (!old) added++;
          else if (old.gitBlobSha !== clip.gitBlobSha || old.noMirror !== clip.noMirror || old.category !== clip.category) updated++;
          sources[index] = clip;
          completed++;
          publish({ completed, added, updated });
        } catch (error) { failed ??= error; }
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, files.length) }, worker));
    if (failed) throw failed;
    signal.throwIfAborted();
    // Keep bundled core actions available when an upstream revision omits one.
    const merged = new Map(bundled.sources.map((clip) => [clip.id, clip]));
    for (const clip of sources) merged.set(clip.id, clip);
    const mergedSources = [...merged.values()];
    const clips = mergedSources.map(publicClip);
    const next: CachedCatalog = { format: 1, sourceUrl: SOURCE_URL, sourceCommit: commit, checkedAt: new Date().toISOString(), clips, sources: mergedSources, revision: revisionOf(clips) };
    const revisionRoot = path.join(options.petCacheRoot, 'revisions', commit);
    await mkdir(revisionRoot, { recursive: true });
    const notice = await readFile(path.join(options.petBundledRoot, 'NOTICE.md'), 'utf8');
    await Promise.all([
      writeFile(path.join(revisionRoot, 'UPSTREAM-README.md'), readme, { mode: 0o600 }),
      writeFile(path.join(revisionRoot, 'UPSTREAM-LICENSE.txt'), license, { mode: 0o600 }),
      writeFile(path.join(revisionRoot, 'NOTICE.md'), notice + `\nSynced from ${SOURCE_URL}/tree/${commit}. Media bytes are unchanged; runtime labels and controls are added by CyberFish.\n`, { mode: 0o600 }),
      writeFile(path.join(revisionRoot, 'source.json'), JSON.stringify({ sourceUrl: SOURCE_URL, sourceCommit: commit, license: 'CC-BY-NC-SA-4.0', files: sources.map(({ sourcePath, gitBlobSha, bytes }) => ({ sourcePath, gitBlobSha, bytes })) }, null, 2) + '\n', { mode: 0o600 }),
    ]);
    await activate(next, signal);
    const changed = added || updated || current.clips.length !== previous.size;
    publish({ phase: 'complete', completed, total: files.length, added, updated, catalogRevision: current.revision,
      message: changed ? `Animation sync complete: ${added} added, ${updated} updated.` : 'Animations are already up to date.' });
  };
  return {
    catalog: publicCatalog,
    snapshot: () => ({ ...state }),
    objectsRoot: path.join(options.petCacheRoot, 'objects'),
    canServe: (name: string) => OBJECT_FILE.test(name) && allowedObjects.has(name),
    subscribe: (listener: (state: PetSyncState) => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    start: () => {
      if (task || closed) return false;
      controller = new AbortController();
      publish({ phase: 'checking', completed: 0, total: 0, added: 0, updated: 0, message: 'Checking the latest fish girl animations.' });
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5 * 60_000)]);
      task = synchronize(signal).catch((error) => {
        publish({ phase: 'error', message: signal.aborted ? 'Animation sync was stopped. Your current library is unchanged.' : safeError(error), catalogRevision: current.revision });
      }).finally(() => { task = null; controller = null; });
      return true;
    },
    wait: async () => { await task; },
    close: async () => { closed = true; controller?.abort(); await task; listeners.clear(); },
  };
};
