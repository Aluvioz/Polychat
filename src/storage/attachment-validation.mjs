export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_MESSAGE = 5;

const MIME_BY_EXTENSION = Object.freeze({
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
});

function safeFilename(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/\\\\/g, "/")
    .split("/")
    .pop()
    .replace(/[\\u0000-\\u001f\\u007f]/g, "")
    .trim();
}

function hasPdfSignature(bytes) {
  if (bytes.length < 15) return false;
  const header = new TextDecoder("latin1").decode(bytes.subarray(0, 8));
  if (!header.startsWith("%PDF-")) return false;
  const tail = new TextDecoder("latin1").decode(bytes.subarray(Math.max(0, bytes.length - 2048)));
  if (!tail.includes("%%EOF")) return false;
  // Encrypted PDFs require a password-capable parser and are rejected by policy.
  const documentText = new TextDecoder("latin1").decode(bytes);
  if (/\\/Encrypt\\b/.test(documentText)) return false;
  return /\\b\\d+\\s+\\d+\\s+obj\\b/.test(documentText) &&
    /\\btrailer\\b|\\/Root\\b/.test(documentText);
}

function stripJpegExif(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const output = [0xff, 0xd8];
  let offset = 2;
  let sawFrame = false;
  let sawScan = false;

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const markerStart = offset;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) return null;
    const marker = bytes[offset++];
    if (marker === 0xd9) {
      output.push(0xff, 0xd9);
      return sawFrame && sawScan && offset === bytes.length
        ? new Uint8Array(output)
        : null;
    }
    if (marker === 0xda) {
      if (offset + 2 > bytes.length) return null;
      const length = (bytes[offset] << 8) | bytes[offset + 1];
      if (length < 2 || offset + length > bytes.length) return null;
      output.push(...bytes.subarray(markerStart, offset + length));
      offset += length;
      const end = bytes.length - 2;
      if (end < offset || bytes[end] !== 0xff || bytes[end + 1] !== 0xd9) return null;
      output.push(...bytes.subarray(offset, bytes.length));
      sawScan = true;
      return sawFrame ? new Uint8Array(output) : null;
    }
    // Standalone markers have no length field.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      output.push(0xff, marker);
      continue;
    }
    if (offset + 2 > bytes.length) return null;
    const length = (bytes[offset] << 8) | bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) return null;
    const segment = bytes.subarray(markerStart, offset + length);
    if (marker !== 0xe1) output.push(...segment); // Drop APP1 (EXIF/XMP) metadata.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      sawFrame = true;
    }
    offset += length;
  }
  return null;
}

/**
 * Checks the declared type and basic container structure. JPEG APP1 metadata is
 * removed before persistence. This is not a general-purpose PDF/JPEG decoder.
 */
export function validateAttachment({ filename, mimeType, bytes }) {
  const normalizedFilename = safeFilename(filename);
  if (!normalizedFilename || !(bytes instanceof Uint8Array)) {
    return { ok: false, status: 400, reason: "invalid_file" };
  }
  if (bytes.length === 0) return { ok: false, status: 400, reason: "empty_file" };
  if (bytes.length > MAX_ATTACHMENT_BYTES) {
    return { ok: false, status: 413, reason: "file_too_large" };
  }

  const extension = normalizedFilename.includes(".")
    ? normalizedFilename.split(".").pop().toLowerCase()
    : "";
  const expectedMimeType = MIME_BY_EXTENSION[extension];
  if (!expectedMimeType || mimeType !== expectedMimeType) {
    return { ok: false, status: 415, reason: "unsupported_format" };
  }

  if (expectedMimeType === "application/pdf") {
    if (!hasPdfSignature(bytes)) {
      return { ok: false, status: 415, reason: "invalid_or_encrypted_pdf" };
    }
    return {
      ok: true,
      filename: normalizedFilename,
      extension,
      mimeType: expectedMimeType,
      sizeBytes: bytes.length,
      bytes,
    };
  }

  const sanitized = stripJpegExif(bytes);
  if (!sanitized) {
    return { ok: false, status: 415, reason: "invalid_jpeg_structure" };
  }
  return {
    ok: true,
    filename: normalizedFilename,
    extension,
    mimeType: expectedMimeType,
    sizeBytes: sanitized.length,
    bytes: sanitized,
    metadataRemoved: sanitized.length !== bytes.length,
  };
}
