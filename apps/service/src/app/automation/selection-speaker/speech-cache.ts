const MAX_BYTES = 8 * 1024 * 1024;
export const MAX_CACHED_CLIP_BYTES = 1024 * 1024;
const MAX_CLIPS = 32;
const TTL_MS = 10 * 60_000;

export const createSpeechCache = () => {
  const clips = new Map<string, { audio: Buffer; expires: number }>();
  let bytes = 0;
  const remove = (key: string) => {
    const clip = clips.get(key);
    if (clip) bytes -= clip.audio.length;
    clips.delete(key);
  };
  return {
    read: (key: string) => {
      const clip = clips.get(key);
      if (!clip) return;
      if (clip.expires <= Date.now()) { remove(key); return; }
      clips.delete(key);
      clips.set(key, clip);
      return clip.audio;
    },
    write: (key: string, audio: Buffer) => {
      if (!audio.length || audio.length > MAX_CACHED_CLIP_BYTES) return;
      for (const [cachedKey, clip] of clips) if (clip.expires <= Date.now()) remove(cachedKey);
      remove(key);
      while (clips.size >= MAX_CLIPS || bytes + audio.length > MAX_BYTES) {
        const oldest = clips.keys().next().value;
        if (oldest === undefined) break;
        remove(oldest);
      }
      clips.set(key, { audio, expires: Date.now() + TTL_MS });
      bytes += audio.length;
    },
  };
};
