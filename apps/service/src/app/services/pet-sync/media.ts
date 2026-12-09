import { createHash } from 'node:crypto';

export const gitBlobHash = (content: Buffer) => createHash('sha1')
  .update(Buffer.from(`blob ${content.length}\0`)).update(content).digest('hex');

const invalid = () => new Error('An upstream animation is not a compatible transparent WebM.');

const vint = (content: Buffer, offset: number, keepMarker: boolean) => {
  if (offset >= content.length) throw invalid();
  let length = 1;
  while (length <= 8 && !(content[offset] & (1 << (8 - length)))) length++;
  if (length > 8 || offset + length > content.length) throw invalid();
  let value = BigInt(keepMarker ? content[offset] : content[offset] & ((1 << (8 - length)) - 1));
  for (let index = 1; index < length; index++) value = value * 256n + BigInt(content[offset + index]);
  return { length, value, unknown: !keepMarker && value === (1n << BigInt(7 * length)) - 1n };
};

export const validateWebm = (content: Buffer): { duration: number } => {
  if (content.length < 32 || content.subarray(0, 4).toString('hex') !== '1a45dfa3') throw invalid();
  const metadata = { width: 0, height: 0, duration: 0, alpha: false, codec: '', documentType: '' };
  const containers = new Set([0x1a45dfa3, 0x18538067, 0x1549a966, 0x1654ae6b, 0xae, 0xe0]);
  const trackTypes: number[] = [];
  let duration = 0;
  let timecodeScale = 1_000_000;
  const walk = (start: number, end: number, depth = 0) => {
    if (depth > 8) throw invalid();
    let offset = start;
    while (offset < end) {
      const id = vint(content, offset, true);
      const size = vint(content, offset + id.length, false);
      const begin = offset + id.length + size.length;
      const stop = size.unknown ? end : begin + Number(size.value);
      if (!Number.isSafeInteger(stop) || stop > end || stop < begin) throw invalid();
      const uint = () => {
        if (stop - begin > 8) throw invalid();
        let value = 0;
        for (let index = begin; index < stop; index++) value = value * 256 + content[index];
        return value;
      };
      const elementId = Number(id.value);
      if (containers.has(elementId)) walk(begin, stop, depth + 1);
      else if (elementId === 0x2ad7b1) timecodeScale = uint();
      else if (elementId === 0x4489) {
        if (stop - begin !== 4 && stop - begin !== 8) throw invalid();
        duration = stop - begin === 8 ? content.readDoubleBE(begin) : content.readFloatBE(begin);
      } else if (elementId === 0xb0) metadata.width = uint();
      else if (elementId === 0xba) metadata.height = uint();
      else if (elementId === 0x53c0) metadata.alpha = uint() === 1;
      else if (elementId === 0x86) metadata.codec = content.toString('ascii', begin, stop);
      else if (elementId === 0x4282) metadata.documentType = content.toString('ascii', begin, stop);
      else if (elementId === 0x83) trackTypes.push(uint());
      offset = stop;
    }
  };
  walk(0, content.length);
  metadata.duration = duration * timecodeScale / 1_000_000_000;
  if (metadata.width !== 640 || metadata.height !== 360 || metadata.codec !== 'V_VP9' || metadata.documentType !== 'webm' || !metadata.alpha ||
    trackTypes.length !== 1 || trackTypes[0] !== 1 || !Number.isFinite(metadata.duration) || metadata.duration <= 0 || metadata.duration > 60) throw invalid();
  return { duration: metadata.duration };
};
