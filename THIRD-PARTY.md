# Third-party parts

Stenographer's own code is under the [MIT licence](LICENSE). This file lists what comes from others.

## Shipped in this repository

| Part | Source | Version | Licence |
|---|---|---|---|
| Inter, the window's font | [rsms/inter](https://github.com/rsms/inter) | the file in `src/page` | [SIL Open Font License 1.1](src/page/LICENSE-inter.txt) |
| JetBrains Mono, the window's font | [JetBrains/JetBrainsMono](https://github.com/JetBrains/JetBrainsMono) | the file in `src/page` | [SIL Open Font License 1.1](src/page/LICENSE-jetbrains-mono.txt) |

## Models that `./up` downloads

| Model | Source | Revision | Licence |
|---|---|---|---|
| Whisper large-v3, converted for MLX | [mlx-community/whisper-large-v3-mlx](https://huggingface.co/mlx-community/whisper-large-v3-mlx) | `49e6aa286ad60c14352c404340ded53710378a11` | MIT, as the converted copy says. The [original](https://huggingface.co/openai/whisper-large-v3) says Apache 2.0 |
| Silero VAD | [snakers4/silero-vad](https://github.com/snakers4/silero-vad), the file from [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models) | SHA-256 in `up` | MIT |
| speaker-diarization-community-1 | [pyannote/speaker-diarization-community-1](https://huggingface.co/pyannote/speaker-diarization-community-1) | `3533c8cf8e369892e6b79ff1bf80f7b0286a54ee` | CC BY 4.0 |
| ReDimNet2, code | [PalabraAI/redimnet2](https://github.com/PalabraAI/redimnet2) | `c5bbe0b76e37df698c403f8844e41304ceab6307` | MIT, © 2026 Palabra.ai |
| ReDimNet2, weights `b6-vox2-lm` | [release v1.0.0](https://github.com/PalabraAI/redimnet2/releases/tag/v1.0.0) | SHA-256 in `up` | MIT |

### Attribution

**speaker-diarization-community-1** is by [pyannoteAI](https://www.pyannote.ai/) and is licensed under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). Stenographer uses it unchanged. Its parts:

- the speaker embedding model comes from [WeSpeaker](https://github.com/wenet-e2e/wespeaker), trained on VoxCeleb, under CC BY 4.0;
- the PLDA model was trained by [BUT Speech@FIT](https://speech.fit.vut.cz/).

## What `./up` installs to run the models

`uv` installs CPython 3.12 (PSF-2.0) when the Mac has none, and these packages. Each is pinned with its hashes in [speech/requirements.txt](speech/requirements.txt). The licence is the one the package itself states or carries. Some packages hold further parts under their own licences; they are in each package's files.

| Package | Version | Licence |
|---|---|---|
| [aiohappyeyeballs](https://pypi.org/project/aiohappyeyeballs/2.7.1/) | 2.7.1 | PSF-2.0 |
| [aiohttp](https://pypi.org/project/aiohttp/3.14.5/) | 3.14.5 | Apache-2.0 AND MIT |
| [aiosignal](https://pypi.org/project/aiosignal/1.4.0/) | 1.4.0 | Apache-2.0 |
| [alembic](https://pypi.org/project/alembic/1.20.1/) | 1.20.1 | MIT |
| [anyio](https://pypi.org/project/anyio/4.16.0/) | 4.16.0 | MIT |
| [asteroid-filterbanks](https://pypi.org/project/asteroid-filterbanks/0.4.0/) | 0.4.0 | MIT |
| [attrs](https://pypi.org/project/attrs/26.1.0/) | 26.1.0 | MIT |
| [certifi](https://pypi.org/project/certifi/2026.11.20/) | 2026.11.20 | MPL-2.0 |
| [charset-normalizer](https://pypi.org/project/charset-normalizer/3.5.3/) | 3.5.3 | MIT |
| [click](https://pypi.org/project/click/8.5.1/) | 8.5.1 | BSD-3-Clause |
| [cloudpickle](https://pypi.org/project/cloudpickle/3.1.3/) | 3.1.3 | BSD-3-Clause |
| [colorlog](https://pypi.org/project/colorlog/6.12.0/) | 6.12.0 | MIT |
| [contourpy](https://pypi.org/project/contourpy/1.4.0/) | 1.4.0 | BSD-3-Clause |
| [cycler](https://pypi.org/project/cycler/0.12.1/) | 0.12.1 | BSD |
| [einops](https://pypi.org/project/einops/0.8.2/) | 0.8.2 | MIT |
| [filelock](https://pypi.org/project/filelock/4.7.0/) | 4.7.0 | MIT |
| [fonttools](https://pypi.org/project/fonttools/4.69.1/) | 4.69.1 | MIT |
| [frozenlist](https://pypi.org/project/frozenlist/1.8.0/) | 1.8.0 | Apache-2.0 |
| [fsspec](https://pypi.org/project/fsspec/2026.9.0/) | 2026.9.0 | BSD-3-Clause |
| [googleapis-common-protos](https://pypi.org/project/googleapis-common-protos/1.76.0/) | 1.76.0 | Apache-2.0 |
| [grpcio](https://pypi.org/project/grpcio/1.86.1/) | 1.86.1 | Apache-2.0 |
| [h11](https://pypi.org/project/h11/0.16.0/) | 0.16.0 | MIT |
| [hf-xet](https://pypi.org/project/hf-xet/1.8.2/) | 1.8.2 | Apache-2.0 |
| [httpcore2](https://pypi.org/project/httpcore2/2.18.3/) | 2.18.3 | BSD-3-Clause |
| [httpx2](https://pypi.org/project/httpx2/2.18.3/) | 2.18.3 | BSD-3-Clause |
| [huggingface_hub](https://pypi.org/project/huggingface_hub/2.8.0/) | 2.8.0 | Apache-2.0 |
| [idna](https://pypi.org/project/idna/3.22/) | 3.22 | BSD-3-Clause |
| [Jinja2](https://pypi.org/project/Jinja2/3.1.6/) | 3.1.6 | BSD-3-Clause |
| [joblib](https://pypi.org/project/joblib/1.6.0/) | 1.6.0 | BSD-3-Clause |
| [julius](https://pypi.org/project/julius/0.2.8/) | 0.2.8 | MIT |
| [kiwisolver](https://pypi.org/project/kiwisolver/1.5.1/) | 1.5.1 | BSD |
| [lightning](https://pypi.org/project/lightning/2.6.6/) | 2.6.6 | Apache-2.0 |
| [lightning-utilities](https://pypi.org/project/lightning-utilities/0.15.3/) | 0.15.3 | Apache-2.0 |
| [llvmlite](https://pypi.org/project/llvmlite/0.50.0/) | 0.50.0 | BSD-2-Clause AND Apache-2.0 WITH LLVM-exception |
| [Mako](https://pypi.org/project/Mako/1.4.3/) | 1.4.3 | MIT |
| [markdown-it-py](https://pypi.org/project/markdown-it-py/4.4.0/) | 4.4.0 | MIT |
| [MarkupSafe](https://pypi.org/project/MarkupSafe/3.0.4/) | 3.0.4 | BSD-3-Clause |
| [matplotlib](https://pypi.org/project/matplotlib/3.11.2/) | 3.11.2 | matplotlib licence (PSF-based) |
| [mdurl](https://pypi.org/project/mdurl/0.1.2/) | 0.1.2 | MIT |
| [mlx](https://pypi.org/project/mlx/0.32.5/) | 0.32.5 | MIT |
| [mlx-metal](https://pypi.org/project/mlx-metal/0.32.5/) | 0.32.5 | MIT |
| [mlx-whisper](https://pypi.org/project/mlx-whisper/0.4.3/) | 0.4.3 | MIT |
| [more-itertools](https://pypi.org/project/more-itertools/11.2.1/) | 11.2.1 | MIT |
| [mpmath](https://pypi.org/project/mpmath/1.3.0/) | 1.3.0 | BSD |
| [multidict](https://pypi.org/project/multidict/7.3.0/) | 7.3.0 | Apache-2.0 |
| [narwhals](https://pypi.org/project/narwhals/2.31.0/) | 2.31.0 | MIT |
| [networkx](https://pypi.org/project/networkx/3.7/) | 3.7 | BSD-3-Clause |
| [numba](https://pypi.org/project/numba/0.68.1/) | 0.68.1 | BSD |
| [numpy](https://pypi.org/project/numpy/2.5.5/) | 2.5.5 | BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0 |
| [opentelemetry-api](https://pypi.org/project/opentelemetry-api/1.46.2/) | 1.46.2 | Apache-2.0 |
| [opentelemetry-exporter-http-transport](https://pypi.org/project/opentelemetry-exporter-http-transport/0.67b2/) | 0.67b2 | Apache-2.0 |
| [opentelemetry-exporter-otlp](https://pypi.org/project/opentelemetry-exporter-otlp/1.46.2/) | 1.46.2 | Apache-2.0 |
| [opentelemetry-exporter-otlp-common](https://pypi.org/project/opentelemetry-exporter-otlp-common/0.67b2/) | 0.67b2 | Apache-2.0 |
| [opentelemetry-exporter-otlp-proto-common](https://pypi.org/project/opentelemetry-exporter-otlp-proto-common/1.46.2/) | 1.46.2 | Apache-2.0 |
| [opentelemetry-exporter-otlp-proto-grpc](https://pypi.org/project/opentelemetry-exporter-otlp-proto-grpc/1.46.2/) | 1.46.2 | Apache-2.0 |
| [opentelemetry-exporter-otlp-proto-http](https://pypi.org/project/opentelemetry-exporter-otlp-proto-http/1.46.2/) | 1.46.2 | Apache-2.0 |
| [opentelemetry-proto](https://pypi.org/project/opentelemetry-proto/1.46.2/) | 1.46.2 | Apache-2.0 |
| [opentelemetry-sdk](https://pypi.org/project/opentelemetry-sdk/1.46.2/) | 1.46.2 | Apache-2.0 |
| [opentelemetry-semantic-conventions](https://pypi.org/project/opentelemetry-semantic-conventions/0.67b2/) | 0.67b2 | Apache-2.0 |
| [optuna](https://pypi.org/project/optuna/5.1.0/) | 5.1.0 | MIT |
| [packaging](https://pypi.org/project/packaging/26.4/) | 26.4 | Apache-2.0 OR BSD-2-Clause |
| [pandas](https://pypi.org/project/pandas/3.1.2/) | 3.1.2 | BSD-3-Clause |
| [pillow](https://pypi.org/project/pillow/13.0.0/) | 13.0.0 | MIT-CMU |
| [primePy](https://pypi.org/project/primePy/1.3/) | 1.3 | MIT |
| [propcache](https://pypi.org/project/propcache/0.5.4/) | 0.5.4 | Apache-2.0 |
| [protobuf](https://pypi.org/project/protobuf/7.37.1/) | 7.37.1 | BSD-3-Clause |
| [pyannote-audio](https://pypi.org/project/pyannote-audio/4.0.7/) | 4.0.7 | MIT |
| [pyannote-core](https://pypi.org/project/pyannote-core/6.1.0/) | 6.1.0 | MIT |
| [pyannote-database](https://pypi.org/project/pyannote-database/6.3.0/) | 6.3.0 | MIT |
| [pyannote-metrics](https://pypi.org/project/pyannote-metrics/4.3.0/) | 4.3.0 | MIT |
| [pyannote-pipeline](https://pypi.org/project/pyannote-pipeline/4.1.0/) | 4.1.0 | MIT |
| [pyannoteai-sdk](https://pypi.org/project/pyannoteai-sdk/0.4.0/) | 0.4.0 | MIT |
| [Pygments](https://pypi.org/project/Pygments/2.21.1/) | 2.21.1 | BSD-2-Clause |
| [pyparsing](https://pypi.org/project/pyparsing/3.3.4/) | 3.3.4 | MIT |
| [python-dateutil](https://pypi.org/project/python-dateutil/4.0.0/) | 4.0.0 | BSD-3-Clause |
| [pytorch-lightning](https://pypi.org/project/pytorch-lightning/2.6.6/) | 2.6.6 | Apache-2.0 |
| [pytorch-metric-learning](https://pypi.org/project/pytorch-metric-learning/3.0.7/) | 3.0.7 | MIT |
| [PyYAML](https://pypi.org/project/PyYAML/6.0.5/) | 6.0.5 | MIT |
| [regex](https://pypi.org/project/regex/2026.12.31/) | 2026.12.31 | Apache-2.0 AND CNRI-Python |
| [requests](https://pypi.org/project/requests/2.34.2/) | 2.34.2 | Apache-2.0 |
| [rich](https://pypi.org/project/rich/15.0.0/) | 15.0.0 | MIT |
| [safetensors](https://pypi.org/project/safetensors/0.8.0/) | 0.8.0 | Apache-2.0 |
| [scikit-learn](https://pypi.org/project/scikit-learn/1.10.0/) | 1.10.0 | BSD-3-Clause |
| [scipy](https://pypi.org/project/scipy/1.18.1/) | 1.18.1 | BSD |
| [setuptools](https://pypi.org/project/setuptools/84.2.1/) | 84.2.1 | MIT |
| [sherpa_onnx](https://pypi.org/project/sherpa_onnx/2.0.1/) | 2.0.1 | Apache-2.0 |
| [sherpa-onnx-core](https://pypi.org/project/sherpa-onnx-core/2.0.1/) | 2.0.1 | Apache-2.0 |
| [sortedcontainers](https://pypi.org/project/sortedcontainers/2.4.0/) | 2.4.0 | Apache-2.0 |
| [SQLAlchemy](https://pypi.org/project/SQLAlchemy/2.1.10/) | 2.1.10 | MIT |
| [sympy](https://pypi.org/project/sympy/1.14.0/) | 1.14.0 | BSD |
| [threadpoolctl](https://pypi.org/project/threadpoolctl/3.8.0/) | 3.8.0 | BSD-3-Clause |
| [tiktoken](https://pypi.org/project/tiktoken/0.14.0/) | 0.14.0 | MIT |
| [torch](https://pypi.org/project/torch/2.15.0/) | 2.15.0 | Apache-2.0 AND Apache-2.0 WITH LLVM-exception AND BSD-2-Clause AND BSD-3-Clause AND BSL-1.0 AND ISC AND MIT AND Zlib |
| [torch-audiomentations](https://pypi.org/project/torch-audiomentations/0.12.0/) | 0.12.0 | MIT |
| [torch_pitch_shift](https://pypi.org/project/torch_pitch_shift/1.2.5/) | 1.2.5 | MIT |
| [torchaudio](https://pypi.org/project/torchaudio/2.11.1/) | 2.11.1 | BSD-2-Clause |
| [torchcodec](https://pypi.org/project/torchcodec/1.0.0/) | 1.0.0 | BSD-3-Clause |
| [torchmetrics](https://pypi.org/project/torchmetrics/1.9.0/) | 1.9.0 | Apache-2.0 |
| [tqdm](https://pypi.org/project/tqdm/4.70.2/) | 4.70.2 | MPL-2.0 AND MIT |
| [truststore](https://pypi.org/project/truststore/0.10.5/) | 0.10.5 | MIT |
| [typing_extensions](https://pypi.org/project/typing_extensions/4.16.0/) | 4.16.0 | PSF-2.0 |
| [tzdata](https://pypi.org/project/tzdata/2026.6/) | 2026.6 | Apache-2.0 |
| [urllib3](https://pypi.org/project/urllib3/2.8.1/) | 2.8.1 | MIT |
| [yarl](https://pypi.org/project/yarl/1.25.1/) | 1.25.1 | Apache-2.0 |

## What you install yourself

Node, `uv`, `ffmpeg`, `git` and Apple's command line tools are not shipped or downloaded by Stenographer.
