import {createHash, randomUUID} from 'node:crypto';
import {mkdir, open, realpath, rename, unlink} from 'node:fs/promises';
import {dirname, join} from 'node:path';

export const ACADEMY_MEDIA_MAX_BYTES = 8 * 1024 * 1024;

const ACADEMY_MEDIA_MAX_DIMENSION = 8192;
const ACADEMY_MEDIA_MAX_PIXELS = 16_777_216;
const ACADEMY_MEDIA_BODY_OVERHEAD = 128 * 1024;
const ACADEMY_MEDIA_MAX_BODY_BYTES = ACADEMY_MEDIA_MAX_BYTES + ACADEMY_MEDIA_BODY_OVERHEAD;
const ACADEMY_MEDIA_BODY_TIMEOUT_MS = 10_000;
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const PNG_END = Buffer.from('0000000049454e44ae426082', 'hex');
const JPEG_FRAME_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
  0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

const invalidRequest = () => ({status: 400, error: 'INVALID_REQUEST'});
const bodyTooLarge = () => ({status: 413, error: 'BODY_TOO_LARGE'});
const bodyTimeout = () => ({status: 408, error: 'BODY_TIMEOUT'});
const requestCancelled = () => ({status: 499, error: 'REQUEST_CANCELLED'});
const mediaTypeRequired = () => ({status: 415, error: 'MEDIA_TYPE_REQUIRED'});

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function objectPath(root, attemptId, digest) {
  if (typeof attemptId !== 'string' || !UUID_V7.test(attemptId) ||
      typeof digest !== 'string' || !SHA256.test(digest)) {
    throw new Error('ACADEMY_MEDIA_KEY_INVALID');
  }
  return join(root, attemptId.toLowerCase(), digest);
}

/**
 * Filesystem adapter for an explicitly supplied private directory. The
 * directory is resolved once and no path or URL is exposed to callers.
 */
export async function createIsolatedAcademyMediaStore(existingPrivateDirectory) {
  if (typeof existingPrivateDirectory !== 'string' || existingPrivateDirectory.length === 0) {
    throw new Error('ACADEMY_MEDIA_DIRECTORY_INVALID');
  }
  const root = await realpath(existingPrivateDirectory);

  const get = async (attemptId, digest) => {
    const file = await open(objectPath(root, attemptId, digest), 'r').catch(error => {
      if (error?.code === 'ENOENT') return null;
      throw error;
    });
    if (!file) return null;
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size < 1 || info.size > ACADEMY_MEDIA_MAX_BYTES) {
        throw new Error('ACADEMY_MEDIA_SIZE_INVALID');
      }
      const bytes = Buffer.alloc(info.size);
      for (let offset = 0; offset < bytes.length;) {
        const {bytesRead} = await file.read(bytes, offset, bytes.length - offset, offset);
        if (bytesRead === 0) throw new Error('ACADEMY_MEDIA_INCOMPLETE');
        offset += bytesRead;
      }
      return bytes;
    } finally {
      await file.close();
    }
  };

  return {
    get,
    async discard(attemptId,digest) {
      await unlink(objectPath(root,attemptId,digest)).catch(error => {
        if (error?.code!=='ENOENT') throw error;
      });
    },
    async put(attemptId, digest, input) {
      if (!Buffer.isBuffer(input) || input.length < 1 || input.length > ACADEMY_MEDIA_MAX_BYTES) {
        throw new Error('ACADEMY_MEDIA_SIZE_INVALID');
      }
      const target = objectPath(root, attemptId, digest);
      if (typeof digest !== 'string' || !SHA256.test(digest) || sha256(input) !== digest) {
        throw new Error('ACADEMY_MEDIA_DIGEST_INVALID');
      }
      const bytes = Buffer.from(input);
      const existing = await get(attemptId, digest);
      if (existing) {
        if (!existing.equals(bytes)) throw new Error('ACADEMY_MEDIA_DIGEST_INVALID');
        return;
      }

      await mkdir(dirname(target), {recursive: true, mode: 0o700});
      const pending = join(dirname(target), `.${randomUUID()}.pending`);
      const file = await open(pending, 'wx', 0o600);
      try {
        try {
          await file.writeFile(bytes);
          await file.sync();
        } finally {
          await file.close();
        }
        // Only complete bytes become visible. A same-key race has already
        // verified the same content digest in both writers.
        await rename(pending, target);
      } finally {
        await unlink(pending).catch(error => {
          if (error?.code !== 'ENOENT') throw error;
        });
      }
    },
  };
}

function dimensionsWithinLimit(width, height) {
  return width > 0 && height > 0 &&
    width <= ACADEMY_MEDIA_MAX_DIMENSION && height <= ACADEMY_MEDIA_MAX_DIMENSION &&
    width * height <= ACADEMY_MEDIA_MAX_PIXELS;
}

function isPng(bytes) {
  if (bytes.length < 45 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE) ||
      bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR' ||
      !dimensionsWithinLimit(bytes.readUInt32BE(16), bytes.readUInt32BE(20)) ||
      !bytes.subarray(-12).equals(PNG_END)) return false;

  let hasData = false;
  for (let offset = 8; offset <= bytes.length - 12;) {
    const length = bytes.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > bytes.length) return false;
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    if (type === 'IDAT' && length > 0) hasData = true;
    if (type === 'IEND') return hasData && length === 0 && end === bytes.length;
    offset = end;
  }
  return false;
}

function isJpeg(bytes) {
  if (bytes.length < 16 || bytes.readUInt16BE(0) !== 0xffd8 ||
      bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return false;

  let hasFrame = false;
  const imageEnd = bytes.length - 2;
  for (let offset = 2; offset < imageEnd;) {
    if (bytes[offset++] !== 0xff) return false;
    while (offset < imageEnd && bytes[offset] === 0xff) offset++;
    if (offset >= imageEnd) return false;
    const marker = bytes[offset++];
    if (offset + 2 > imageEnd) return false;
    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > imageEnd) return false;
    if (marker === 0xda) return hasFrame && length >= 6 && offset + length < imageEnd;
    if (JPEG_FRAME_MARKERS.has(marker)) {
      if (length < 8 || !dimensionsWithinLimit(bytes.readUInt16BE(offset + 3), bytes.readUInt16BE(offset + 5))) {
        return false;
      }
      hasFrame = true;
    }
    offset += length;
  }
  return false;
}

export function detectAcademyMedia(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > ACADEMY_MEDIA_MAX_BYTES) {
    return undefined;
  }
  if (isPng(bytes)) return 'image/png';
  if (isJpeg(bytes)) return 'image/jpeg';
  // Accept the recorder's canonical WAV shape only: mono, signed 16-bit PCM,
  // a single bounded data chunk, and no extra chunks or trailing payload.
  if (bytes.length > 44 && bytes.toString('latin1',0,4)==='RIFF' &&
      bytes.toString('latin1',8,16)==='WAVEfmt ' && bytes.toString('latin1',36,40)==='data' &&
      bytes.readUInt32LE(4)===bytes.length-8 && bytes.readUInt32LE(16)===16 &&
      bytes.readUInt16LE(20)===1 && bytes.readUInt16LE(22)===1 &&
      bytes.readUInt16LE(32)===2 && bytes.readUInt16LE(34)===16) {
    const rate = bytes.readUInt32LE(24);
    const size = bytes.length-44;
    if (rate>=8000 && rate<=48000 && bytes.readUInt32LE(28)===rate*2 &&
        bytes.readUInt32LE(40)===size && size%2===0 && size<=rate*2*60) return 'audio/wav';
  }
  return undefined;
}

class BodyFailure extends Error {
  constructor(result) {
    super(result.error);
    this.result = result;
  }
}

function stopReader(reader) {
  try {
    const cancelled = reader.cancel();
    if (cancelled && typeof cancelled.catch === 'function') cancelled.catch(() => {});
  } catch {}
  try { reader.releaseLock(); } catch {}
}

async function readBoundedBody(request) {
  let body;
  try { body = request.body; } catch { return invalidRequest(); }
  if (!body || typeof body.getReader !== 'function') return invalidRequest();

  const contentLength = request.headers.get('content-length');
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength.trim())) return invalidRequest();
    const declared = Number(contentLength);
    if (!Number.isSafeInteger(declared)) return bodyTooLarge();
    if (declared > ACADEMY_MEDIA_MAX_BODY_BYTES) {
      try { const cancelled = body.cancel(); if (cancelled?.catch) cancelled.catch(() => {}); } catch {}
      return bodyTooLarge();
    }
  }

  let reader;
  try { reader = body.getReader(); } catch { return invalidRequest(); }
  const signal = request.signal;
  if (signal?.aborted) {
    stopReader(reader);
    return requestCancelled();
  }

  let finished = false;
  let timer;
  let onAbort;
  const chunks = [];
  let size = 0;
  const reading = (async () => {
    try {
      for (;;) {
        const item = await reader.read();
        if (item.done) return Buffer.concat(chunks, size);
        if (!(item.value instanceof Uint8Array)) {
          stopReader(reader);
          throw new BodyFailure(invalidRequest());
        }
        size += item.value.byteLength;
        if (size > ACADEMY_MEDIA_MAX_BODY_BYTES) {
          stopReader(reader);
          throw new BodyFailure(bodyTooLarge());
        }
        chunks.push(Buffer.from(item.value));
      }
    } finally {
      finished = true;
    }
  })();

  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new BodyFailure(bodyTimeout())), ACADEMY_MEDIA_BODY_TIMEOUT_MS);
  });
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(new BodyFailure(requestCancelled()));
    signal?.addEventListener?.('abort', onAbort, {once: true});
  });

  try {
    return await Promise.race([reading, timeout, aborted]);
  } catch (error) {
    if (error instanceof BodyFailure) return error.result;
    return invalidRequest();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onAbort);
    if (!finished) stopReader(reader);
    else {
      try { reader.releaseLock(); } catch {}
    }
    void reading.catch(() => {});
  }
}

function isUuidV7(value) {
  return typeof value === 'string' && UUID_V7.test(value);
}

function isMultipartContentType(value) {
  return typeof value === 'string' && value.split(';', 1)[0].trim().toLowerCase() === 'multipart/form-data';
}

function isFile(value) {
  return typeof File === 'function' && value instanceof File;
}

/**
 * Parse the browser's multipart media submission without handing an
 * unbounded request stream to a multipart parser. Non-multipart requests are
 * outside this helper's operation and return null for the transport parent.
 */
export async function readAcademyMediaSubmission(request) {
  if (!request || typeof request.headers?.get !== 'function') return null;
  if (request.method && request.method.toUpperCase() !== 'POST') return null;
  const contentType = request.headers.get('content-type');
  if (!isMultipartContentType(contentType)) return null;

  const body = await readBoundedBody(request);
  if (body && body.status) return body;
  if (!Buffer.isBuffer(body) || body.length === 0) return invalidRequest();
  if (request.signal?.aborted) return requestCancelled();

  let form;
  try {
    // Reconstruct only the content type needed by the standard parser. The
    // caller's other request headers must not cross this parsing boundary.
    const parsedRequest = new Request('http://academy.invalid/media', {
      method: 'POST',
      headers: {'content-type': contentType},
      body,
    });
    form = await parsedRequest.formData();
  } catch {
    return invalidRequest();
  }

  const entries = Array.from(form.entries());
  if (entries.length < 4 || entries.length > 6) return invalidRequest();
  const seen = new Set();
  const fields = new Map();
  let mediaFile;
  for (const [name, value] of entries) {
    if (seen.has(name) || !['assignmentId', 'versionId', 'requestId', 'previousAttemptId', 'response', 'media'].includes(name)) {
      return invalidRequest();
    }
    seen.add(name);
    if (name === 'media') {
      if (!isFile(value)) return invalidRequest();
      mediaFile = value;
    } else {
      if (typeof value !== 'string') return invalidRequest();
      fields.set(name, value);
    }
  }

  if (!seen.has('assignmentId') || !seen.has('versionId') || !seen.has('requestId') || !seen.has('media') ||
      !isUuidV7(fields.get('assignmentId')) || !isUuidV7(fields.get('versionId')) ||
      !isUuidV7(fields.get('requestId'))) return invalidRequest();
  const response = fields.has('response') ? fields.get('response') : '';
  const previousAttemptId = fields.get('previousAttemptId') || null;
  if (previousAttemptId !== null && !isUuidV7(previousAttemptId)) return invalidRequest();
  if (typeof response !== 'string' || response.length > 5000 || !response.isWellFormed() || response.includes('\0')) return invalidRequest();

  if (!Number.isSafeInteger(mediaFile.size) || mediaFile.size < 1 || mediaFile.size > ACADEMY_MEDIA_MAX_BYTES) {
    return mediaFile.size > ACADEMY_MEDIA_MAX_BYTES ? bodyTooLarge() : mediaTypeRequired();
  }
  let media;
  try { media = Buffer.from(await mediaFile.arrayBuffer()); } catch { return invalidRequest(); }
  if (media.length !== mediaFile.size) return invalidRequest();
  const originalType = typeof mediaFile.type === 'string' ? mediaFile.type.toLowerCase() : '';
  const claimedType = originalType==='audio/x-wav' ? 'audio/wav' : originalType;
  if (!['image/png','image/jpeg','audio/wav'].includes(claimedType)) return mediaTypeRequired();
  const actualType = detectAcademyMedia(media);
  if (!actualType || actualType !== claimedType) return mediaTypeRequired();

  return {
    assignmentId: fields.get('assignmentId'),
    versionId: fields.get('versionId'),
    requestId: fields.get('requestId'),
    previousAttemptId,
    response,
    media,
    mediaType: actualType,
  };
}
