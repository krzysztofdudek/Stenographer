import gc
import os
import wave

# Set before the libraries read them: nothing is asked of the network and nothing is sent.
os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['PYANNOTE_METRICS_ENABLED'] = '0'
# Some operations of the speaker split do not exist on the Mac's GPU.
os.environ.setdefault('PYTORCH_ENABLE_MPS_FALLBACK', '1')

import numpy as np

import rules

RATE = 16000
HEARD_AFTER = 2
VOICE_MODEL = 'redimnet2-b6-vox2-lm'
WHISPER = 'mlx-community/whisper-large-v3-mlx'
WHISPER_REVISION = '49e6aa286ad60c14352c404340ded53710378a11'

# MLX keeps every buffer it has freed, up to half as much again as the Mac's graphics card may use, and each length of sound
# and of text needs others: without a limit a transcription grows as long as it runs. The model itself is not in this.
# Measured on a conversation of 5 minutes: 0.25, 0.5 and 1 GB gave the same text in the same time.
KEPT_BUFFERS = 512 * 1024 ** 2
# How many pieces the speaker split takes at once. The model's own 32 took 5.8 GB for 5 minutes and more for 30, 8 took
# 2.4 GB for 5 minutes, two seconds longer, and gave the same split.
SPLIT_AT_ONCE = 8

_redimnet = None


def whisper_name():
    """The folder of the model at its fixed revision, or what STENOGRAPHER_WHISPER names; None when it is not all there."""
    name = os.environ.get('STENOGRAPHER_WHISPER')
    if name:
        return name
    from huggingface_hub import snapshot_download
    try:
        snapshot = snapshot_download(WHISPER, revision=WHISPER_REVISION, local_files_only=True)
    except Exception:  # every failure here means the same to the person: the model is not there
        return None
    return snapshot if os.path.isfile(os.path.join(snapshot, 'weights.npz')) else None


def folder():
    return os.environ.get('STENOGRAPHER_MODELS', '')


def missing(*needed):
    """The names of the needed models that are not there; `needed` holds 'whisper', 'vad', 'split', 'prints'."""
    files = {
        'vad': [('voice detector', 'silero_vad.onnx')],
        'split': [('speaker model', 'community-1/config.yaml'), ('speaker model', 'community-1/embedding/pytorch_model.bin')],
        'prints': [('voice print model', 'redimnet2/hubconf.py'), ('voice print weights', 'torch/hub/checkpoints/b6-vox2-lm.pt')],
    }
    out = [name for part in needed for name, file in files.get(part, []) if not os.path.isfile(os.path.join(folder(), file))]
    if 'whisper' in needed and not whisper_name():
        out.append('Whisper model')
    return list(dict.fromkeys(out))


def load(path):
    try:
        with wave.open(path) as w:
            if w.getframerate() != RATE or w.getnchannels() != 1 or w.getsampwidth() != 2:
                raise SystemExit(f'{path}: expected 16 kHz mono')
            return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    except (OSError, EOFError, wave.Error) as error:
        raise SystemExit(f'{path}: cannot be read: {error}')


def load_track(pieces):
    """One track from its pieces, each at its offset in the meeting; what lies between them is silence."""
    loaded = [(int(round(p['at'] * RATE)), load(p['wav'])) for p in pieces]
    out = np.zeros(max((at + len(a) for at, a in loaded), default=0), dtype=np.float32)
    for at, a in loaded:
        out[at:at + len(a)] = a
    return out


def cut(samples, start, end):
    return samples[int(start * RATE):int(end * RATE)]


def level(piece):
    """The loudness in dBFS of the loud part (the 90th percentile of 20 ms frames), not of the pauses."""
    f = piece[: len(piece) // 320 * 320].reshape(-1, 320)
    if not len(f):
        return -120.0
    return float(20 * np.log10(np.percentile(np.sqrt((f ** 2).mean(1) + 1e-12), 90)))


def speech_one(samples):
    """A track of one speaker, cut at silences."""
    import sherpa_onnx
    cfg = sherpa_onnx.VadModelConfig()
    cfg.silero_vad.model = os.path.join(folder(), 'silero_vad.onnx')
    cfg.silero_vad.min_silence_duration = 0.6
    cfg.silero_vad.min_speech_duration = 0.3
    cfg.silero_vad.max_speech_duration = rules.MAX_CHUNK
    cfg.sample_rate = RATE
    vad = sherpa_onnx.VoiceActivityDetector(cfg, buffer_size_in_seconds=int(len(samples) / RATE) + 60)
    turns = []

    def take():
        while not vad.empty():
            seg = vad.front
            turns.append({'start': seg.start / RATE, 'end': (seg.start + len(seg.samples)) / RATE, 'speaker': 0})
            vad.pop()

    win = cfg.silero_vad.window_size
    for i in range(0, len(samples), win):
        vad.accept_waveform(samples[i:i + win])
        take()
    vad.flush()
    take()
    return turns


def speech_many(samples):
    """Who speaks when, by pyannote's Community-1 (CC BY 4.0). On voices named by ear it named wrong people less often than
    ReDimNet2 prints joined by distance: 97.1 % named right against 96.2 %."""
    import torch
    from pyannote.audio import Pipeline
    pipeline = Pipeline.from_pretrained(os.path.join(folder(), 'community-1'))
    pipeline.segmentation_batch_size = pipeline.embedding_batch_size = SPLIT_AT_ONCE
    pipeline.to(torch.device('mps' if torch.backends.mps.is_available() else 'cpu'))
    result = pipeline({'waveform': torch.from_numpy(np.ascontiguousarray(samples, dtype=np.float32))[None], 'sample_rate': RATE})
    ids, segments = {}, []
    for turn, _, speaker in result.exclusive_speaker_diarization.itertracks(yield_label=True):
        segments.append({'start': turn.start, 'end': turn.end, 'speaker': ids.setdefault(speaker, len(ids))})
    # Whisper follows in this process, and the split is not needed again.
    del pipeline, result
    gc.collect()
    if torch.backends.mps.is_available():
        torch.mps.empty_cache()
    return segments


def quiet(samples, start, end, most=4):
    """The quietest places between two moments, 0.12 s apart: (moment, loudness in bels)."""
    first = int(start * 50)
    f = samples[first * 320:int(end * 50) * 320]
    f = f[: len(f) // 320 * 320].reshape(-1, 320)
    if len(f) < 3:
        return []
    loud = np.convolve(np.log10((f ** 2).mean(1) + 1e-7), np.ones(3) / 3, 'same')
    out = []
    for i in np.argsort(loud):
        at = (first + int(i) + 0.5) / 50
        if all(abs(at - other) >= 0.12 for other, _ in out):
            out.append((at, float(loud[i])))
        if len(out) == most:
            break
    return sorted(out)


def whisper():
    import mlx.core as mx
    from mlx_whisper.transcribe import ModelHolder
    mx.set_cache_limit(KEPT_BUFFERS)
    return ModelHolder.get_model(whisper_name(), mx.float16)


def leave_whisper():
    """The prints come after it and need the memory: together they were what a transcription took most at once."""
    import mlx.core as mx
    from mlx_whisper.transcribe import ModelHolder
    ModelHolder.model = None
    gc.collect()
    mx.clear_cache()


def probabilities(piece):
    """How probable every language is to Whisper, without reading the words."""
    import mlx.core as mx
    from mlx_whisper.audio import N_FRAMES, N_SAMPLES, log_mel_spectrogram, pad_or_trim
    model = whisper()
    mel = log_mel_spectrogram(piece, n_mels=model.dims.n_mels, padding=N_SAMPLES)
    _, probs = model.detect_language(pad_or_trim(mel, N_FRAMES, axis=-2).astype(mx.float16))
    return probs


def short_probabilities(pieces):
    """The same for many short pieces. The encoder gets each with HEARD_AFTER seconds of silence and not with 30 s in all:
    that takes an eighth of the time, and English with a strong Polish accent is heard as English more often. Polish with
    English terms is heard as Polish a little less surely, so the limits for a whole piece are not for these."""
    import mlx.core as mx
    import mlx.nn as nn
    from mlx_whisper.audio import N_SAMPLES, log_mel_spectrogram, pad_or_trim
    from mlx_whisper.tokenizer import get_tokenizer
    model = whisper()
    tokenizer = get_tokenizer(model.is_multilingual, num_languages=model.num_languages)
    codes, tokens = tokenizer.all_language_codes, mx.array(list(tokenizer.all_language_tokens))
    encoder = model.encoder
    out = []
    for i in range(0, len(pieces), 8):
        some = pieces[i:i + 8]
        frames = min(3000, 100 * (int(np.ceil(max(len(p) for p in some) / RATE)) + HEARD_AFTER))
        mel = mx.stack([pad_or_trim(log_mel_spectrogram(p, n_mels=model.dims.n_mels, padding=N_SAMPLES), frames, axis=-2) for p in some])
        # What the encoder does itself, which takes 30 s and nothing else.
        x = nn.gelu(encoder.conv2(nn.gelu(encoder.conv1(mel.astype(mx.float16)))))
        x = x + encoder._positional_embedding[:x.shape[1]]
        for block in encoder.blocks:
            x, _, _ = block(x)
        logits = model.logits(mx.array([[tokenizer.sot]] * len(some)), encoder.ln_post(x))[:, 0]
        for row in np.array(mx.softmax(logits[:, tokens].astype(mx.float32), axis=-1)):
            out.append({code: float(p) for code, p in zip(codes, row)})
    return out


def read(piece, language, names, once=False):
    """`names` are to be spelled right. `once`: without Whisper's further tries at a reading it is unsure of, to compare and not
    to write down."""
    import mlx_whisper
    whisper()
    tries = {'temperature': 0.0} if once else {}
    r = mlx_whisper.transcribe(piece, path_or_hf_repo=whisper_name(), language=language, condition_on_previous_text=False,
                               word_timestamps=False, verbose=None, initial_prompt=', '.join(names) or None, **tries)
    return rules.reading(r.get('segments', []), r.get('language') or language)


def embed(samples):
    """A voice print (unit length) from ReDimNet2 B6 (PalabraAI/redimnet2, MIT): on voices named by ear it was right in
    98.7 % of samples against 55 % for WeSpeaker ResNet34."""
    global _redimnet
    import torch
    if _redimnet is None:
        os.environ['TORCH_HOME'] = os.path.join(folder(), 'torch')
        _redimnet = torch.hub.load(os.path.join(folder(), 'redimnet2'), 'redimnet2', source='local', model_name='b6', train_type='lm', pretrained=True).eval()
    with torch.no_grad():
        e = _redimnet(torch.from_numpy(np.ascontiguousarray(samples, dtype=np.float32))[None]).numpy()[0]
    return e / (np.linalg.norm(e) or 1)


def voice(samples, spans):
    """One print of a speaker from (start, end, weight) spans."""
    acc = sum(embed(cut(samples, start, end)) * weight for start, end, weight in spans)
    return acc / (np.linalg.norm(acc) or 1)
