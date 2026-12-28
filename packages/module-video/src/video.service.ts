import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import type { ServerResultAsync } from "@m5kdev/backend/base/base.dto";
import { BaseService } from "@m5kdev/backend/base/base.service";
import ffbin from "ffmpeg-ffprobe-static";
import { v4 as uuidv4 } from "uuid";

const uploadsDir = path.join(__dirname, "..", "uploads");

const ensureUploadsDir = (): void => {
  if (!existsSync(uploadsDir)) {
    mkdirSync(uploadsDir, { recursive: true });
  }
};

const resolveFfmpegPath = (): string => {
  const envPath = process.env.FFMPEG_PATH;
  if (envPath && existsSync(envPath)) return envPath;

  const staticPath = ffbin.ffmpegPath;
  if (typeof staticPath === "string" && existsSync(staticPath)) return staticPath;

  return "ffmpeg";
};

const runFfmpeg = async (args: readonly string[]): Promise<void> => {
  await new Promise<void>((resolve, reject) => {
    const ffmpegPath = resolveFfmpegPath();
    const child = spawn(ffmpegPath, [...args], {
      stdio: ["ignore", "ignore", "pipe"],
    });

    let stderr = "";
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string) => {
      stderr += chunk;
    });

    child.on("error", (error) => {
      const details = [
        "Failed to spawn ffmpeg.",
        `Resolved ffmpeg path: ${ffmpegPath}`,
        `FFMPEG_PATH: ${process.env.FFMPEG_PATH ?? "(unset)"}`,
        `ffmpeg-ffprobe-static ffmpegPath: ${ffbin.ffmpegPath ?? "(missing)"}`,
      ].join("\n");
      reject(new Error(`${details}\n\n${String(error)}`));
    });
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(stderr || `ffmpeg exited with code ${code ?? "unknown"}`));
    });
  });
};

export class VideoService extends BaseService<never, never> {
  async cut(file: string, start: number, end: number): ServerResultAsync<string> {
    if (start < 0 || end <= start) {
      return this.error("BAD_REQUEST", "Invalid start/end times");
    }
    return this.convert(file, "mp4", [
      "-ss",
      String(start),
      "-t",
      String(end - start),
      "-c:v",
      "libx264",
      "-c:a",
      "copy",
      "-movflags",
      "+faststart",
    ]);
  }

  async webmToWav(input: string, hz = 48000): ServerResultAsync<string> {
    return this.convert(input, "wav", [
      "-vn",
      "-c:a",
      "pcm_s16le",
      "-ar",
      String(hz),
      "-ac",
      "2",
      "-f",
      "wav",
    ]);
  }

  async extractAudioMp3(input: string, kbps = 192, streamIndex = 0): ServerResultAsync<string> {
    return this.convert(input, "mp3", [
      "-map",
      `0:a:${streamIndex}`,
      "-c:a",
      "libmp3lame",
      "-b:a",
      `${kbps}k`,
    ]);
  }

  private async convert(
    input: string,
    extension: "mp4" | "wav" | "mp3",
    args: readonly string[]
  ): ServerResultAsync<string> {
    ensureUploadsDir();
    const output = path.join(uploadsDir, `${uuidv4()}.${extension}`);
    const result = await this.throwablePromise(() =>
      runFfmpeg(["-i", input, ...args, "-y", output])
    );
    return result.map(() => output);
  }
}
