// Slices raw .wav master recordings in `package/audio/` according to `SPRITE_DATA`
// and encodes each press/release variant as a standalone AAC .m4a file under
// `package/assets/<sound-name>/<sampleId>.m4a`.
//
// Existing files and folders inside `package/assets/` are removed first so
// stale assets never linger. Extra .wav files in `package/audio/` that are not
// referenced by `SPRITE_DATA` are ignored.
//
// Uses `/usr/bin/afconvert` on macOS, falling back to `ffmpeg` elsewhere.
// Run via: `pnpm slice-audio`

import { execFile } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { SPRITE_DATA } from '../package/src/core/sprite-data.ts';

const execFileAsync = promisify(execFile);

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const AUDIO_DIR = join(repoRoot, 'package/audio');
const ASSETS_DIR = join(repoRoot, 'package/assets');
const AFCONVERT_BIN = '/usr/bin/afconvert';
const CONCURRENCY = 8;
const FADE_OUT_SECONDS = 0.002;

/**
 * Parse a RIFF WAVE file buffer, locating the `fmt ` and `data` chunks.
 * Supports PCM (1), IEEE Float32 (3), and WAVE_FORMAT_EXTENSIBLE (0xFFFE).
 */
function parseWav(buffer, filePath) {
  if (buffer.length < 12) {
    throw new Error(`Invalid WAV file (too short): ${filePath}`);
  }
  if (
    buffer.toString('ascii', 0, 4) !== 'RIFF' ||
    buffer.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    throw new Error(`Invalid RIFF/WAVE header: ${filePath}`);
  }

  let fmt = null;
  let dataOffset = -1;
  let dataSize = -1;

  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const payloadStart = offset + 8;
    const payloadEnd = payloadStart + chunkSize;

    if (payloadEnd > buffer.length) {
      throw new Error(
        `Truncated WAV chunk "${chunkId}" in ${filePath} (expected ${chunkSize} bytes)`,
      );
    }

    if (chunkId === 'fmt ') {
      if (chunkSize < 16) {
        throw new Error(`Invalid fmt chunk size (${chunkSize}) in ${filePath}`);
      }
      const rawAudioFormat = buffer.readUInt16LE(payloadStart);
      const numChannels = buffer.readUInt16LE(payloadStart + 2);
      const sampleRate = buffer.readUInt32LE(payloadStart + 4);
      const byteRate = buffer.readUInt32LE(payloadStart + 8);
      const blockAlign = buffer.readUInt16LE(payloadStart + 12);
      const bitsPerSample = buffer.readUInt16LE(payloadStart + 14);

      let audioFormat = rawAudioFormat;
      if (rawAudioFormat === 0xfffe) {
        if (chunkSize < 40) {
          throw new Error(
            `Invalid WAVE_FORMAT_EXTENSIBLE fmt chunk (${chunkSize} bytes) in ${filePath}`,
          );
        }
        audioFormat = buffer.readUInt16LE(payloadStart + 24);
      }

      if (audioFormat !== 1 && audioFormat !== 3) {
        throw new Error(
          `Unsupported WAV audioFormat ${audioFormat} in ${filePath}`,
        );
      }
      if (
        audioFormat === 1 &&
        bitsPerSample !== 8 &&
        bitsPerSample !== 16 &&
        bitsPerSample !== 24 &&
        bitsPerSample !== 32
      ) {
        throw new Error(
          `Unsupported PCM bitsPerSample ${bitsPerSample} in ${filePath}`,
        );
      }
      if (audioFormat === 3 && bitsPerSample !== 32) {
        throw new Error(
          `Unsupported IEEE Float bitsPerSample ${bitsPerSample} in ${filePath}`,
        );
      }
      if (
        numChannels <= 0 ||
        sampleRate <= 0 ||
        blockAlign !== numChannels * (bitsPerSample / 8)
      ) {
        throw new Error(`Invalid WAV format geometry in ${filePath}`);
      }

      fmt = {
        audioFormat,
        numChannels,
        sampleRate,
        byteRate,
        blockAlign,
        bitsPerSample,
      };
    } else if (chunkId === 'data') {
      dataOffset = payloadStart;
      dataSize = chunkSize;
    }

    // RIFF chunks are word-aligned (2 bytes): odd-sized chunks have a pad byte.
    offset = payloadEnd + (chunkSize % 2);
  }

  if (!fmt) {
    throw new Error(`Missing fmt chunk in ${filePath}`);
  }
  if (dataOffset < 0 || dataSize < 0) {
    throw new Error(`Missing data chunk in ${filePath}`);
  }

  return {
    ...fmt,
    data: buffer.subarray(dataOffset, dataOffset + dataSize),
  };
}

/**
 * Apply a linear 2ms fade-out at the end of a PCM/Float32 slice buffer while
 * leaving frame 0 untouched so attack transients are preserved.
 */
function applyTailFadeOut(sliceBuf, wav) {
  const totalFrames = Math.floor(sliceBuf.length / wav.blockAlign);
  const fadeFrames = Math.min(
    Math.max(0, totalFrames - 1),
    Math.round(FADE_OUT_SECONDS * wav.sampleRate),
  );
  if (fadeFrames <= 0) return;

  const fadeStartFrame = totalFrames - fadeFrames;
  const bytesPerSample = wav.bitsPerSample / 8;

  for (let i = 0; i < fadeFrames; i++) {
    const frame = fadeStartFrame + i;
    const gain = fadeFrames > 1 ? (fadeFrames - 1 - i) / (fadeFrames - 1) : 0;

    for (let ch = 0; ch < wav.numChannels; ch++) {
      const pos = frame * wav.blockAlign + ch * bytesPerSample;

      if (wav.audioFormat === 3 && wav.bitsPerSample === 32) {
        const sample = sliceBuf.readFloatLE(pos);
        sliceBuf.writeFloatLE(sample * gain, pos);
      } else if (wav.audioFormat === 1 && wav.bitsPerSample === 16) {
        const sample = sliceBuf.readInt16LE(pos);
        const scaled = Math.max(
          -32768,
          Math.min(32767, Math.round(sample * gain)),
        );
        sliceBuf.writeInt16LE(scaled, pos);
      } else if (wav.audioFormat === 1 && wav.bitsPerSample === 24) {
        let sample =
          sliceBuf[pos] | (sliceBuf[pos + 1] << 8) | (sliceBuf[pos + 2] << 16);
        if (sample & 0x800000) {
          sample |= ~0xffffff;
        }
        const scaled = Math.max(
          -8388608,
          Math.min(8388607, Math.round(sample * gain)),
        );
        sliceBuf[pos] = scaled & 0xff;
        sliceBuf[pos + 1] = (scaled >> 8) & 0xff;
        sliceBuf[pos + 2] = (scaled >> 16) & 0xff;
      } else if (wav.audioFormat === 1 && wav.bitsPerSample === 32) {
        const sample = sliceBuf.readInt32LE(pos);
        const scaled = Math.max(
          -2147483648,
          Math.min(2147483647, Math.round(sample * gain)),
        );
        sliceBuf.writeInt32LE(scaled, pos);
      } else if (wav.audioFormat === 1 && wav.bitsPerSample === 8) {
        const centered = sliceBuf.readUInt8(pos) - 128;
        const scaled = Math.max(
          0,
          Math.min(255, Math.round(centered * gain) + 128),
        );
        sliceBuf.writeUInt8(scaled, pos);
      }
    }
  }
}

/**
 * Wrap raw PCM/Float32 frames in a canonical 44-byte RIFF WAVE header.
 */
function buildWavBuffer(wav, sliceData) {
  const header = Buffer.allocUnsafe(44);
  const bytesPerSample = wav.bitsPerSample / 8;
  const blockAlign = wav.numChannels * bytesPerSample;
  const byteRate = wav.sampleRate * blockAlign;

  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + sliceData.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(wav.audioFormat, 20);
  header.writeUInt16LE(wav.numChannels, 22);
  header.writeUInt32LE(wav.sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(wav.bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(sliceData.length, 40);

  return Buffer.concat([header, sliceData]);
}

async function encodeM4a(tmpWavPath, outM4aPath, useAfconvert) {
  if (useAfconvert) {
    await execFileAsync(AFCONVERT_BIN, [
      '-f',
      'm4af',
      '-d',
      'aac',
      '-b',
      '128000',
      tmpWavPath,
      outM4aPath,
    ]);
    return;
  }

  await execFileAsync('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    tmpWavPath,
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    outM4aPath,
  ]);
}

async function runWithConcurrency(items, concurrency, worker) {
  let index = 0;
  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (index < items.length) {
        const current = items[index++];
        await worker(current);
      }
    },
  );
  await Promise.all(workers);
}

async function main() {
  mkdirSync(ASSETS_DIR, { recursive: true });

  // Clean everything currently in package/assets/ (old sprite .mp3s or stale dirs).
  const existingEntries = readdirSync(ASSETS_DIR);
  for (const entry of existingEntries) {
    rmSync(join(ASSETS_DIR, entry), { recursive: true, force: true });
  }
  if (existingEntries.length > 0) {
    console.log(
      `[slice-audio] cleaned ${existingEntries.length} existing entry(ies) from package/assets/`,
    );
  }

  const useAfconvert = existsSync(AFCONVERT_BIN);

  const soundEntries = Object.entries(SPRITE_DATA);
  const tempDir = mkdtempSync(join(tmpdir(), 'button-sounds-slice-'));

  try {
    const jobs = [];

    for (const [name, spriteMap] of soundEntries) {
      const wavPath = join(AUDIO_DIR, `${name}.wav`);
      if (!existsSync(wavPath)) {
        throw new Error(`Missing source WAV for "${name}": ${wavPath}`);
      }

      const wav = parseWav(readFileSync(wavPath), wavPath);
      const totalFrames = Math.floor(wav.data.length / wav.blockAlign);
      const soundOutDir = join(ASSETS_DIR, name);
      mkdirSync(soundOutDir, { recursive: true });

      for (const [sampleId, [startMs, durationMs]] of Object.entries(
        spriteMap,
      )) {
        const startFrame = Math.max(
          0,
          Math.round((startMs / 1000) * wav.sampleRate),
        );
        const frameCount = Math.max(
          1,
          Math.round((durationMs / 1000) * wav.sampleRate),
        );
        const endFrame = Math.min(totalFrames, startFrame + frameCount);

        if (endFrame <= startFrame) {
          throw new Error(
            `Slice "${name}/${sampleId}" (${startMs}ms, ${durationMs}ms) falls past end of ${wavPath} (${totalFrames} frames)`,
          );
        }

        const sliceBytes = Buffer.from(
          wav.data.subarray(
            startFrame * wav.blockAlign,
            endFrame * wav.blockAlign,
          ),
        );
        applyTailFadeOut(sliceBytes, wav);

        const tmpWavPath = join(tempDir, `${name}__${sampleId}.wav`);
        writeFileSync(tmpWavPath, buildWavBuffer(wav, sliceBytes));

        jobs.push({
          tmpWavPath,
          outM4aPath: join(soundOutDir, `${sampleId}.m4a`),
        });
      }
    }

    await runWithConcurrency(jobs, CONCURRENCY, async (job) => {
      try {
        await encodeM4a(job.tmpWavPath, job.outM4aPath, useAfconvert);
      } finally {
        rmSync(job.tmpWavPath, { force: true });
      }
    });

    console.log(
      `[slice-audio] encoded ${jobs.length} clip(s) across ${soundEntries.length} sound(s) using ${useAfconvert ? 'afconvert' : 'ffmpeg'}`,
    );
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

await main();
