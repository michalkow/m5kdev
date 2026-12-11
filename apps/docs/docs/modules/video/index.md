---
sidebar_label: Video
---

# Trim video and extract audio

Use the optional Video module when a service needs a local media file in another format.

## Trim a clip

Pin `@m5kdev/module-video` to the framework release, import `VideoModule` from
that package and register `new VideoModule()` in the backend module array.
With its `video` service injected, extract seconds 5 through 15:

```ts
const clip = await this.service.video.cut(inputPath, 5, 15);
if (clip.isErr()) return clip;
const outputPath = clip.value;
```

Each operation returns the local output path as a Result. Keep the working
directory writable. Save the bytes to [File](../file/index.md) for a durable download.

## Service reference

| Method | Output |
| --- | --- |
| `cut(file, start, end)` | MP4 between the two times in seconds. A negative start or an end at or before the start returns `BAD_REQUEST`. |
| `webmToWav(input, hz?)` | Stereo PCM WAV. The default sample rate is 48,000 Hz. |
| `extractAudioMp3(input, kbps?, streamIndex?)` | MP3. Defaults to 192 kbps and audio stream 0. |

If conversion cannot start, check the ffmpeg executable. The module checks
`FFMPEG_PATH`, then its bundled binary, then `ffmpeg` on PATH.
