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


if __name__ == '__main__':
    unittest.main()
