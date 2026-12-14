# 0001 · Share one local editing service

> Historical decision. The [current architecture](../architecture.md) covers segment-aware clocks, automatic framing suggestions and cached render fragments. The CLI also performs some local file operations directly.

Accepted for the first working version.

## Context

An editor needs to review a crop visually while an agent selects excerpts from a transcript. The recording can be long and the computer may have limited memory. Closing a browser tab should leave a render running.

## Decision

- A loopback Express service owns SQLite and source files. A React client and a JSON CLI use the same HTTP API. Server-sent events notify connected clients of changes.
- A project revision stores the full cue list and clip definitions. A patch carries the version it read. A stale patch fails with HTTP 409. Render jobs refer to a specific revision and clip index.
- Timings use integer microseconds on the source clock. The renderer intersects cues with the cut, shifts them to clip time and generates ASS and SRT. Shot changes use absolute source times.
- One FFmpeg process renders at a time. It tries VA-API when available, falls back to libx264 and probes the output before promoting a temporary file. An interrupted job restarts from the beginning when the service returns.
- Transcription is optional and external. Audio blocks carry offsets derived from source time. Agent selection uses the CLI and an editorial skill. The user reviews the output.

## Trade-offs

Full snapshots simplify recovery and concurrent editing but duplicate transcript text. Imports duplicate video data on disk. Exports and revisions remain until the user manages local storage. The preview approximates libass output. Horizontal framing requires manual or agent-supplied positions. Automatic subject tracking, unattended model execution and campaign-specific approval are outside this version.
