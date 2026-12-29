import json
import os
import sys
import time

import models
import rules

USAGE = 'usage: main.py track <pieces.json> <out.json> --one-speaker|--speakers | main.py clips <wavs.json> <out.json>'
PHRASES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'phrases.json')


def read_json(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def write_json(path, value):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(value, f, ensure_ascii=False)


def need(*parts):
    gone = models.missing(*parts)
    if gone:
        raise SystemExit(f'missing: the {", the ".join(gone)}; run "up"')


def numbers(vector, places):
    return [round(float(x), places) for x in vector]


def given(name):
    return [x.strip() for x in os.environ.get(name, '').split(',') if x.strip()]


def transcribe(samples, turns):
    allowed, names = given('STENOGRAPHER_LANGS'), given('STENOGRAPHER_PROMPT')
    piece = lambda c: models.cut(samples, c['start'], c['end'])
    known, short, compared = {}, {}, {}

    def heard(c):
        span = c['start'], c['end']
        if span not in known:
            known[span] = models.probabilities(piece(c))
        return known[span]

    def hear(spans):
        new = [span for span in dict.fromkeys(spans) if span not in short]
        short.update(zip(new, models.short_probabilities([models.cut(samples, *span) for span in new])))
        return [short[span] for span in spans]

    def reading(c, language, once=False):
        return rules.what_was_said(lambda names: models.read(piece(c), language, names, once=once), names)

    def sure(c, language):
        asked = c['start'], c['end'], language
        if asked not in compared:
            compared[asked] = reading(c, language, once=True)
        said = compared[asked]['sure']
        return float('-inf') if said is None else said

    def read(c, language):
        # A sure first reading is the one Whisper would give again.
        first = compared.get((c['start'], c['end'], language))
        return first if first and first['text'] and not rules.unclear(first) else reading(c, language)

    turns = rules.one_language_each(turns, hear, lambda start, end: models.quiet(samples, start, end), sure, allowed)
    parts = [c for c in rules.chunks(turns, lambda t: t.get('lang') or rules.best(heard(t), allowed)) if len(piece(c)) >= models.RATE * 0.3]
    # What is from afar is not read at all, so that Whisper does not make words out of it.
    parts = [parts[i] for i in rules.near(parts, [models.level(piece(c)) for c in parts])]
    return rules.utterances(parts, heard, read, allowed, read_json(PHRASES))


def track(pieces, one_speaker):
    samples = models.load_track(pieces)
    need('vad' if one_speaker else 'split', 'whisper', 'prints')
    segments = models.speech_one(samples) if one_speaker else models.speech_many(samples)
    # Read from the segments, so that a change of language after a short pause is not read as one.
    utterances = transcribe(samples, segments)
    models.leave_whisper()
    turns = segments if one_speaker else rules.one_turns(segments)
    voices = {str(speaker): {'model': models.VOICE_MODEL, 'seconds': round(seconds, 1), 'embedding': numbers(models.voice(samples, spans), 5)}
              for speaker, (seconds, spans) in rules.printed(turns).items()}
    result = {'seconds': round(len(samples) / models.RATE, 1), 'utterances': utterances, 'voices': voices}
    if not one_speaker:
        # A turn the speaker split gave to the wrong voice is named by its own print.
        prints = {key: numbers(models.embed(models.cut(samples, start, end)), 4) for key, start, end in rules.printed_utterances(utterances)}
        result['turns'] = {'model': models.VOICE_MODEL, 'prints': prints}
    return result


def clips(wavs):
    need('prints')
    embed = lambda sound: numbers(models.embed(sound), 5)
    return {'model': models.VOICE_MODEL, 'embeddings': rules.prints(wavs, models.load, embed, int(models.RATE * 0.3))}


def main(words):
    if len(words) == 3 and words[0] == 'clips':
        write_json(words[2], clips(read_json(words[1])))
        return
    if len(words) != 4 or words[0] != 'track' or words[3] not in ('--one-speaker', '--speakers'):
        raise SystemExit(USAGE)
    began = time.time()
    result = track(read_json(words[1]), words[3] == '--one-speaker')
    write_json(words[2], result)
    print(f'{len(result["utterances"])} utterances, {len({u["speaker"] for u in result["utterances"]})} speakers, {time.time() - began:.0f} s')


if __name__ == '__main__':
    main(sys.argv[1:])
