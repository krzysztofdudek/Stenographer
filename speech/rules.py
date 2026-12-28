import re

# Whisper reads 30 s windows: one utterance stays inside one.
MAX_CHUNK = 28.0
JOIN_GAP = 1.0
TURN_GAP = 0.5
# Shorter speech gives no print worth comparing.
TURN_MIN = 1.0
TURN_MAX = 15.0
PRINTED_MAX = 90
PRINTED_MIN = 3
WEIGHS_FROM = 5
NO_SPEECH = 0.8

# Whisper's mean log-probability. Measured on utterances judged by ear: it marks 4 % of clear speech and 25 % of noise or
# made-up words.
UNSURE = -0.7
# Whisper's own compression_ratio_threshold, above which a reading loops.
LOOP_RATIO = 2.4
MIXED_SCRIPT = re.compile(r'\w*(?:[A-Za-zÀ-ž][\u0400-\u04FF]|[\u0400-\u04FF][A-Za-zÀ-ž])\w*')

# Measured by ear: an utterance this many dB under the track's typical speech takes no clear speech and 64 % of what was
# judged noise or a distant voice.
AFAR_DB = 15.0

# A language is clear at this probability, and clearly more probable than another when it holds this share of the two. Measured on 90 sentences of 0.6
# to 2.8 s made with `say`: Polish, English (also by the Polish voice), Russian, Spanish, German, French and Italian; no
# real voice was among them. With Polish or English as the main language, a share of 0.98 to 0.995 put the fewest in a wrong language, and at 0.99
# none of those stood unmarked.
CLEAR = 0.99


def one_turns(segments):
    """Segments of the speaker split, in order of time, to turns."""
    turns = []
    for s in segments:
        if turns and turns[-1]['speaker'] == s['speaker'] and s['start'] - turns[-1]['end'] < TURN_GAP:
            turns[-1]['end'] = s['end']
        else:
            turns.append(dict(s))
    return turns


def chunks(turns, language_of):
    """What is read in one go: close turns of one speaker in one language. `language_of` is asked only where two turns
    are close enough to be joined."""
    out = []
    heard = None
    for t in sorted(turns, key=lambda x: x['start']):
        last = out[-1] if out else None
        if t['end'] - t['start'] < 0.25:
            if last and last['speaker'] == t['speaker'] and t['start'] - last['end'] < TURN_GAP:
                last['end'] = max(last['end'], t['end'])
            continue
        language = None
        if last and last['speaker'] == t['speaker'] and t['start'] - last['end'] < JOIN_GAP and t['end'] - last['start'] <= MAX_CHUNK:
            heard = heard or language_of(last)
            language = language_of(t)
            if language == heard:
                last['end'] = max(last['end'], t['end'])
                continue
        out.append(dict(t))
        heard = language
    split = []
    for c in out:
        s = c['start']
        while c['end'] - s > MAX_CHUNK:
            split.append({**c, 'start': s, 'end': s + MAX_CHUNK})
            s += MAX_CHUNK
        split.append({**c, 'start': s})
    return split


def reading(segments, lang):
    """One reading of Whisper from its segments. `sure` is None when it wrote nothing."""
    segments = [s for s in segments if s.get('no_speech_prob', 0) < NO_SPEECH]
    text = ' '.join(s['text'].strip() for s in segments).strip()
    if not text:
        return {'text': '', 'lang': lang, 'sure': None}
    sure = min(s.get('avg_logprob', 0) for s in segments)
    if max(s.get('compression_ratio', 0) for s in segments) > LOOP_RATIO:
        sure = min(sure, UNSURE - 1)
    return {'text': text, 'lang': lang, 'sure': sure}


def main_language(first, allowed):
    """`first`: (seconds, language) of every utterance of a track."""
    weight = {}
    for seconds, lang in first:
        if lang in allowed and seconds >= WEIGHS_FROM:
            weight[lang] = weight.get(lang, 0) + seconds
    return max(weight, key=weight.get) if weight else (allowed[0] if allowed else None)


def best(probabilities, allowed):
    return max(allowed or probabilities, key=lambda lang: probabilities.get(lang, 0))


def clearly_more(probabilities, one, other):
    a, b = probabilities.get(one, 0), probabilities.get(other, 0)
    return a > 0 and a / (a + b) >= CLEAR


def choose(probabilities, main, allowed):
    """The language an utterance is read in, and whether that alone makes it unclear. It is how sure Whisper is of the
    language that decides: how sure it is of the words says nothing of a translation."""
    heard = best(probabilities, allowed)
    if heard != main and not clearly_more(probabilities, heard, main):
        return main, True
    # Also the main language: a strong accent is heard as it with some doubt, and the reading is then a translation. This
    # takes speech in no language of the settings too.
    return heard, probabilities.get(heard, 0) < CLEAR


def unclear(reading):
    return reading['sure'] < UNSURE or bool(MIXED_SCRIPT.search(reading['text']))


def clean(text, phrases):
    """Without the sentences Whisper makes up over silence; `phrases` is phrases.json."""
    def made_up(text):
        return any(text.lower() in p['alone'] for p in phrases.values())

    # Asked first: an ending would take a part of such a sentence and leave the rest.
    if made_up(text.strip()):
        return ''
    endings = '|'.join(e['pattern'] for p in phrases.values() for e in p['within'])
    text = re.sub(r'\s{2,}', ' ', re.sub(endings, '', text, flags=re.IGNORECASE) if endings else text).strip()
    return '' if made_up(text) else text


def middle(values):
    ordered = sorted(values)
    half = len(ordered) // 2
    return ordered[half] if len(ordered) % 2 else (ordered[half - 1] + ordered[half]) / 2


def near(parts, levels):
    """The places of the parts that are not from afar; `levels` is the loudness of each in dB."""
    long = [v for c, v in zip(parts, levels) if c['end'] - c['start'] >= 2]
    typical = middle(long or levels or [0])
    return [i for i, v in enumerate(levels) if v >= typical - AFAR_DB]


def utterances(parts, heard, read, allowed, phrases):
    """`heard(part)` gives the probability of every language, `read(part, language)` a reading in one."""
    probabilities = [heard(c) for c in parts]
    main = main_language([(c['end'] - c['start'], best(p, allowed)) for c, p in zip(parts, probabilities)], allowed)
    out = []
    for c, p in zip(parts, probabilities):
        language, doubt = choose(p, main, allowed)
        r = read(c, language)
        text = clean(r['text'], phrases)
        if not text:
            continue
        u = {'start': round(c['start'], 2), 'end': round(c['end'], 2), 'speaker': c['speaker'], 'lang': language, 'text': text}
        if doubt or unclear({**r, 'text': text}):
            u['unclear'] = True
        out.append(u)
    return out


def printed(turns):
    """For every speaker the turns a voice print is made of: {speaker: (seconds, [(start, end, weight)])}."""
    out = {}
    for speaker in sorted({t['speaker'] for t in turns}):
        spans, total = [], 0.0
        for t in sorted((t for t in turns if t['speaker'] == speaker), key=lambda t: t['start'] - t['end']):
            if total >= PRINTED_MAX:
                break
            length = t['end'] - t['start']
            if length < TURN_MIN:
                continue
            spans.append((t['start'], min(t['end'], t['start'] + TURN_MAX), min(length, TURN_MAX)))
            total += length
        if total >= PRINTED_MIN:
            out[speaker] = (total, spans)
    return out


def printed_utterances(utterances):
    """(key, start, end) of every utterance long enough for a print of its own."""
    return [(f"{u['start']:.2f}", u['start'], min(u['end'], u['start'] + TURN_MAX))
            for u in utterances if u['end'] - u['start'] >= TURN_MIN]
