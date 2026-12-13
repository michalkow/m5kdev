---
sidebar_label: API reference
---

# Video API reference

The `video` service accepts local input paths and returns a
`ServerResultAsync<string>` containing a new local path for each conversion.
[Trim a clip and export its audio](./index.md#trim-a-clip)

| Method | Output |
| --- | --- |
| `cut(file, start, end)` | MP4 between the two times in seconds. A negative start or an end at or before the start returns `BAD_REQUEST`. |
| `webmToWav(input, hz?)` | Stereo PCM WAV. The default sample rate is 48,000 Hz. |
| `extractAudioMp3(input, kbps?, streamIndex?)` | MP3. Defaults to 192 kbps and audio stream 0. |

If conversion cannot start, check the ffmpeg executable. The module checks
`FFMPEG_PATH`, then its bundled binary, then `ffmpeg` on PATH.

`end` is the stop time in the original file. For a ten-second clip starting
at five seconds, pass `5, 15`. The MP3 stream index is zero-based among audio
tracks. Check that the selected stream exists if ffmpeg rejects the export.
