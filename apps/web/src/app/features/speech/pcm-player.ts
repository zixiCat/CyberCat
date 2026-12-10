export interface PcmPlayer {
  resume: () => Promise<void>;
  append: (base64: string) => void;
  finish: () => Promise<void>;
  stop: () => void;
}

// The speech service streams signed little-endian PCM16, mono, at 24 kHz.
export const createPcmPlayer = (): PcmPlayer => {
  const context = new window.AudioContext({ latencyHint: 'interactive' });
  const sources = new Set<AudioBufferSourceNode>();
  let nextStart = 0;
  let remainingByte: number | undefined;
  let stopped = false;
  let finishPlayback: (() => void) | undefined;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    for (const source of sources) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    sources.clear();
    finishPlayback?.();
    void context.close().catch(() => undefined);
  };

  const append = (base64: string) => {
    if (stopped) return;
    const bytes = window.atob(base64);
    const offset = remainingByte === undefined ? 0 : 1;
    const length = bytes.length + offset;
    const data = new Uint8Array(length);
    if (remainingByte !== undefined) data[0] = remainingByte;
    for (let index = 0; index < bytes.length; index++) data[index + offset] = bytes.charCodeAt(index);
    remainingByte = length % 2 ? data[length - 1] : undefined;
    const sampleCount = Math.floor(length / 2);
    if (!sampleCount) return;
    const audio = context.createBuffer(1, sampleCount, 24000);
    const samples = audio.getChannelData(0);
    const view = new DataView(data.buffer);
    for (let index = 0; index < sampleCount; index++) samples[index] = view.getInt16(index * 2, true) / 32768;
    const source = context.createBufferSource();
    source.buffer = audio;
    source.connect(context.destination);
    source.onended = () => {
      sources.delete(source);
      source.disconnect();
      if (!sources.size) finishPlayback?.();
    };
    sources.add(source);
    nextStart = Math.max(nextStart, context.currentTime + 0.03);
    source.start(nextStart);
    nextStart += audio.duration;
  };

  return {
    resume: () => context.resume(),
    append,
    finish: async () => {
      if (remainingByte !== undefined) throw new Error('The audio stream was incomplete. Try again.');
      if (sources.size && !stopped) await new Promise<void>((resolve) => { finishPlayback = resolve; });
      stop();
    },
    stop,
  };
};
