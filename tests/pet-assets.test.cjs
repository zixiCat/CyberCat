const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

const webRoot = path.resolve(__dirname, '../apps/web');
const assetRoot = path.join(webRoot, 'src/assets/pets/bigfish');
const provenance = JSON.parse(readFileSync(path.join(assetRoot, 'provenance.json'), 'utf8'));
const commit = '4348e07aaf320bbe998d08dd99735b7075ee6727';
// The complete canonical webm directory at the pinned upstream revision.
const upstreamAnimationTree = 'c310bcef6dc1c7c590a3d0e3046c1d735fd90b40';
const hash = (algorithm, data) => createHash(algorithm).update(data).digest('hex');
const gitObjectHash = (type, data) => hash('sha1', Buffer.concat([
  Buffer.from(type + ' ' + data.length + '\0'), data,
]));

const manifestPath = path.join(webRoot, 'src/app/features/pet/pet-clips.ts');
const compiled = transformSync(readFileSync(manifestPath, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code;
const manifestModule = { exports: {} };
vm.runInNewContext(compiled, {
  module: manifestModule, exports: manifestModule.exports,
}, { filename: manifestPath });
const { PET_CLIPS, PET_POSTER } = manifestModule.exports;

function sourceUrl(sourcePath) {
  return 'https://raw.githubusercontent.com/PC2005-cloud/dsh-pet/' + commit + '/'
    + sourcePath.split('/').map(encodeURIComponent).join('/');
}

function checkedAsset(entry) {
  const content = readFileSync(path.join(assetRoot, entry.file));
  assert.equal(content.length, entry.bytes, entry.id + ' byte size');
  assert.equal(gitObjectHash('blob', content), entry.gitBlobSha, entry.id + ' source Git blob');
  assert.equal(hash('sha256', content), entry.sha256, entry.id + ' SHA-256');
  assert.equal(entry.sourceUrl, sourceUrl(entry.sourcePath), entry.id + ' immutable source URL');
  return content;
}

// Read container headers independently of the recorded provenance metadata.
// BigInt handles Matroska's eight-byte unknown segment lengths without precision loss.
function vint(content, offset, keepMarker) {
  assert.ok(offset < content.length, 'truncated EBML integer');
  let length = 1;
  while (length <= 8 && !(content[offset] & (1 << (8 - length)))) length++;
  assert.ok(length <= 8 && offset + length <= content.length, 'valid EBML integer');
  let value = BigInt(keepMarker ? content[offset] : content[offset] & ((1 << (8 - length)) - 1));
  for (let index = 1; index < length; index++) value = value * 256n + BigInt(content[offset + index]);
  return { length, value, unknown: !keepMarker && value === (1n << BigInt(7 * length)) - 1n };
}

function videoMetadata(content) {
  const metadata = { width: 0, height: 0, duration: 0, fps: 0, alpha: false, codec: '' };
  const containers = new Set([0x1a45dfa3, 0x18538067, 0x1549a966, 0x1654ae6b, 0xae, 0xe0]);
  const trackTypes = [];
  let duration = 0;
  let timecodeScale = 1_000_000;
  function walk(start, end) {
    let offset = start;
    while (offset < end) {
      const id = vint(content, offset, true);
      const size = vint(content, offset + id.length, false);
      const begin = offset + id.length + size.length;
      const stop = size.unknown ? end : begin + Number(size.value);
      assert.ok(stop <= end && stop >= begin, 'EBML element stays inside its container');
      const uint = () => {
        let value = 0;
        for (let index = begin; index < stop; index++) value = value * 256 + content[index];
        return value;
      };
      const elementId = Number(id.value);
      if (containers.has(elementId)) walk(begin, stop);
      else if (elementId === 0x2ad7b1) timecodeScale = uint();
      else if (elementId === 0x4489) {
        assert.ok(stop - begin === 4 || stop - begin === 8, 'Matroska duration is a float');
        duration = stop - begin === 8 ? content.readDoubleBE(begin) : content.readFloatBE(begin);
      } else if (elementId === 0xb0) metadata.width = uint();
      else if (elementId === 0xba) metadata.height = uint();
      else if (elementId === 0x53c0) metadata.alpha = uint() === 1;
      else if (elementId === 0x23e383) metadata.fps = 1_000_000_000 / uint();
      else if (elementId === 0x86) metadata.codec = content.toString('ascii', begin, stop);
      else if (elementId === 0x83) trackTypes.push(uint());
      offset = stop;
    }
  }
  walk(0, content.length);
  metadata.duration = duration * timecodeScale / 1_000_000_000;
  return { metadata, trackTypes };
}

test('all 115 unchanged animations match the pinned canonical Git tree, hashes, and native video headers', () => {
  assert.equal(provenance.sourceCommit, commit);
  assert.equal(provenance.upstream, 'https://github.com/PC2005-cloud/dsh-pet');
  assert.equal(provenance.clips.length, 115);
  assert.equal(provenance.totalClips, 115);
  assert.equal(provenance.totalBytes, 58_233_054);
  assert.equal(provenance.clips.reduce((sum, clip) => sum + clip.bytes, 0), provenance.totalBytes);
  const sourceNames = new Set();
  const treeEntries = provenance.clips.map((entry) => {
    const name = path.posix.basename(entry.sourcePath);
    assert.equal(entry.sourcePath, 'dsh-pet/assets/webm/' + name);
    assert.ok(!sourceNames.has(name), 'each source animation appears once');
    sourceNames.add(name);
    const content = checkedAsset(entry);
    const { metadata, trackTypes } = videoMetadata(content);
    assert.deepEqual(trackTypes, [1], entry.id + ' has one video track and no audio');
    assert.equal(metadata.width, 640);
    assert.equal(metadata.height, 360);
    assert.equal(metadata.codec, 'V_VP9');
    assert.equal(metadata.alpha, true, entry.id + ' retains transparent video');
    assert.ok(Math.abs(metadata.fps - 24) < 0.001);
    assert.ok(metadata.duration > 0 && metadata.duration <= 11);
    assert.deepEqual(metadata, entry.media, entry.id + ' recorded metadata matches its header');
    return {
      name: Buffer.from(name),
      bytes: Buffer.concat([Buffer.from('100644 ' + name + '\0'), Buffer.from(entry.gitBlobSha, 'hex')]),
    };
  }).sort((left, right) => Buffer.compare(left.name, right.name));
  assert.equal(gitObjectHash('tree', Buffer.concat(treeEntries.map((entry) => entry.bytes))), upstreamAnimationTree,
    'the vendored set exactly matches the reviewed upstream animation directory');
});

test('the unchanged portrait retains its canonical PNG, transparency, and source identity', () => {
  const entry = provenance.poster;
  assert.equal(entry.sourcePath, 'dsh-pet/assets/pic/notify-done.png');
  assert.equal(entry.gitBlobSha, 'c25012ad21e71ce244d5b8a527e04356d1fac9e0');
  assert.equal(entry.file, 'poster.png');
  const png = checkedAsset(entry);
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.toString('ascii', 12, 16), 'IHDR');
  assert.equal(png.readUInt32BE(16), 192);
  assert.equal(png.readUInt32BE(20), 192);
  assert.equal(png[25], 6, 'portrait remains RGBA');
  assert.equal(entry.alphaChannel, true);
});

test('English runtime metadata addresses every copied asset exactly once with no stray media', () => {
  assert.equal(PET_CLIPS.length, 115);
  assert.equal(new Set(Array.from(PET_CLIPS, (clip) => clip.id)).size, 115);
  assert.equal(new Set(Array.from(PET_CLIPS, (clip) => clip.src)).size, 115);
  for (const clip of PET_CLIPS) {
    const source = provenance.clips.find((entry) => entry.id === clip.id);
    assert.ok(source, clip.id + ' has source provenance');
    assert.match(source.file, /^[a-z0-9-]+\.webm$/);
    assert.match(clip.label, /^[\x20-\x7e]+$/);
    assert.match(clip.category, /^[a-z]+$/);
    assert.equal(clip.label, source.label);
    assert.equal(clip.src, '/assets/pets/bigfish/' + source.file);
    assert.equal(clip.noMirror, source.noMirror);
    assert.equal(clip.duration, source.media.duration);
    assert.equal(path.resolve(webRoot, 'src', '.' + clip.src), path.join(assetRoot, source.file));
  }
  assert.equal(PET_POSTER, '/assets/pets/bigfish/poster.png');
  const expectedFiles = [...provenance.clips.map((entry) => entry.file), 'poster.png', 'NOTICE.md', 'provenance.json'].sort();
  assert.deepEqual(readdirSync(assetRoot).sort(), expectedFiles, 'only reviewed media and attribution ship');
  const webpack = readFileSync(path.join(webRoot, 'webpack.config.js'), 'utf8');
  assert.match(webpack, /['"]\.\/src\/assets['"]/, 'the build copies the runtime asset directory');
});

test('artwork attribution ships with the noncommercial ShareAlike license and modification status', () => {
  const notice = readFileSync(path.join(assetRoot, 'NOTICE.md'), 'utf8');
  assert.equal(provenance.license, 'CC-BY-NC-SA-4.0');
  for (const required of [
    'https://github.com/PC2005-cloud/dsh-pet',
    'https://space.bilibili.com/4456176',
    'https://space.bilibili.com/4168597',
    'https://creativecommons.org/licenses/by-nc-sa/4.0/',
    'https://www.bilibili.com/opus/1247156596114456581',
    commit,
  ]) assert.ok(notice.includes(required), 'attribution includes ' + required);
  assert.match(notice, /Commercial use is prohibited/);
  assert.match(notice, /Distribute modified artwork under the same license/);
  assert.match(notice, /media files are byte-for-byte unchanged/);
  assert.match(notice, /not an official DeepSeek character/);
  assert.match(notice, /Upstream software code is MIT licensed/);
  assert.doesNotMatch(notice, /(?:artwork|animation assets) (?:are|is) MIT licensed/i);
  assert.match(provenance.modifications, /byte-for-byte unchanged/);
});
