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

## Export the audio track

Use the output path from the previous step when you need audio only from the
trimmed clip. This example requests the first audio stream at 128 kbps.

```ts
const audio = await this.service.video.extractAudioMp3(outputPath, 128, 0);
if (audio.isErr()) return audio;
const mp3Path = audio.value;
```

The clip and MP3 are separate local files. When the user needs a download,
[save the output with File](../uploads/index.md) before cleaning up the
working files. For a silent clip, omit the audio export.

<span id="service-reference" />

[Video API reference](./api.md)
