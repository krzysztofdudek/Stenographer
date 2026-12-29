import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SPEECH = os.path.join(HERE, '..', '..', 'speech')
sys.dont_write_bytecode = True
sys.path.insert(0, SPEECH)

import rules

with open(os.path.join(SPEECH, 'phrases.json'), encoding='utf-8') as f:
    PHRASES = json.load(f)
with open(os.path.join(HERE, '..', 'messages', 'speech.json'), encoding='utf-8') as f:
    SPEECH_MESSAGES = json.load(f)

ALLOWED = ['pl', 'en', 'ru', 'es']


def turn(start, end, speaker=0):
    return {'start': start, 'end': end, 'speaker': speaker}


def said(text, sure=-0.2):
    return {'text': text, 'sure': sure}


def made_up(readings):
    """readings: {(start, language): reading}; a reading that was not expected fails the test."""
    return lambda part, language: readings[part['start'], language]


def hearing(probabilities):
    return lambda part: probabilities[part['start']]


def texts(utterances):
    return [(u['lang'], u['text'], u.get('unclear', False)) for u in utterances]


class Joining(unittest.TestCase):
    def join(self, turns, languages):
        return [(c['start'], c['end']) for c in rules.chunks(turns, lambda t: languages[t['start']])]

    def test_close_turns_in_one_language_are_read_together(self):
        self.assertEqual(self.join([turn(0, 3), turn(3.5, 6), turn(6.5, 9)], {0: 'pl', 3.5: 'pl', 6.5: 'pl'}), [(0, 9)])

    def test_another_language_is_read_by_itself(self):
        self.assertEqual(self.join([turn(0, 3), turn(3.5, 6), turn(6.5, 9), turn(9.5, 12)], {0: 'pl', 3.5: 'en', 6.5: 'en', 9.5: 'pl'}),
                         [(0, 3), (3.5, 9), (9.5, 12)])

    def test_the_language_is_asked_only_of_turns_that_could_be_joined(self):
        self.assertEqual(self.join([turn(0, 3), turn(5, 6), turn(6.2, 8, 1)], {}), [(0, 3), (5, 6), (6.2, 8)])

    def test_a_chunk_stays_inside_the_window_and_a_long_turn_is_cut(self):
        self.assertEqual(self.join([turn(0, 20), turn(20.5, 30)], {}), [(0, 20), (20.5, 30)])
        self.assertEqual(self.join([turn(0, 60)], {}), [(0, 28), (28, 56), (56, 60)])

    def test_segments_of_the_speaker_split_close_together_are_one_turn(self):
        self.assertEqual(rules.one_turns([turn(0, 1), turn(1.4, 2), turn(2.6, 3), turn(3.1, 4, 1)]),
                         [turn(0, 2), turn(2.6, 3), turn(3.1, 4, 1)])

    def test_a_scrap_of_the_speaker_split_stays_with_its_turn(self):
        self.assertEqual(self.join([turn(0, 3), turn(3.2, 3.4), turn(6, 8)], {}), [(0, 3.4), (6, 8)])


class ChangeInsideAStretch(unittest.TestCase):
    """The made-up sound is a list of (end, language) from 0 on; a span is heard by how much of each language is in it."""

    def cut(self, sound, turns, reads=None, quiet=None):
        def hear(spans):
            heard = []
            for start, end in spans:
                inside, since = {}, 0
                for until, lang in sound:
                    inside[lang] = inside.get(lang, 0) + max(0, min(end, until) - max(start, since))
                    since = until
                heard.append({lang: s / sum(inside.values()) for lang, s in inside.items()})
            return heard

        places = quiet or [(until, -6.0) for until, _ in sound[:-1]]
        sure = lambda c, lang: (reads or {}).get(lang, -0.1 if hear([(c['start'], c['end'])])[0].get(lang, 0) > 0.5 else -0.5)
        return rules.one_language_each(turns, hear, lambda a, b: [p for p in places if a <= p[0] <= b], sure, ALLOWED)

    def parts(self, *given, **more):
        return [(c['start'], c['end'], c.get('lang')) for c in self.cut(*given, **more)]

    def test_a_turn_is_cut_where_the_language_changes(self):
        self.assertEqual(self.parts([(5, 'en'), (12, 'pl')], [turn(0, 12)]), [(0, 5, 'en'), (5, 12, 'pl')])

    def test_it_may_change_and_change_back(self):
        self.assertEqual(self.parts([(5, 'pl'), (9, 'en'), (14, 'pl')], [turn(0, 14)]), [(0, 5, 'pl'), (5, 9, 'en'), (9, 14, 'pl')])

    def test_the_place_that_parts_the_languages_wins_over_a_pause_inside_one(self):
        self.assertEqual(self.parts([(5, 'en'), (12, 'pl')], [turn(0, 12)], quiet=[(4, -6.0), (5, -5.0), (6, -6.0)]), [(0, 5, 'en'), (5, 12, 'pl')])

    def test_a_turn_in_one_language_stays_whole(self):
        self.assertEqual(self.parts([(12, 'pl'), (30, 'en')], [turn(0, 12), turn(13, 30)]), [(0, 12, None), (13, 30, None)])

    def test_a_name_is_no_change(self):
        self.assertEqual(self.parts([(5, 'pl'), (6.4, 'en'), (12, 'pl')], [turn(0, 12)]), [(0, 12, None)])

    def test_a_part_that_reads_surer_in_the_other_language_is_no_change(self):
        self.assertEqual(self.parts([(5, 'pl'), (9, 'en'), (14, 'pl')], [turn(0, 14)], reads={'pl': -0.2, 'en': -0.4}), [(0, 14, None)])

    def test_a_third_language_cuts_nothing(self):
        self.assertEqual(self.parts([(20, 'pl'), (40, 'en'), (46, 'pl'), (50, 'es'), (56, 'pl')], [turn(0, 20), turn(20, 40), turn(40, 56)]),
                         [(0, 20, None), (20, 40, None), (40, 56, None)])

    def test_with_no_quiet_place_the_turn_stays_whole(self):
        self.assertEqual(self.parts([(5, 'en'), (12, 'pl')], [turn(0, 12)], quiet=[(1, -6.0)]), [(0, 12, None)])

    def test_two_speakers_at_one_moment_keep_their_own_turns(self):
        self.assertEqual([(c['speaker'], c['start']) for c in self.cut([(5, 'en'), (12, 'pl')], [turn(0, 12), turn(0, 2, 1)])], [(0, 0), (0, 5), (1, 0)])

    def test_the_parts_are_read_each_in_its_language(self):
        turns = self.cut([(5, 'en'), (12, 'pl')], [turn(0, 12)])
        chunks = rules.chunks(turns, lambda t: t['lang'])
        out = rules.utterances(chunks, None, made_up({(0, 'en'): said('We ship on Friday.'), (5, 'pl'): said('Kto to zrobi?')}), ALLOWED, PHRASES)
        self.assertEqual(texts(out), [('en', 'We ship on Friday.', False), ('pl', 'Kto to zrobi?', False)])

    def test_a_part_whose_language_is_not_clear_is_read_in_it_and_marked(self):
        part = {**turn(12, 16), 'lang': 'en', 'heard': {'en': 0.7, 'pl': 0.3}}
        out = rules.utterances([turn(0, 10), part], hearing({0: {'pl': 0.999}}),
                               made_up({(0, 'pl'): said('Zaczynamy.'), (12, 'en'): said('We ship on Friday.')}), ALLOWED, PHRASES)
        self.assertEqual(texts(out)[1], ('en', 'We ship on Friday.', True))


class Languages(unittest.TestCase):
    def after_polish(self, probabilities, lang, text, seconds=2):
        """A short utterance after a long Polish one, read only in `lang`."""
        out = rules.utterances([turn(0, 10), turn(12, 12 + seconds)], hearing({0: {'pl': 0.999}, 12: probabilities}),
                               made_up({(0, 'pl'): said('Zaczynamy od wydania.'), (12, lang): said(text)}), ALLOWED, PHRASES)
        return texts(out)[1]

    def test_a_short_sentence_clearly_in_another_language_stands_as_heard(self):
        self.assertEqual(self.after_polish({'en': 0.995, 'pl': 0.001}, 'en', 'Sounds good.'), ('en', 'Sounds good.', False))

    def test_one_that_is_not_clear_is_read_in_the_main_language_and_marked(self):
        self.assertEqual(self.after_polish({'en': 0.6, 'pl': 0.3}, 'pl', 'Brzmi dobrze.'), ('pl', 'Brzmi dobrze.', True))

    def test_the_most_probable_language_of_the_settings_counts(self):
        self.assertEqual(self.after_polish({'ro': 0.5, 'en': 0.4, 'pl': 0.001}, 'en', 'Share my screen.'), ('en', 'Share my screen.', True))

    def test_a_reading_in_the_main_language_that_is_not_clear_is_marked(self):
        self.assertEqual(self.after_polish({'pl': 0.8, 'en': 0.1}, 'pl', 'Kto to zrobi?'), ('pl', 'Kto to zrobi?', True))

    def test_what_is_clearly_in_no_language_of_the_settings_is_marked(self):
        self.assertEqual(self.after_polish({'de': 0.999, 'pl': 0.0005}, 'pl', 'Zaczynamy.'), ('pl', 'Zaczynamy.', True))

    def test_the_main_language_weighs_long_utterances_of_the_settings(self):
        self.assertEqual(rules.main_language([(6, 'en'), (4, 'pl'), (4, 'pl'), (30, 'de')], ALLOWED), 'en')
        self.assertEqual(rules.main_language([(2, 'en')], ALLOWED), 'pl')


    def test_english_with_an_accent_stands_without_a_mark(self):
        for heard in ({'en': 0.3, 'fr': 0.6}, {'en': 0.75, 'ro': 0.2}):
            out = rules.utterances([turn(0, 10)], hearing({0: heard}), made_up({(0, 'en'): said('We ship on Friday.')}), ALLOWED, PHRASES)
            self.assertEqual(texts(out), [('en', 'We ship on Friday.', False)])

    def test_another_language_that_only_sounds_a_little_like_english_is_marked(self):
        out = rules.utterances([turn(0, 10)], hearing({0: {'de': 0.96, 'en': 0.03}}), made_up({(0, 'en'): said('I do not know.')}), ALLOWED, PHRASES)
        self.assertEqual(texts(out), [('en', 'I do not know.', True)])

    def test_english_heard_as_polish_is_marked(self):
        self.assertEqual(self.after_polish({'pl': 0.975, 'en': 0.001}, 'pl', 'I do not knof.'), ('pl', 'I do not knof.', True))

    def test_english_in_a_polish_talk_has_to_be_surer(self):
        for probability, marked in ((0.44, True), (0.98, False)):
            with self.subTest(probability=probability):
                self.assertEqual(self.after_polish({'en': probability, 'pl': 0.001}, 'en', 'Sounds good.'), ('en', 'Sounds good.', marked))

    def test_only_a_part_in_english_on_an_english_track_needs_less(self):
        for main, lang, probability, marked in (('en', 'en', 0.5, False), ('en', 'en', 0.35, True), ('en', 'pl', 0.85, True), ('pl', 'en', 0.85, True), ('pl', 'en', 0.95, False), ('pl', 'pl', 0.95, False)):
            with self.subTest(main=main, lang=lang, probability=probability):
                self.assertEqual(rules.choose({lang: probability}, main, ALLOWED, cut=lang), (lang, marked))


NAMES = ['Orla Brennick', 'Zelwin', 'Kvistra', 'Halina Trzop', 'Lumenbox']


class TheListOfNames(unittest.TestCase):
    def read(self, with_names, without, names=NAMES):
        """The reading that stands, and what Whisper was given each time."""
        asked = []

        def read(given):
            asked.append(given)
            return rules.reading([{'avg_logprob': -0.1, **(with_names if given else without)}], 'en')
        return rules.what_was_said(read, names), asked

    def test_the_list_never_stands_as_what_was_said(self):
        back = {'text': 'So we moved it to Zelwin, Kvistra, Halina Trzop, Lumenbox, Zelwin, Kvistra, Halina Trzop'}
        said, asked = self.read(back, {'text': 'So we moved it to the second environment.'})
        self.assertEqual((said['text'], asked), ('So we moved it to the second environment.', [NAMES, []]))
        self.assertFalse(rules.unclear(said))

    def test_an_unsure_second_reading_is_marked(self):
        said, _ = self.read({'text': 'Zelwin, Kvistra, Lumenbox'}, {'text': 'So we move.', 'avg_logprob': -0.9})
        self.assertTrue(rules.unclear(said))

    def test_nothing_stands_where_nothing_was_said(self):
        said, _ = self.read({'text': 'Zelwin, Kvistra, Lumenbox'}, {'text': ''})
        self.assertEqual((said['text'], said['sure']), ('', None))

    def test_names_that_people_say_keep_their_spelling(self):
        for text in ('Zelwin and Kvistra are ready.', 'With us are Zelwin, Halina Trzop and Kvistra.', 'Zelwin, Zelwin, Zelwin!', 'Halina asked Orla.'):
            with self.subTest(text=text):
                said, asked = self.read({'text': text}, {'text': 'other'})
                self.assertEqual((said['text'], asked), (text, [NAMES]))

    def test_the_list_is_known_whatever_stands_between_its_names(self):
        for text in ('zelwin kvistra lumenbox', 'Zelwin. Kvistra! LUMENBOX', 'rennick, Zelwin, Halina Trzop, Kvistra'):
            with self.subTest(text=text):
                self.assertTrue(rules.lists(text, NAMES))
        self.assertFalse(rules.lists('Zelwin, Kvistra, Lumenbox', []))

    def test_a_reading_that_loops_is_read_again_without_names(self):
        said, asked = self.read({'text': 'whether we can take over ' * 3}, {'text': 'Whether we can take over in January.'})
        self.assertEqual((said['text'], len(asked)), ('Whether we can take over in January.', 2))

    def test_one_that_loops_again_is_marked(self):
        said, asked = self.read({'text': 'um ' * 14}, {'text': 'um ' * 14})
        self.assertEqual((rules.unclear(said), len(asked)), (True, 2))

    def test_what_people_do_repeat_stays(self):
        for text in ('No, no, no.', 'I think, I think, I think we should wait.', 'Yeah, yeah, yeah, yeah, sure.', 'It is ready and it is tested and it is out.'):
            with self.subTest(text=text):
                self.assertFalse(rules.loops(text))

    def test_a_reading_without_any_probability_is_read_again(self):
        said, asked = self.read({'text': '!!!!!!', 'avg_logprob': float('nan')}, {'text': 'We ship on Friday.'})
        self.assertEqual((said['text'], said['sure'], len(asked)), ('We ship on Friday.', -0.1, 2))

    def test_one_without_any_probability_both_times_is_marked(self):
        broken = {'text': '!!!!!!', 'avg_logprob': float('nan')}
        self.assertTrue(rules.unclear(self.read(broken, broken)[0]))


class Unclear(unittest.TestCase):
    def test_unsure_looping_and_mixed_letters_are_marked(self):
        looping = rules.reading([{'text': 'one one one', 'avg_logprob': -0.1, 'compression_ratio': 3.0}], 'en')
        self.assertTrue(rules.unclear(looping))
        self.assertTrue(rules.unclear(said('Hmm.', -0.8)))
        self.assertTrue(rules.unclear(said('Это releaseный план.')))
        self.assertFalse(rules.unclear(said('This is the plan.', -0.7)))

    def test_the_least_sure_segment_speaks_for_the_reading(self):
        r = rules.reading([{'text': ' One.', 'avg_logprob': -0.1}, {'text': ' Two.', 'avg_logprob': -0.9}], 'en')
        self.assertEqual((r['text'], r['sure']), ('One. Two.', -0.9))


class MadeUpSentences(unittest.TestCase):
    def test_every_language_has_its_list(self):
        self.assertEqual(sorted(PHRASES), sorted(ALLOWED))

    def test_a_sentence_that_stands_alone_goes(self):
        for language, phrases in PHRASES.items():
            for sentence in phrases['alone']:
                with self.subTest(language=language, sentence=sentence):
                    self.assertEqual(rules.clean(sentence.capitalize(), PHRASES), '')

    def test_a_video_ending_goes_from_a_real_sentence(self):
        for phrases in PHRASES.values():
            for ending in phrases['within']:
                with self.subTest(example=ending['example']):
                    self.assertEqual(rules.clean(f'We ship on Friday. {ending["example"]}', PHRASES), 'We ship on Friday.')

    def test_thanks_inside_a_sentence_stay(self):
        self.assertEqual(rules.clean('Thank you. See you on Friday.', PHRASES), 'Thank you. See you on Friday.')

    def test_nothing_but_a_made_up_sentence_gives_no_utterance(self):
        out = rules.utterances([turn(0, 10)], hearing({0: {'en': 0.999}}), made_up({(0, 'en'): said('Thank you.')}), ALLOWED, PHRASES)
        self.assertEqual(out, [])


class Sound(unittest.TestCase):
    def test_what_is_far_quieter_than_the_typical_speech_is_left_out(self):
        parts = [turn(0, 3), turn(4, 7), turn(8, 9), turn(10, 11)]
        self.assertEqual(rules.near(parts, [-20, -22, -37, -36]), [0, 1, 3])

    def test_a_voice_print_takes_the_longest_turns(self):
        out = rules.printed([turn(0, 2), turn(10, 30), turn(40, 40.5), turn(50, 52, 1)])
        self.assertEqual(out, {0: (22.0, [(10, 25.0, 15.0), (0, 2, 2)])})

    def test_utterances_of_a_second_get_a_print_of_their_own(self):
        self.assertEqual(rules.printed_utterances([turn(2, 2.5), turn(15, 40)]), [('15.00', 15, 30.0)])


class Messages(unittest.TestCase):
    def test_utterances_have_the_shape_of_the_agreement(self):
        expected = SPEECH_MESSAGES['track'][1]['out']['utterances']
        readings = {(u['start'], u['lang']): said(u['text'], -0.9 if u.get('unclear') else -0.2) for u in expected}
        parts = [turn(u['start'], u['end'], u['speaker']) for u in expected]
        heard = hearing({u['start']: {u['lang']: 0.999} for u in expected})
        self.assertEqual(rules.utterances(parts, heard, made_up(readings), ALLOWED, PHRASES), expected)

    def test_a_clip_without_sound_gets_no_print_and_the_others_get_theirs(self):
        def load(path):
            if path == 'torn':
                raise SystemExit('torn: cannot be read')
            return [0] * {'good': 100, 'empty': 0, 'short': 29}[path]

        heard = []

        def embed(sound):
            heard.append(len(sound))
            return 'a print'

        self.assertEqual(rules.prints(['good', 'empty', 'torn', 'short', 'good'], load, embed, 30), ['a print', None, None, None, 'a print'])
        self.assertEqual(heard, [100, 100])


if __name__ == '__main__':
    unittest.main()
