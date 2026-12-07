import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sanitizeJpeg } from "./jpeg.js";

const jpeg = readFileSync(new URL("./fixtures/valid.jpg", import.meta.url));

describe("sanitizeJpeg", () => {
  it("accepts a real JPEG and removes metadata segments", () => {
    const metadata = Buffer.from([0xff, 0xe1, 0x00, 0x08, 0x45, 0x58, 0x49, 0x46, 0x00, 0x00]);
    const uploaded = Buffer.concat([jpeg.subarray(0, 2), metadata, jpeg.subarray(2)]);
    expect(sanitizeJpeg(uploaded)).toEqual(sanitizeJpeg(jpeg));
  });

  it("rejects a marker-only fake, truncated data, and trailing polyglot bytes", () => {
    for (const input of [
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9]),
      jpeg.subarray(0, jpeg.length - 10),
      Buffer.concat([jpeg, Buffer.from("<script>alert(1)</script>")]),
    ]) expect(() => sanitizeJpeg(input)).toThrow();
  });

  it("rejects dimensions above the browser's 1600px output limit", () => {
    const oversized = Buffer.from(jpeg);
    const frame = oversized.indexOf(Buffer.from([0xff, 0xc0]));
    expect(frame).toBeGreaterThan(0);
    oversized.writeUInt16BE(1601, frame + 7);
    expect(() => sanitizeJpeg(oversized)).toThrow();
  });
});
