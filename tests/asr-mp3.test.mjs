import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";

import { inspectMp3, makeAsr } from "../asr-mimo.mjs";

function mp3Frame(version, sampleRate, kbps, { padded = false, xing = false } = {}) {
  const mpeg1 = version === 3;
  const rates = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  const ratesInKbps = mpeg1
    ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
    : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  const length = Math.floor((mpeg1 ? 144000 : 72000) * kbps / sampleRate) + Number(padded);
  const frame = Buffer.alloc(length);
  frame.set([0xff, 0xe3 | (version << 3), (ratesInKbps.indexOf(kbps) << 4) | (rates[version].indexOf(sampleRate) << 2) | (padded ? 2 : 0), 0]);
  if (xing) frame.write("Xing", mpeg1 ? 36 : 21, "ascii");
  return frame;
}

function clip(frameCount, { variable = false } = {}) {
  return Buffer.concat(Array.from({ length: frameCount }, (_, index) => mp3Frame(2, 16000, variable ? (index % 2 ? 144 : 8) : 96)));
}

test("MP3 duration is frame-based for variable and fixed bitrates", () => {
  assert.equal(inspectMp3(clip(224, { variable: true })).durationMs, 8064);
  assert.equal(inspectMp3(clip(224)).durationMs, 8064);
  assert.equal(inspectMp3(Buffer.concat([mp3Frame(3, 44100, 96, { padded: true }), mp3Frame(3, 44100, 192)])).durationMs, 52);
  assert.equal(inspectMp3(Buffer.concat([mp3Frame(0, 8000, 32), mp3Frame(0, 8000, 56)])).durationMs, 144);
});

test("MP3 duration excludes ID3 and a Xing metadata frame", () => {
  const id3Header = Buffer.from([0x49, 0x44, 0x33, 4, 0, 0x10, 0, 0, 0, 0]);
  const id3Footer = Buffer.concat([Buffer.from("3DI"), id3Header.subarray(3)]);
  const id3v1 = Buffer.alloc(128);
  id3v1.write("TAG");
  const tagged = Buffer.concat([id3Header, id3Footer, mp3Frame(2, 16000, 8, { xing: true }), clip(224, { variable: true }), id3v1]);
  assert.equal(inspectMp3(tagged).durationMs, 8064);
});

test("MP3 does not accept a stray sync word or a truncated last frame", () => {
  assert.equal(inspectMp3(Buffer.from([0xff, 0xf3, 0x18, 0])), null);
  assert.equal(inspectMp3(clip(3).subarray(0, -1)), null);
});

test("ASR accepts a short VBR clip and still rejects one over its configured duration", async () => {
  let requests = 0;
  const asr = makeAsr({
    env: { HS_ASR_MAX_SEC: "16" },
    getKey: async () => "fixture-key",
    fetchImpl: async () => {
      requests++;
      return Response.json({ choices: [{ message: { content: "fixture transcript" } }] });
    },
  });
  function request(buf) {
    const req = Readable.from([buf]);
    req.headers = { "content-type": "audio/mpeg", "content-length": String(buf.length) };
    return asr.transcribe(req, "fixture-session");
  }
  const short = await request(clip(224, { variable: true }));
  assert.equal(short.status, 200);
  assert.equal(short.body.durationMs, 8064);
  const tooLong = await request(clip(445, { variable: true }));
  assert.equal(tooLong.status, 400);
  assert.equal(tooLong.body.code, "too_long");
  assert.equal(requests, 1);
});
