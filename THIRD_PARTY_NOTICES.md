# Third-party notices

FrameCook's original code is available under the [MIT license](LICENSE).
The web build ships the following upstream notices in `/licenses/`.

| Component | Source package | Notice |
| --- | --- | --- |
| Manrope | @fontsource-variable/manrope | [SIL OFL 1.1](public/licenses/manrope.txt) |
| IBM Plex Mono | @fontsource/ibm-plex-mono | [SIL OFL 1.1](public/licenses/ibm-plex-mono.txt) |
| Lucide icons | lucide-react | [ISC and MIT](public/licenses/lucide.txt) |
| React | react | [MIT](public/licenses/react.txt) |
| React DOM | react-dom | [MIT](public/licenses/react-dom.txt) |
| Scheduler | scheduler | [MIT](public/licenses/scheduler.txt) |

The dependency graph, resolved versions and integrity hashes are in
[package-lock.json](package-lock.json). Server and development tools are
installed separately through npm. FFmpeg, FFprobe, system fonts for ASS
rendering and optional hardware drivers come from the host system.

No third-party clipping project, transcription service, model weights or
sample footage are bundled. The project license covers original contributions.
Check permissions for your source material and any external services you use.

## Optional local vision tools

[OpenCV](https://github.com/opencv/opencv-python) and NumPy are installed
in an isolated environment by `vision/install.sh`. The script verifies the
SHA-256 of [YuNet 2023mar](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet)
before use. See the [model license](https://github.com/opencv/opencv_zoo/blob/main/models/face_detection_yunet/LICENSE)
for Shiqi Yu's MIT notice. The model and Python environment stay on the host.

## Optional Spanish speech alignment

The local speech helper uses [Vosk](https://github.com/alphacep/vosk-api)
and [vosk-model-small-es-0.42](https://alphacephei.com/vosk/models).
The installer checks the model archive digest and keeps its contents in
the private tools directory. Neither the model nor any recording ships
in this repository.

## Private archive generation

ZIP downloads use [yazl](https://github.com/thejoshwolfe/yazl) by Josh Wolfe (MIT) and TypeScript declarations from [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/yazl) (MIT). The dependency lockfile records the installed versions.

## Optional motion package

The [motion package](motion/README.md) has its own [manifest](motion/package.json) and [lockfile](motion/package-lock.json). Its Remotion dependencies use the Remotion License. Review their terms for the intended use before enabling or distributing this optional component. The main installation can render basic titles without it.

## Optional subtitle retrieval

FrameCook can call an independently installed [yt-dlp](https://github.com/yt-dlp/yt-dlp) executable. Its upstream Python package uses [the Unlicense](https://github.com/yt-dlp/yt-dlp/blob/master/LICENSE). Binary distributions and optional dependencies may carry additional terms. FrameCook does not bundle it.
