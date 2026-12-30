# Stenographer: design

Stenographer records meetings and writes them down on the computer itself: no summaries, no tasks, nothing sent anywhere. The first version needs a Mac with Apple silicon and macOS 14.4.

`(not built yet)` marks what the code does not do yet; its builder takes the mark out. `(not tried yet)`: never run with real sound. Parts: [architecture.md](architecture.md).

## Requests

The scope agreed with the product's owner, December 2026:

- **R1** Record a meeting by itself, the person on one track, the others on another; any talk with one click; pause; "not this one".
- **R2** Transcribe locally, in Polish, English, Russian and Spanish. The sound goes nowhere.
- **R3** Know who speaks, and learn voices from the person's corrections.
- **R4** One window to read, to listen to a sentence until the text is ready and to samples of voices after that, and to correct who spoke; the name comes from the call's window.
- **R5** Put the text into a folder of the person's choice, one for each area.
- **R6** Delete the sound when the text is ready; remove a meeting, or one person's voice, on request.
- **R7** Read in older recordings, later also files of other programs.
- **R8** An update waits for the end of a recording; when the new version does not start, the old one comes back.
- **R9** At the first start, say that the others have to be told.

**R10** A queue of heavy jobs, where there is one, takes no new job during a transcription. **R11** The whole program can be run with nothing real behind it.

Agreed on 28 December 2026:

- **R12** One queue of questions about voices, the voice that names the most lines first; it says why it asks, and random checks come inside it.
- **R13** "No, someone else" also corrects earlier meetings, and the voice is learnt anew.
- **R14** Two numbers: how many lines of others carry a name, and how many names given by itself were right.
- **R15** One key takes the last answer back; a sentence says what an answer changed.
- **R16** "Nothing worth asking", when another answer would hardly move either number.
- **R17** Languages, areas with their folders and the names to be spelled right are set in the window too; the files stay where they lie.
- **R18** Record now, Stop and the end of the setup in the window too.
- **R19** The icon is one drawing in one file; another takes its place without a change of code.

Asked for after the first version:

- **R20** A release on GitHub with the built app and its SHA-256, so that a person, or a program that sets up computers, needs neither Apple's command line tools nor Swift.
- **R21** Agents learn of Stenographer from a plugin, for Claude Code, Codex, GitHub Copilot, Cursor and Antigravity.
- **R22** A program can set it up: from any folder, pinned, with one command that says whether it works.

An **area** is a part of the person's life, such as Work, with its own meetings and folder for texts. A **voice print** is the numbers a voice is known by. A **sample** is a few seconds of it.

## The first start

`up` starts the app. Nothing is recorded and macOS asks nothing until "Finish setting up…" is chosen in the menu, or in the window. Both open this one sheet, which is the app's and never the page's:

> **Tell the others that you record**
>
> Stenographer records your microphone and the sound of the others in a talk, and writes them down on this computer.
>
> Muting yourself in a call does not mute this recording.
>
> The others in a talk have to be told that it is recorded. In many places the law also asks for their consent. That is yours to do, every time.
>
> When you continue, macOS asks you to allow the microphone, the system audio and Accessibility (for the titles of meeting windows).
>
> [I understand, continue] [Not now]

- **Microphone refused:** the menu says so, nothing is recorded.
- **System audio refused:** macOS tells no program. The others are missing from the text; `check` says where to look.
- **Accessibility refused:** every meeting is called "Meeting".

## The menu

The higher row wins. All states of the icon, and the app's own icon, are drawn in one file, `Icon.svg`.

| State | Icon: a page with | First line |
|---|---|---|
| Recording fails | folded corner | Recording, but the disk is full / but without your microphone / but without the others |
| Recording | three lines | Recording since 14:00 / Recording (by hand) since 14:00 |
| Transcribing | three, the last short | Transcribing, 2 more waiting |
| Settings wrong | folded corner | Error: config.json cannot be read |
| Not set up | two lines | Not set up yet: nothing is recorded |
| Microphone refused | folded corner | Error: the microphone is not allowed (System Settings → Privacy & Security) |
| Paused | one line | Paused until 15:00 / Paused until you resume |
| Meetings wait | folded corner | 2 meetings wait: the speaker model is missing, run stenographer up |
| Window cannot open | folded corner | Error: port 4741 is taken; change it in Settings |
| Something failed | folded corner | Error: transcription failed (see the meetings window) |
| Idle | two lines | Waiting for a call / Calls are not recorded by themselves |

- **Record now ▸ area:** the microphone and all sound of the Mac, also while paused. **Stop recording** ends it.
- **Do not record this meeting, delete it:** stops, deletes, and leaves this call alone until it has ended by the 20 seconds below, also through a crash, a restart or an update of the app; `up` waits while it runs. Limit: an app that was not running cannot tell that the call ended meanwhile, so a call of the same program that is on when it starts counts as the same one.
- **Pause for an hour, Pause until I resume:** ends and keeps a running recording, and records no calls until **Resume**. A pause lasts through a restart of the app and an update.
- **Dismiss the error**. **Meetings…** opens the window, **Settings…** the file `config.json`, **Glossary of names…** the list of names to be spelled right.
- No Quit: the next meeting would be missed. `off` ends the app.

## Recording

With real sound, a Teams call has been recorded and written down by itself, with the microphone and the others on two tracks. The rest here is `(not tried yet)`: a new device or sleep in the middle.

- A call begins when a program from the settings uses the microphone, and ends when it has left it for 20 seconds; its end is when it was last heard. Besides the microphone only that program's sound is taken.
- The sound is written in pieces of five minutes, so a crash costs at most one. A new device begins a new piece. A track that does not start is tried again every five seconds. The end of a meeting that the disk does not take is written as soon as it does. After a crash the meeting ends with its last piece.
- Muting in a call does not mute the recording: what you say to somebody in the room is written down as yours.
- A call under 30 seconds is dropped. What a pause ended or a hand began is kept.
- Nothing after the meeting's end is written down, copied or kept as a sample: the models are not given the sound past it.

## From the recording to the text

| State | The window says | What comes next |
|---|---|---|
| `recording` | recording | `recorded` |
| `recorded` | waiting | The app takes one meeting at a time. While a model is missing or the settings are wrong it stays here, with the reason, and loses no attempt |
| `transcribing` | transcribing | Cut off, it is begun again, three times at most, then `failed` |
| `done` | | The sound goes, for good |
| `empty` | no speech | The folder goes; a notification says so |
| `failed` | failed, and why | Tried once more after five minutes, then "Transcribe again". The sound stays |

- **Language.** The language of an utterance is the most probable of those in the settings: how sure Whisper is of the language decides, not of the words. When it is the track's main language, or clearly more probable than that, the utterance is read in it, however short. Otherwise it is read in the main one and marked unclear. A reading in a language Whisper is not clear about is marked unclear too, also in the main one, and with it what is in no language of the settings: a translation never stands as what was said. How sure it has to be differs. On a track mainly in English 0.1 is enough for English: real English with an accent is often heard as English with a probability of only 0.3 to 0.95, and a language outside the settings, heard as English, stayed under 0.03. On a track mainly in another language English needs 0.9, because other real speech was heard as English there at up to 0.5. The other languages need 0.99: real Polish has it, and English with a strong accent is heard as Polish at up to 0.97. Sentences are joined only within one language.
- **A change of language inside one stretch of speech,** on both tracks. A stretch of 4 seconds or more is heard in windows of 2 seconds. Where the language turns, it is cut at the quiet place nearby that best parts the two languages, also when there was no pause. Each part is read in its own language. A part counts only when it lasts 2 seconds or more, sounds like its language as a whole too, and reads at least as surely in it as in the other: an English name or term in a Polish sentence cuts nothing. A stretch in one language is read whole, as before. A part whose language is not clear is marked unclear: under 0.4 for English on a track mainly in English, else under 0.9.
- **Limits of the language.** A change shorter than 2 seconds is not seen. A track changes inside a stretch only between its two most heard languages. Without any pause a word at the change can be lost or read in the wrong language. English with a strong accent can still be taken for Polish, and is then written as if it were Polish or translated, not always marked. Polish full of English terms, or accented English, can now and then be cut where nothing changed. The limits for English and Polish were measured on real voices too, the rest on speech made with `say` alone. A clear short sentence in Polish, Russian or Spanish can still be marked, and so can a short English one in a Polish talk.
- **The names to be spelled right** (the known people and the glossary) are given to Whisper with every piece of sound. It can write that list down in the place of what was said. A reading with three different names of the list in a row and nothing between them, or with the same words three times or more in a row and twelve words or more in all, or for which Whisper gives no probability at all, is read again without the names, and the second reading stands. It is marked when it is unsure or repeats itself again. Limit: names may be spelled wrong there, also when somebody really said three of them in a row without an "and"; two names of the list in a row are not noticed.
- What Whisper was unsure of is marked `[unclear: …]`. The others' words in the microphone are left out.
- **Made-up sentences,** which Whisper adds over silence, are taken out by a list for each language. A new one is added there with an example. Limit: a real "Thank you." that stands alone goes too.
- What the microphone hears is the person. Limit: in a talk in one room everybody is. Another voice gets a name only when it clearly matches a known one, else "Speaker 1".
- **The name** comes word for word from the call's own window, else it is "Meeting". The patterns know Microsoft Teams in English; for another language the person adds one. Of the window titles only those that match a pattern are kept, the others only while none has matched, so that a person can write a pattern from them. A known person's name is no title, so a one-to-one call may carry the other's name until that voice is named once.

**What can be listened to.** Until the text is ready: the pieces in the meeting's folder, and each sentence that already stands in the window. After that: up to five samples of each of the others' voices, 3 to 12 seconds, and at most two lines of each meeting, drawn by chance for the random checks; in Ears and People, until the meeting is deleted or the person forgotten.

`2026.11.05 14.00 - Sprint review/Transcript.md`, with made-up people:

```
# Sprint review

2026.11.05 14.00, 30 min, Microsoft Teams, Work. Speakers: Alice, Speaker 1. Languages: en.

**00:00:02 Alice:** Good morning, let us start with the release.

**00:00:15 Speaker 1:** [unclear: The tests may not be ready.]

_Recorded and transcribed on this computer by Stenographer: Whisper large-v3, speakers told apart by voice; what "Alice" says comes from that microphone._
```

`Transcript.jsonl` holds one utterance a line: `meeting, i, start, end, at, speaker, author (me, person, unknown), track, voice, lang, text, unclear`. `meeting` is the meeting's id, which stays the same through every correction, new name and move. The meeting started at `at` minus `start` of any line, in UTC. A transcript from before the field gets it with its next writing, and `tidy` writes it into the others, with their copies; that changes no name, and the last answer can still be taken back.

**The copy.** Both files go to `<area's folder>/<meeting's name>/` and follow every correction. A folder chosen later gets the older meetings too. Moving or deleting takes our two files, and their folder only when it is empty. A copy that the person changed is theirs: it is not written over and not deleted, and the meeting shows "Your changed copy in … is left as it is." While an area's folder is not there it is not made again; deleting, moving and forgetting go on, say which copy still stands, and `tidy` takes it away when the folder is back. A second meeting of the same name gets " (2)". When a copy fails, the meeting says why, and it is tried again every six hours.

A program that reads an area's folder can rely on this: every line says which meeting it is of; a file there is whole, never half written; and when a meeting is deleted, moved or renamed, our two files leave its old folder, which goes too when nothing else is in it, except for a copy the person changed and while the area's folder is away. Until the old folder is cleared, two folders may hold the same meeting.

**Notifications:** "Ready: Sprint review", "Something went wrong with a transcription", "Nobody spoke at 14:00: the recording is deleted".

Watched on 28 December 2026 (macOS 27.2.1, Node 24.11.1, pyannote.audio 4.0.7, mlx-whisper 0.4.3, torch 2.15.0, huggingface-hub 2.8.0), in a sandbox that refuses and logs every name lookup and connection beyond this computer: the transcription of a made-up file, and the app and its page server idle for five minutes, tried none.

## The window

Areas, the tabs and the app's state on the left; "The app does not run" when it is silent for five minutes.

- **Meetings.** By days, with length and speakers or state. One shows who spoke when and how much, the text, and Open the transcript, Show the folder, Transcribe again (only when failed), Move to: *area*…, Delete….
  - Click a name to correct it, in every meeting. The voice is taken back from the wrong name. An empty name means "was not at this meeting". Words are not corrected.
  - Moved to an area that teaches nothing, a meeting takes what it taught with it, and every meeting is named again at once.
  - Delete asks, then takes folder, copy, prints and samples. What was learnt about people stays. A meeting being recorded has no Delete.
- **People.** Where each speaks, and samples. A new name goes everywhere; an existing one merges two people, after a question. "Forget this person…" asks: "Their name, voice print and samples are deleted and cannot come back. Meetings will show “Speaker N”, and one titled by their name alone becomes “Meeting”; where the name is part of a longer title, it stays."
- **Ears.** One queue of questions about voices, below.
- **Settings.** Below.

Empty: "No meetings.", "Nobody yet.", in Ears "Nothing worth asking". A refusal stands at the bottom for three seconds; wrong settings stand in place of the lists. The page is at `http://127.0.0.1:4741`, for this computer only, with no login; no other page may show it in a frame. What Stenographer writes, the account alone can read.

### Ears: one queue

```
Lines of others that carry a name          Names given by itself, checked at random
88%   (1204 of 1368)                       48 of 49 right

✓ This voice is Carol now: 48 lines in 3 meetings.                         [← Undo]

Who is this?                                        Planning · 3 March · 6.2 s
This voice has no name in 3 meetings. Up to 48 lines wait for it, the most of all.
   Bob: Is the release on Monday?
 ▸ The tests are not ready, and here is why.
[Space Again] [Tab Another sample]
[1 Yes, Carol · possible]  [D Dan] [E Erin] [/ Find or add a person…]
[3 Nobody I will meet again] [4 Several people] [5 Not speech] [0 Not sure]
```

One key answers, and the next question comes at once.

| It asks | About | Why it says it asks |
|---|---|---|
| Who is this? | a voice without a name; the one whose name would reach the most lines in all meetings comes first | "This voice has no name in 3 meetings. Up to 48 lines wait for it." |
| Is this Bob? | one line, drawn by chance: after nine other answers, or five new meetings, since the last such check | "A random check, so that the second number stays honest." |
| You named this voice Bob. Is it Dan too? | right after a "no, it is Dan": a voice that somebody named Bob and that sounds like Dan | "You said that another voice was not Bob but Dan, and this one sounds like it." |

| Key | What it does | What the page then says |
|---|---|---|
| `1` right, in "Who is this?" | names the voice, and learns it | This voice is Carol now: 48 lines in 3 meetings. |
| `1` right, in a random check | counts, and changes nothing else | Right. It counts in the second number. |
| a letter, `/` | names the voice so; in a random check it is `2` and that person | as `1`, or as `2` |
| `2` no, someone else, in a random check | asks "Not Bob. Who is it?": a letter, `/`, `3` or `0` | This voice was Bob and is Dan now: 14 lines in 2 meetings. |
| `2`, then `3` or `0` | takes the name away; this voice does not get it by itself again | Not Bob: 14 lines in 1 meeting have no name now. |
| `1`, in "Is it Dan too?" | moves the voice to Dan, and learns both anew | as `2` |
| `2` or `0`, in "Is it Dan too?" | keeps Bob, and does not ask again | It stays Bob. |
| `3` nobody I will meet again, `0` not sure | asks again only when the voice comes in two more meetings | A guest. / Not sure. Asked again only if the voice comes back twice. |
| `4` several people | each line gets a name only by its own sound | Several people: each line is named by its own sound. |
| `5` not speech | not asked again; the text stays | Not speech. Not asked again. |
| `←` | after `2`: takes back only the `2`. Else: takes back the last answer | Taken back: 48 lines in 3 meetings have no name again. |

`3` is offered only for a voice without a name, or after `2`. In a random check `0`, `4` and `5` change nothing: "Not counted: it could not be told." A person keeps their letter.

The numbers in a sentence are the lines that really changed, so they come when all meetings are written, after some seconds; until then: "This voice is Carol now. The meetings follow…" When a name could no longer be told somewhere, it adds "3 lines lost their name." The next question does not wait for that; its answer does.

**What "no" mends.** The voice leaves the wrong name and is learnt under the right one. Then every meeting, earlier ones too, is named again: a voice that matched the wrong person now matches the right one, or loses its name and is asked about. Where the wrong name came from a voice somebody once named by mistake, the two people sound alike to the program, and it can tell neither. So the next question is about that voice, and one answer mends it. Without a sample to play, the page names the meeting to look in instead. In a random check the "no" is about the line; it moves the whole voice only when the line sounds like the rest of that voice, else the page says "Only this line is Dan; the rest stays Bob." Such a line without a new name counts as wrong and keeps the old one: "Counted as wrong. Say who it is to change the line." In an area with `learnVoices: false` an answer names that meeting only and teaches nothing: "Private teaches no voices, so only this meeting changed."

**The two numbers** stand on top, over all areas.

- *Lines of others that carry a name:* of all lines in finished meetings but the person's own. Rounded down, so 100% means all.
- *Names given by itself:* of the last 100 random checks that could be told. "none checked yet" before the first. When a meeting is transcribed, before anybody knows whether its names will be right, at most two of its lines are drawn; a check then takes one by chance, a line of a long meeting as much more often as that meeting has more lines. It is asked about only while it carries a name given by itself: the number speaks of the names nobody has confirmed. A check leaves the number again when it is taken back, when its meeting is deleted, or when the person it named is forgotten. Limit: lines under 1.5 or over 20 seconds are never drawn, so the number says nothing of them.

**Undo** takes back the last answer, also after a restart, once. Back go the answer, the voice print of both people, the names in every meeting, and with them the copies in the areas' folders. The same question then stands there again. The sample stays.

| Meanwhile | Undo |
|---|---|
| that meeting was deleted | still takes back what the answer taught, so the other meetings follow; "That meeting is deleted." |
| that meeting was moved to an area that teaches nothing | nothing is learnt back from it |
| its voice was named again, or somebody was renamed, merged or forgotten, or `learn` ran | "Nothing to take back": the later change stands |

**Nothing worth asking.** A voice is worth a question when a name would reach ten lines, or half a percent of all lines of others if that is less, or when the voice was heard in two meetings. "Is it Dan too?" always is. When nothing is left, every line without a name stands there by its reason:

> **Nothing worth asking**
>
> What is left would hardly move the numbers. 164 lines have no name:
> 96 guests · 40 several people · 19 no sample to play · 9 spoke too little
>
> You can name them in their meeting.

The other reasons are "not sure" and "not speech".

Before the first meeting: "Nothing to ask yet." After a start, for some seconds: "Looking through the meetings: 120 of 500."

When the voice changed while the question stood there, or the disk is full, the answer is refused with that reason and nothing changes. When the disk fills after the answer was kept, the page says "Saved. The meetings follow when the disk has room."

Answers given before this queue stay valid: they name their lines as before. A voice is not asked about again when such an answer named it, or said "several people"; any other says something of its line alone, which is then neither played nor drawn. They do not count in the second number, because their lines were not drawn by chance.

### Settings

```
Languages     [x] Polish  [x] English  [ ] Russian  [ ] Spanish
Areas         Work      ~/notes/work            [Save]
              Private   no folder               [Save]   teaches no voices
              [name] [folder] [x] learn voices  [Add an area]
Names to be spelled right, one in a line        [Save]
              # Names and terms to be spelled right, one per line.
              Stenographer
[Open config.json]
```

- The window writes only what was changed. Every other key, also one it does not know, stays as it was, and so do the comments in the list of names. Only the spacing of `config.json` may change.
- Each button saves its own part, Enter in an area's folder too. [Take out] stands under an area that can go, without a question; else "Stays: it has meetings".
- A language it has no word for stands there by its code. The last language and the last area cannot be taken out.
- A folder has to exist: "There is no folder ~/notse." It begins with `/` or `~`. An empty one means no copies. The app then brings the copies over.
- An area can be taken out while it has no meetings and no call program names it. It then leaves the list on the left too. The window says why one cannot go: "it has meetings", "Microsoft Teams records into it", "it is the last area". A new area's name may not differ from another's only in case. A name does not change here, and `learnVoices` is chosen when it is added; both, and all other keys, are changed in the file.
- Saved in an editor since the window read it: "config.json was changed elsewhere. This is how it stands now." Nothing is written, and the new values are shown.
- Wrong or unreadable: the window says what is wrong and offers only [Open config.json]. The list of names can still be changed.
- Limit: an editor that still shows the old text can write over the window's change, as over any other.

### Record, stop, finish the setup

On the left, under the app's state:

| The app | What stands there |
|---|---|
| not set up | Not set up yet: nothing is recorded. [Finish setting up…] opens the app's sheet, as the menu does |
| waits, or is paused | [Record now], then the area |
| records by hand | Recording by hand since 14:00 [Stop] |
| records a call | Recording since 14:00, until the call ends. "Do not record this meeting" is in the menu |
| the microphone is refused | The microphone is not allowed: System Settings → Privacy & Security |
| does not run | The app does not run: nothing is recorded. Run stenographer up. No button |
| runs, but this page was opened with `ui` | Its state, and "Record from the menu or the app's window." No button |

What the app cannot do it says, and the page shows it: "already recording", "not set up yet: nothing is recorded", "the sheet is open". When it gives no answer in five seconds: "The app does not answer. Its state shows whether it did it." Without the app all else in the window works: reading, answers, undo and settings.

## The command

`up` leaves it at `~/.oma/stenographer/program/stenographer` and prints how to link it.

`check` and `up` are those of the installed version, with their lines and exit codes, and answer also when Node is gone. This `up` needs no release: it brings what is missing, such as a model, mends the command, the settings and the launchd job, and starts an app that does not run. It brings no newer version. `check`, the menu and the meetings say "run stenographer up"; `check` writes its whole path.

```
import <file> [--area <area>] [--title "<title>"]
process <folder>                     /…/Private/2026.10.28 12.34 - Meeting
                                     It waits for the app. | The app does not run: it waits until then.
name <folder> "<speaker now>" "<name>"   3 meetings named again
absent <folder> "<name>"             1 meetings named again
delete <folder>                      deleted
move <folder> <area>                 moved | already there
list                                 done         /…/Work/2026.11.05 14.00 - Sprint review
                                     failed       /…/Work/2026.11.04 09.00 - Meeting  (<why>)
person rename "<name>" "<new name>"  renamed: 4 samples, 3 meetings named again   (merged: …)
person forget "<name>"               forgotten: 4 samples, 3 meetings named again
learn                                5 people from 41 labelled samples; 7 meetings named again
                                     (when some have no sound, the line ends: ; 10 samples without sound left out)
tidy                                 3 recordings removed
ui [--port <port>]                   http://127.0.0.1:4741  (Ctrl-C ends it; data: /…/data/meetings)
busy                                 nothing, or why the app must not be stopped now
check                                one line for each thing, as below
up                                   brings what is missing: a model, the command, the settings
version                              0.1.0
```

- Only the app transcribes: `import` and `process` hand it the meeting. `import` takes what ffmpeg reads and leaves the file alone. The date comes from its name (`2026-10-28 12-34-06`), else its age.
- `learn` makes the prints of the answered samples anew.
- Failure: `stenographer: <what and why>`, 1. Unknown words: the help, 2. `process` on a finished meeting changes nothing. A meeting deleted or moved while it waits is no failure: the app shows no error, and finds a moved one again.

## up, check, off

On another system: "Stenographer runs on macOS for now.", 2.

**`up`** does the slow work while the old app runs. It starts from any folder.

It takes the ready app that lies beside it, and builds one only in a working copy without it. From a release every file of the installed app is then the one of `SHA256SUMS`: an app that differs, also one built from the same sources, gives way to the release's, and the same files restart nothing. A working copy compares the sources, so it does not build over a release's app made from the same ones. Before it changes anything it holds every file of the release against the list `SHA256SUMS` in it, and the app's signature against the identifier `oma.stenographer`. Both show a release that is damaged or mixed from two. Neither shows who made it: only the archive's own SHA-256, taken from where the person trusts it, does.

It takes a folder that is new, empty or bears its mark. Empty folders and whatever lies in `cache/` do not count, because a program that sets up computers unpacks the release there first and may write beside it. Else: "… holds other things, and Stenographer keeps its folder to itself." What it downloads has a fixed revision, and a file takes its place only with the expected SHA-256: else "… is not the file Stenographer expects." Every Python package is pinned with its hashes. A download that was cut off is finished by the next `up`. It leaves the folder readable by the account alone. Its lines:

```
model: silero_vad.onnx
For you: the speaker model is not here. Accept its terms at https://huggingface.co/pyannote/speaker-diarization-community-1,
sign in once (uvx --managed-python --from huggingface_hub hf auth login), then run up again. Until then recordings wait; none is lost.
settings: /…/config/config.json
Stenographer is running.
To type "stenographer": ln -s /…/program/stenographer <a folder of your PATH>
For you: click its icon in the menu bar and choose "Finish setting up…". Until then nothing is recorded.
```

It ends with 0 (also "Stenographer is up to date."), or:

- 1: "Stenographer stands in /…/other already, and a Mac runs one. Take that one off first, or update it there; nothing was changed." It says so when the launchd job names another folder whose app is there or runs, before it asks anything else.
- 75: "Stenographer is left as it is: a meeting is being recorded. Run up again later." It gives the true reason, and does not wait by itself. App, program, command and launchd job are then as they were; models, Python and missing settings may have come.
- 1: "Icon.svg has no drawing named paused; nothing was changed."
- 1: "Stenographer needs, and does not find: ffmpeg. Install that and run up again." It needs uv, ffmpeg and Node 22.18, and only to build also Apple's command line tools.
- 1, each with nothing changed: "This release is not whole: Stenographer.app/Contents/MacOS/Stenographer is not the file it was made with. Fetch it again." / "Stenographer.app is not signed as oma.stenographer." / "This release came through a browser, and macOS would not start its app. Fetch it with curl, as the README says." / "Stenographer needs macOS 14.4 or later."
- 1: "Stenographer is NOT updated: the new app does not run, the old one was started again." The window's page has to answer too; when another program has its port, `up` says so and the update stays.
- 1: "Stenographer does NOT run, nothing is recorded: see /…/app.log, then run up again."

**`check`** ends with 0 when all works, 1 when something is broken (FAIL), 3 when only the person's step is missing (YOU): A download that was cut off stands there as `FAIL  models: not all here: Whisper; run /…/program/stenographer up, which finishes it`.

```
ok    command
ok    settings
ok    app built
ok    app running
YOU   microphone: System Settings → Privacy & Security → Microphone: turn on Stenographer
note  system audio: macOS does not tell; if the others are missing from a text, look in Privacy & Security
note  accessibility: not allowed, so every meeting is called "Meeting"
ok    models
ok    speaker model
FAIL  failed meetings: 1; see them in the window and try again
ok    window page
```

`up` leaves `up`, `check` and `off` in `program/current/`, so the unpacked release may be deleted.

A Node that has moved stops none of the three: they take the one that `up` wrote down only while it can be run, else the one on the PATH. Without any, `check` says "FAIL  node: not found; install Node 22.18, then run stenographer up", and `off` ends with 1: "Stenographer is left as it is: without Node it cannot be found out whether it records. Install Node 22.18 and run off again."

**`off`** removes only where the mark of `up` lies, and leaves the launchd job of another folder alone: "Stenographer is off. Kept: …/config, …/data (your meetings), …/cache (models and logs)." `off --all` deletes, stops and changes nothing: what was running keeps running, what was off stays off. It says what `off --all --yes` would delete for good (how many meetings, how many people's voice prints, the settings, the models and logs) and ends with 1. `off --all --yes` deletes these too. The areas' copies stay. Busy: 75.

## A release

`https://github.com/krzysztofdudek/Stenographer/releases/tag/v0.1.0` holds two files: `stenographer-0.1.0-macos-arm64.tar.gz` and the same name with `.sha256`. The archive is one folder with `Stenographer.app`, the command, the speech program, `up`, `check`, `off`, the plugin, the licences and `SHA256SUMS`. The models are not in it: `up` fetches them, as from a working copy.

```
v=0.1.0; at=https://github.com/krzysztofdudek/Stenographer/releases/download/v$v
curl -fLO "$at/stenographer-$v-macos-arm64.tar.gz" -O "$at/stenographer-$v-macos-arm64.tar.gz.sha256" &&
shasum -a 256 -c stenographer-$v-macos-arm64.tar.gz.sha256 &&
tar -xzf stenographer-$v-macos-arm64.tar.gz && stenographer-$v/up
```

A program that pins a release keeps the tag and the SHA-256 itself. A published release is never changed; a mistake in it gets the next number.

**What macOS does with it.** The app is signed by its identifier alone, with no certificate, and Apple has not checked it. macOS 27.2 refuses such an app in its own check (`spctl`: rejected). That check is asked about files with the mark of a download. `curl` sets none, so an app that came by the lines above starts: seen on macOS 27.0.1, under launchd and without a warning. It then asks for the microphone, the system audio and Accessibility as ever `(not tried yet)` from a release. A browser sets the mark. Opened then, macOS says "“Stenographer” Not Opened" and offers Move to Trash and Done; after Done, System Settings → Privacy & Security offers Open Anyway, which by Apple's page asks for the password and stands for about an hour. What follows it has not been seen. `up` never takes the mark off: it stops with the sentence above. With a certificate this changes, and macOS asks for the permissions once more.

The README and the text of the release say in one or two plain sentences, under "What macOS says the first time", what a person sees who opens the app for the first time without Apple's signature. They are written only after somebody has seen it, by both ways, on a Mac that never had Stenographer. Until then there stands `(not seen yet)`, and no release goes out.

**How one is made.** On a Mac with Apple silicon, by one command in two halves, with a person in between:

```
$ ./release 0.1.0
commit 1b5433c is on main, and its tests on Linux are green
tests on macOS and the law: green
up, check and off work from the archive in a made-up home
draft    https://github.com/krzysztofdudek/Stenographer/releases   (only who may write there sees it)
sha256   <64 signs>
Install from this draft on a Mac: gh release download v0.1.0 -R krzysztofdudek/Stenographer
Then: ./release 0.1.0 --publish <64 signs>

$ ./release 0.1.0 --publish <64 signs>
the draft holds that archive
v0.1.0 is public, at commit 1b5433c
```

- The first half builds in a fresh clone of the commit, so nothing that lies around gets in, and lays the draft with its commit named. A draft of the same number is replaced, and it says so.
- The second half builds nothing. It fetches the archive of the draft, compares it with the sum that was typed, writes the text, and makes that very draft public with its tag on that commit. The text is the part 0.1.0 of `CHANGELOG.md` and the README's "What macOS says the first time", from the newest `main`; where the README says "with the lines above", that text says "with the download lines of the README".
- The first refuses, with 1 and the reason: files that are not committed; a commit that is not the newest of `main`; Linux tests that are red, missing or still running; a number that differs from `package.json` or from the top part of `CHANGELOG.md`; a number that is out already. The second: no draft; another sum; a commit that is no longer in `main`; "What macOS says the first time" is still `(not seen yet)`.
- The compiler does not promise the same bytes twice, so a second build is another archive, and needs another trial.
- **It does not show** launchd starting the app, macOS's questions or real sound. That is what the person between the halves sees.

**`CHANGELOG.md`** says what differs between releases, for whoever updates. A release where new files alone are not enough has the part "### For the agent that updates" with Why, Do, Only when, Restarts and Check. Others do not have it. The skill `changelog` holds its form.

## The plugin for agents

One skill, [SKILL.md](../plugin/skills/stenographer/SKILL.md), which stands there already and reaches nobody until the files below are there. It says when to use it, where the texts lie, how to read them, what an agent may do by itself and what stays with the person.

| Program | Reads | The person types |
|---|---|---|
| Claude Code | `.claude-plugin/marketplace.json`, `plugin/.claude-plugin/plugin.json` | `claude plugin marketplace add krzysztofdudek/Stenographer`, `claude plugin install stenographer@stenographer-marketplace` |
| Codex | the same marketplace, `plugin/plugin.json` | `codex plugin marketplace add krzysztofdudek/Stenographer`, `codex plugin add stenographer@stenographer-marketplace` |
| GitHub Copilot | as Codex | `copilot plugin marketplace add krzysztofdudek/Stenographer`, `copilot plugin install stenographer@stenographer-marketplace` |
| Cursor | `.cursor-plugin/marketplace.json`, `plugin/plugin.json` | Customize → From GitHub Repository `(not tried yet)` |
| Antigravity | `plugin/plugin.json` | `agy plugin install <the folder plugin of a release>` `(not tried yet)` |

- **It starts nothing.** No hook, no server: so Codex asks for no trust, and no session gets slower. Where Stenographer does not stand it says nothing. Only the one line that each program lists of every skill stays, and that line says where it holds.
- **What an agent reads goes to its model.** Stenographer itself still sends nothing (R2). The skill says so, has the agent open only what the question needs, and keeps the areas apart. The README says it beside the plugin.
- A fault goes to the conversation that leads Stenographer, or to a public issue after the person's yes to its exact text.

## Set up by a program

- Everything lies in `~/.oma/stenographer/`, but for the launchd job, the shared caches of Hugging Face and `uv`, and the copies in the areas' folders. The release may be unpacked into `cache/` there. Not into `program/`: that belongs to `up`, which keeps the old version until the new one runs.
- Run `up` of the release. 0: done. 75: a meeting is being recorded or written down and what runs was not touched, so say "waits" and run it again later. 1: its last line is the reason.
- Then `stenographer check`: 0 when it works; else each `FAIL` line says what is broken, and each `YOU` line, one sentence, what only the person can do.
- No password goes on a command line: the person signs in to Hugging Face by themselves.
- `off` takes it away again. The settings and meetings stay.

## Settings

`~/.oma/stenographer/config/config.json`. The first `up` writes only `you` and `areas`, and `languages` when the computer's own language is one of the four and not the first: it goes first. A missing key means its default, so new defaults arrive.

| Key | Default | Meaning |
|---|---|---|
| `you` | `"Me"` | the person's name; a change goes into all texts |
| `languages` | `["en", "pl", "ru", "es"]` | what may be spoken |
| `port` | `4741` | of the page |
| `recordCalls` | `true` | `false`: only by hand |
| `callPrograms` | Microsoft Teams, Work | `name`, `bundleIds` (beginnings), `area`, `titlePatterns` (the first group is the title), `ignoreTitles` (`^Meeting in `, a channel) |
| `areas` | Work, Private | `name`, `folder` or `null`, `learnVoices`; `false`, as in Private, teaches nothing, not even the person's own voice |

An area's name is its folder's: none that is empty, begins with a dot or holds `/` or `:`. A file that cannot be read, or that is missing after there was one (the setup is done, or there is a meeting), is wrong: nothing is done by the defaults then, and no new one is made in its place; `{}` gives the defaults. A wrong value counts like an unreadable file: the menu and `check` say what is wrong, a running app keeps what it read last, and one that starts so records only by hand.

## A made-up day

For tests, and for whoever explores: the real program in a world of invented people. It touches neither an installed Stenographer nor macOS permissions.

```
$ node sim/main.ts demo week
Real: disk. Simulated: clock, sound, titles, permissions, speech, notice, queue. World: week, seed 1, first day 2031-03-10.
open at http://127.0.0.1:4780   journal in /…/journal.json
$ node sim/main.ts do 4780 call begins
Recording since 09:00
$ node sim/main.ts do 4780 say Bob "Can we talk about the date?"
$ node sim/main.ts look 4780 menu
```

- **Worlds:** `empty`, `new` (not set up), `week` (a week of meetings: a voice in three of them without a name, somebody taken for another because of one wrong name given by hand, an area that teaches nothing, and drawn lines).
- **Moves:** `call begins|ends`, `title "…"`, `say <who> "…" [--lang pl] [--unsure]`, `device changes`, `disk full|free`, `speech fails|works|missing`, `refuse|allow <permission>`, `hold|release <operation>`, `app dies|starts`, `pass <time>`, `choose "<menu item>"`, `press "<control>"`, `type "<text>"`, `key "<key>"`, `edit settings|glossary "<text>"` (somebody saves the file in an editor), `folder "<path>"` (somebody makes one), `run <words of the command>`, `end`.
- **`look`** `menu`, `window`, `notices` or `files` prints it as text. No screen is needed; `--show` puts menu and window on one. The menu needs a Mac.

Only the live trial shows real sound and devices, macOS's own questions, Teams' real titles, what the models make of real people, login, sleep and `up`.

## Later

A certificate for the app; files of other programs; the change-over from an earlier program; other systems.
