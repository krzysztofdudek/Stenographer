import math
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

# So many different names of the list that Whisper is given, one after another in a reading, are the list itself: people put an
# "and" before the third. And the same words three times or more in a row, so many in all, are a reading that loops.
LISTED = 3
LOOPED = 12

# Measured by ear: an utterance this many dB under the track's typical speech takes no clear speech and 64 % of what was
# judged noise or a distant voice.
AFAR_DB = 15.0

# A language is clearly more probable than another when it holds this share of the two; an utterance changes to it only then.
# A reading in it stands without a mark when it has this probability among all languages. Measured on short sentences made with
# `say`: Polish, English (also by the Polish voice), Russian, Spanish, German, French, Italian and Czech.
CLEAR = 0.99
# English needs far less on a track that is mainly in it. An accent takes from English and gives to the speaker's own language:
# on real voices with an accent nearly all right readings had 0.2 to 1, and made-up speech in a language outside the settings,
# heard as English, 0.03 at most. Polish keeps CLEAR: English by a Polish voice is heard as Polish at up to 0.97, and real Polish
# has 0.99 and more.
CLEAR_ENGLISH = 0.1
# On a track mainly in another language: there, real pieces that had been read in Polish were heard as English at 0.35 to 0.5.
CLEAR_ENGLISH_BESIDE = 0.9

# A change of language inside one stretch of speech is looked for in windows of WINDOW seconds, LOOK apart, and half as far
# apart in a stretch where one window is not in its language with PLAIN. CHANGE is what one change costs in log-probability.
WINDOW = 2.0
LOOK = 1.0
PLAIN = 0.9
CHANGE = 4.0
# The change itself lies within AROUND seconds of where the windows turn, at one of the quiet places there; BESIDE is how much
# of each side is heard to choose it.
AROUND = 1.3
BESIDE = (1.0, 2.0)
# Shorter than this, a name or a term sounds like another language.
PART_MIN = 2.0
# As a whole it holds at least this share against the other language. A word of the neighbour at its edge lowers the share, so
# the surer of two readings decides above it.
PART_SHARE = 0.3
# A cut part is clear at this probability among all languages. It is heard with little silence behind it, where right parts
# made with `say` had 0.82 to 1, and 24 sentences in German, French, Italian and Czech 0.37 at most.
CLEAR_PART = 0.9
# The same for English on a track mainly in it: 0.4 at least on real voices, 0.18 at most for another language heard as English.
CLEAR_ENGLISH_PART = 0.4


def one_turns(segments):
    """Segments of the speaker split, in order of time, to turns."""
    turns = []
    for s in segments:
        if turns and turns[-1]['speaker'] == s['speaker'] and s['start'] - turns[-1]['end'] < TURN_GAP:
            turns[-1]['end'] = s['end']
        else:
            turns.append(dict(s))
    return turns


def share(probabilities, one, other):
    a, b = probabilities.get(one, 0), probabilities.get(other, 0)
    return a / (a + b) if a else 0.0


def windows(turn, step):
    count = int((turn['end'] - turn['start'] - WINDOW) / step + 1e-6) + 1
    return [(turn['start'] + i * step, turn['start'] + i * step + WINDOW) for i in range(count)]


def path(shares):
    """Which windows are in the first of two languages, by its share in each; every change has to be worth CHANGE."""
    first = second = 0.0
    came = []
    for p in shares:
        came.append((first >= second - CHANGE, second >= first - CHANGE))
        first, second = max(first, second - CHANGE), max(second, first - CHANGE)
        first, second = first + math.log(p + 1e-3), second + math.log(1 - p + 1e-3)
    now = first >= second
    out = []
    for stays in reversed(came):
        out.append(now)
        now = now if stays[0 if now else 1] else not now
    return out[::-1]


def border(part, around, before, after, hear, quiet):
    """The quiet place near `around` with the most of one language before it and of the other after it, or None."""
    places = quiet(max(part['start'] + PART_MIN / 2, around - AROUND), min(part['end'] - PART_MIN / 2, around + AROUND))
    if not places:
        return None
    left = hear([(max(part['start'], at - s), at) for at, _ in places for s in BESIDE])
    right = hear([(at, min(part['end'], at + s)) for at, _ in places for s in BESIDE])

    def worth(i):
        sides = range(i * len(BESIDE), (i + 1) * len(BESIDE))
        fits = sum(math.log(share(left[k], before, after) + 0.01) + math.log(share(right[k], after, before) + 0.01) for k in sides)
        # The quieter the place (in bels), the likelier it is a pause and not the middle of a word.
        return fits / len(BESIDE) - 2 * places[i][1]
    return places[max(range(len(places)), key=worth)][0]


def confirmed(parts, pair, hear, sure):
    """Parts of one turn in two languages, without those that as a whole are not in theirs: neither by the sound nor by which
    of two readings is surer. A name or a term is no change of language."""
    def holds(c):
        other = pair[1] if c['lang'] == pair[0] else pair[0]
        span = c['start'], c['end']
        return c['end'] - c['start'] >= PART_MIN and share(hear([span])[0], c['lang'], other) >= PART_SHARE and sure(c, c['lang']) >= sure(c, other)

    while len(parts) > 1:
        wrong = [c for c in parts if not holds(c)]
        if not wrong:
            return parts
        c = min(wrong, key=lambda c: c['end'] - c['start'])
        c['lang'] = pair[1] if c['lang'] == pair[0] else pair[0]
        joined = []
        for c in parts:
            if joined and joined[-1]['lang'] == c['lang']:
                joined[-1]['end'] = c['end']
            else:
                joined.append(c)
        parts = joined
    return parts


def one_language_each(turns, hear, quiet, sure, allowed):
    """The turns, cut where the language changes; the parts of a cut turn name theirs in `lang` and hold in
    `heard` how probable every language is there. `hear(spans)` gives the probabilities of the languages in each (start, end),
    `quiet(start, end)` the quietest places between two moments as (moment, loudness in bels), `sure(part, language)` how sure
    a reading in a language is."""
    long = [t for t in turns if t['end'] - t['start'] >= 2 * PART_MIN]
    looked = [hear(windows(t, LOOK)) for t in long]
    weight = {}
    for p in (p for heard in looked for p in heard):
        for lang in allowed or p:
            weight[lang] = weight.get(lang, 0) + p.get(lang, 0)
    # Only between the two languages most heard on the track: a third one is nearly always a name or an accent.
    pair = sorted(weight, key=weight.get, reverse=True)[:2]
    if len(pair) < 2:
        return turns
    cut = {}
    for t, heard in zip(long, looked):
        shares = [share(p, *pair) for p in heard]
        if min(shares) >= PLAIN or max(shares) <= 1 - PLAIN:
            continue
        spans = windows(t, LOOK / 2)
        firsts = path([share(p, *pair) for p in hear(spans)])
        parts = [{**t, 'lang': pair[0] if firsts[0] else pair[1]}]
        for a, b, was, now in zip(spans, spans[1:], firsts, firsts[1:]):
            if was != now:
                before, after = pair if was else pair[::-1]
                at = border(parts[-1], (a[0] + b[1]) / 2, before, after, hear, quiet)
                if at is not None:
                    parts[-1:] = [{**parts[-1], 'end': at}, {**parts[-1], 'start': at, 'lang': after}]
        parts = confirmed(parts, pair, hear, sure)
        if len(parts) > 1:
            cut[t['start'], t['speaker']] = [{**c, 'heard': hear([(c['start'], c['end'])])[0]} for c in parts]
    return [c for t in turns for c in cut.get((t['start'], t['speaker']), [t])]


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
                last.pop('heard', None)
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
    """One reading of Whisper from its segments. `sure` is None when it wrote nothing. `broken`: Whisper sometimes finds no
    probability for any word (NaN) and then writes signs without meaning, which no comparison would notice."""
    segments = [s for s in segments if s.get('no_speech_prob', 0) < NO_SPEECH]
    text = ' '.join(s['text'].strip() for s in segments).strip()
    if not text:
        return {'text': '', 'lang': lang, 'sure': None, 'broken': False}
    broken = any(math.isnan(s.get('avg_logprob', 0)) for s in segments)
    sure = UNSURE - 1 if broken else min(s.get('avg_logprob', 0) for s in segments)
    if max(s.get('compression_ratio', 0) for s in segments) > LOOP_RATIO:
        sure = min(sure, UNSURE - 1)
    return {'text': text, 'lang': lang, 'sure': sure, 'broken': broken}


def spoken(text):
    return re.findall(r'[^\W_]+', text.lower())


def lists(text, names):
    """Whether a run of the names stands in the text, with nothing said between them."""
    said, known = spoken(text), sorted(filter(None, map(spoken, names)), key=len, reverse=True)
    at, run = 0, []
    while at < len(said):
        name = next((n for n in known if said[at:at + len(n)] == n), None)
        run = [*run, name] if name else []
        if len({tuple(n) for n in run}) >= LISTED:
            return True
        at += len(name) if name else 1
    return False


def loops(text):
    """Whether the same words stand in it again and again, as nobody speaks."""
    said = spoken(text)
    for size in range(1, len(said) // 3 + 1):
        same = 0
        for one, other in zip(said, said[size:]):
            same = same + 1 if one == other else 0
            if same >= max(2 * size, LOOPED - size):
                return True
    return False


def what_was_said(read, names):
    """A reading that holds no list. `read(names)` reads with these names to be spelled right. A name spelled wrong is a small
    loss; the list in the place of what was said is a whole sentence lost. So where the list, a loop or no probability at all came
    back, the sound is read once more without the names, and that stands."""
    first = read(names)
    if not (first['broken'] or lists(first['text'], names) or loops(first['text'])):
        return first
    again = read([])
    return {**again, 'sure': min(again['sure'], UNSURE - 1)} if again['text'] and loops(again['text']) else again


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


def clear(lang, main, part=False):
    if lang == 'en' and main == 'en':
        return CLEAR_ENGLISH_PART if part else CLEAR_ENGLISH
    if lang == 'en' and not part:
        return CLEAR_ENGLISH_BESIDE
    return CLEAR_PART if part else CLEAR


def choose(probabilities, main, allowed, cut=None):
    """The language an utterance is read in, and whether that alone makes it unclear. It is how sure Whisper is of the
    language that decides: how sure it is of the words says nothing of a translation. `cut` is the language of a part that
    was cut out where the language changes: that one is settled."""
    if cut:
        return cut, probabilities.get(cut, 0) < clear(cut, main, part=True)
    heard = best(probabilities, allowed)
    if heard != main and not clearly_more(probabilities, heard, main):
        return main, True
    # Also the main language: a strong accent is heard as it with some doubt, and the reading is then a translation. This
    # takes speech in no language of the settings too.
    return heard, probabilities.get(heard, 0) < clear(heard, main)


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
    probabilities = [c.get('heard') or heard(c) for c in parts]
    main = main_language([(c['end'] - c['start'], c.get('lang') or best(p, allowed)) for c, p in zip(parts, probabilities)], allowed)
    out = []
    for c, p in zip(parts, probabilities):
        language, doubt = choose(p, main, allowed, c.get('lang'))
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


def prints(clips, load, embed, least):
    """One print for each clip, in order; None for one that cannot be read or has fewer than `least` samples."""
    out = []
    for clip in clips:
        try:
            sound = load(clip)
        except SystemExit:  # how the loader says that a file cannot be read
            sound = None
        out.append(embed(sound) if sound is not None and len(sound) >= least else None)
    return out
