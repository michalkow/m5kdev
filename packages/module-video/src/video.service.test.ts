import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import ffbin from "ffmpeg-ffprobe-static";
import { VideoService } from "./video.service";

test("cut returns a one-second MP4 from the middle of a three-second video", {
  timeout: 60_000,
}, async () => {
  const ffmpeg =
    [process.env.FFMPEG_PATH, ffbin.ffmpegPath].find((file) => file && existsSync(file)) ??
    "ffmpeg";
  const ffprobe =
    ffbin.ffprobePath && existsSync(ffbin.ffprobePath) ? ffbin.ffprobePath : "ffprobe";
  const framesPerSecond = 25;
  const dir = mkdtempSync(path.join(tmpdir(), "video-cut-"));
  const input = path.join(dir, "input.mp4");
  let output: string | undefined;
  try {
    execFileSync(ffmpeg, [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      `color=s=64x64:r=${framesPerSecond}:d=3`,
      "-c:v",
      "libx264",
      input,
    ]);

    const result = await new VideoService().cut(input, 1, 2);
    if (result.isErr()) throw result.error;
    output = result.value;
    assert.ok(path.isAbsolute(output));
    assert.equal(path.extname(output), ".mp4");
    assert.ok(statSync(output).size > 0);
    const duration = execFileSync(
      ffprobe,
      ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", output],
      { encoding: "utf8" }
    );
    assert.ok(
      Math.abs(Number(duration) - 1) <= 1 / framesPerSecond,
      `Expected a one-second clip, got ${duration.trim()}s`
    );
  } finally {
    if (output) rmSync(output, { force: true });
    rmSync(dir, { recursive: true, force: true });
  }
});
