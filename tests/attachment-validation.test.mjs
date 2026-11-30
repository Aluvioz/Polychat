import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_MESSAGE,
  validateAttachment,
} from "../src/storage/attachment-validation.mjs";
import { scanAttachment } from "../src/storage/antimalware-scanner.mjs";

const pdf = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer << /Root 1 0 R >>\n%%EOF\n");
const jpeg = new Uint8Array([
  0xff,0xd8,
  0xff,0xe0,0x00,0x10,0x4a,0x46,0x49,0x46,0x00,0x01,0x01,0x00,0x00,0x01,0x00,0x01,0x00,0x00,
  0xff,0xc0,0x00,0x0b,0x08,0x00,0x01,0x00,0x01,0x01,0x01,0x11,0x00,
  0xff,0xda,0x00,0x08,0x01,0x01,0x00,0x00,0x3f,0x00,
  0x00,0xff,0xd9,
]);

test("accepts structurally marked PDF with matching extension and MIME", () => {
  assert.equal(validateAttachment({filename:"document.pdf",mimeType:"application/pdf",bytes:pdf}).ok,true);
});
test("rejects password-protected/encrypted PDF", () => {
  const encrypted = new TextEncoder().encode("%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Encrypt 2 0 R /Root 1 0 R >>\n%%EOF");
  assert.equal(validateAttachment({filename:"locked.pdf",mimeType:"application/pdf",bytes:encrypted}).reason,"invalid_or_encrypted_pdf");
});
test("accepts structurally valid JPEG", () => {
  assert.equal(validateAttachment({filename:"photo.jpg",mimeType:"image/jpeg",bytes:jpeg}).ok,true);
});
test("rejects JPEG with truncated segment", () => {
  const malformed = new Uint8Array([0xff,0xd8,0xff,0xe0,0x00,0x20,0x00,0xff,0xd9]);
  assert.equal(validateAttachment({filename:"broken.jpg",mimeType:"image/jpeg",bytes:malformed}).ok,false);
});
test("rejects extension and MIME mismatch", () => {
  assert.equal(validateAttachment({filename:"photo.pdf",mimeType:"image/jpeg",bytes:jpeg}).reason,"unsupported_format");
});
test("rejects bytes that do not match PDF", () => {
  assert.equal(validateAttachment({filename:"fake.pdf",mimeType:"application/pdf",bytes:jpeg}).ok,false);
});
test("rejects MIME types outside PDF/JPEG allowlist", () => {
  assert.equal(validateAttachment({filename:"archive.zip",mimeType:"application/zip",bytes:new Uint8Array([0x50,0x4b])}).status,415);
});
test("rejects empty and oversized files", () => {
  assert.equal(validateAttachment({filename:"empty.pdf",mimeType:"application/pdf",bytes:new Uint8Array()}).status,400);
  assert.equal(validateAttachment({filename:"large.pdf",mimeType:"application/pdf",bytes:new Uint8Array(MAX_ATTACHMENT_BYTES+1)}).status,413);
});
test("strips path separators and control characters from filenames", () => {
  assert.equal(validateAttachment({filename:"../../folder\\report.pdf\u0000",mimeType:"application/pdf",bytes:pdf}).filename,"report.pdf");
});
test("exports the five-attachments-per-message product limit", () => {
  assert.equal(MAX_ATTACHMENTS_PER_MESSAGE,5);
});
test("blocks the EICAR demonstration signature", async () => {
  const result = await scanAttachment(new TextEncoder().encode("prefix X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H* suffix"));
  assert.equal(result.status,"blocked");
});
test("keeps invalid scanner input inconclusive", async () => {
  assert.equal((await scanAttachment(new Uint8Array())).status,"inconclusive");
});

test("removes JPEG APP1 metadata before returning bytes", () => {
  const app1 = new Uint8Array([
    0xff,0xe1,0x00,0x10,
    0x45,0x78,0x69,0x66,0x00,0x00,0x01,0x02,0x03,0x04,0x05,0x06,0x07,0x08,
  ]);
  const withExif = new Uint8Array([
    ...jpeg.subarray(0,2),
    ...app1,
    ...jpeg.subarray(2),
  ]);
  const result = validateAttachment({
    filename:"photo.jpeg",
    mimeType:"image/jpeg",
    bytes:withExif,
  });
  assert.equal(result.ok,true);
  assert.equal(result.metadataRemoved,true);
  assert.equal(result.bytes.length, jpeg.length);
});


test("sanitizes JPEG files with a large scan payload without argument overflow", () => {
  const scanData = new Uint8Array(1024 * 1024);
  scanData.fill(0x01);
  const prefix = jpeg.subarray(0, jpeg.length - 3);
  const largeJpeg = new Uint8Array(prefix.length + scanData.length + 2);
  largeJpeg.set(prefix, 0);
  largeJpeg.set(scanData, prefix.length);
  largeJpeg.set([0xff, 0xd9], prefix.length + scanData.length);

  const result = validateAttachment({
    filename: "large-photo.jpg",
    mimeType: "image/jpeg",
    bytes: largeJpeg,
  });

  assert.equal(result.ok, true);
  assert.equal(result.bytes.length, largeJpeg.length);
});
