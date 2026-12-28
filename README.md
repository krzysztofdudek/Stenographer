# Stenographer

Stenographer records your meetings and writes them down on your own Mac.

**This is an early version. One recording started by hand has worked with real sound: the microphone and the Mac's sound on two tracks.** Not tried yet: a Teams call that starts recording by itself, the titles of real Teams windows, a change of audio device or sleep during a meeting, and an area's folder with real meetings.

## What it does

- Records a Microsoft Teams call when it begins. Your microphone is one track, the others are another.
- Records any other talk when you choose **Record now**.
- Writes a text with a time and a speaker on every line, in Polish, English, Russian or Spanish.
- Learns voices from the names you correct.
- Copies the text into a folder of your choice.
- Deletes the recording once the text is ready. It keeps short voice samples, up to five for each of the others and at most two lines of each meeting.

## What it does not do

- It writes no summaries and no task lists.
- It sends no sound and no text anywhere. The models run on your Mac.
- It does not correct words. You can correct who spoke.

## Tell the others

The others in a talk have to be told that it is recorded. In many places the law also asks for their consent. That is yours to do, every time.

Muting yourself in a call does not mute this recording.

## What it needs

- A Mac with Apple silicon and macOS 14.4 or later.
- Node 22.18 or later, `uv` and `ffmpeg`. A release needs none of Apple's developer tools. To build from a working copy you also need Apple's command line tools.
- A Hugging Face account that accepted the terms of [pyannote/speaker-diarization-community-1](https://huggingface.co/pyannote/speaker-diarization-community-1). Sign in once with `uvx --managed-python --from huggingface_hub hf auth login`.
- Disk space: the Whisper model takes 4.2 GB, and the Python packages 1.5 GB.

## Install from a release

No release is out yet. Once 0.1.0 is, these lines install it:

```
v=0.1.0; at=https://github.com/krzysztofdudek/Stenographer/releases/download/v$v
curl -fLO "$at/stenographer-$v-macos-arm64.tar.gz" -O "$at/stenographer-$v-macos-arm64.tar.gz.sha256" &&
shasum -a 256 -c stenographer-$v-macos-arm64.tar.gz.sha256 &&
tar -xzf stenographer-$v-macos-arm64.tar.gz && stenographer-$v/up
```

The models are not in the archive. `up` downloads them. After it you may delete the unpacked folder. `stenographer check` says what works, and `stenographer up` brings what is missing. To update, run the `up` of a newer release.

Download it with `curl`, as above. A browser marks what it saves, and `up` then stops without changing anything.

## What macOS says the first time

Installed with the lines above on macOS 27.0.1, Stenographer started without a warning from macOS. `up` refuses a copy that carries a browser's mark, and when such an app is opened by hand, macOS says "“Stenographer” Not Opened", because Apple could not verify that it is free of malware. To open it all the same, press Done, then choose Open Anyway in System Settings → Privacy & Security, [as Apple describes](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac); `up` still refuses that copy, so download it with `curl`. Nobody has yet seen what happens after Open Anyway, or which permissions macOS asks for after an installation from a release.

## Install from a working copy

```
./up       build it, fetch the models, start it
./check    one line for each thing, with what to do
./off      stop it; your meetings, settings and models stay
./off --all    say what would be deleted too; with --yes, delete it for good
```

Run `./up` again to update. It waits for you while a meeting is being recorded: it stops and tells you to run it later.

## A plugin for your agent

The plugin lets your agent find what was said in a meeting. It holds one skill. It starts no program and no server. **What your agent reads goes to its model**, so a meeting you ask about leaves your Mac that way.

| Agent program | What you do |
|---|---|
| Claude Code | `claude plugin marketplace add krzysztofdudek/Stenographer`, then `claude plugin install stenographer@stenographer-marketplace` |
| Codex | `codex plugin marketplace add krzysztofdudek/Stenographer`, then `codex plugin add stenographer@stenographer-marketplace` |
| GitHub Copilot | `copilot plugin marketplace add krzysztofdudek/Stenographer`, then `copilot plugin install stenographer@stenographer-marketplace` |
| Cursor | Customize → From GitHub Repository. Not tried yet. |
| Antigravity | `agy plugin install <the folder plugin of a release>`. Not tried yet. |

## The first start

1. Click the icon in the menu bar and choose **Finish setting up…**.
2. Read the note about telling the others and press **I understand, continue**.
3. macOS asks for the microphone, the system audio and Accessibility. Accessibility gives the meeting its title.

Nothing is recorded before this. A file you import is transcribed even before it.

## The window

Choose **Meetings…** in the menu. The window has your meetings, the people, a queue of questions about voices, and the settings. Click a name in a meeting to correct it.

The same page is at `http://127.0.0.1:4741`, for this computer only.

## Settings

The window sets the languages, the areas and their folders, and names that have to be spelled right. Everything else is in `~/.oma/stenographer/config/config.json`.

| Key | Default | What it is |
|---|---|---|
| `you` | `"Me"` | your name in the texts |
| `languages` | `["en", "pl", "ru", "es"]` | what may be spoken; the first `./up` puts your Mac's language first when it is one of these |
| `port` | `4741` | where the page is |
| `recordCalls` | `true` | `false`: record only when you say |
| `callPrograms` | Microsoft Teams | which programs make a call |
| `areas` | Work, Private | each with a folder and whether it learns voices |

## Where things lie

Only your account can read them. Everything is in `~/.oma/stenographer`, plus one file, `~/Library/LaunchAgents/oma.stenographer.plist`, which starts the app when you log in.

- `data`: your meetings and what was learnt about voices.
- `config`: your settings.
- `cache`: the models, the Python packages and the logs. Whisper lies in the Hugging Face cache, and `uv` keeps its own cache.

To delete one meeting, use **Delete…** in the window. To delete a person's voice, use **Forget this person…**. A copy in an area's folder goes with the meeting it belongs to. `./off --all --yes` deletes all meetings, voices, settings and models. It leaves the copies.

## Command line

`~/.oma/stenographer/program/stenographer` imports an older recording. It also names, moves and deletes meetings. `up` prints how to put it on your PATH.

```
stenographer import talk.m4a --area Work --title "Planning"
stenographer list
```

## Limits

- It runs on macOS with Apple silicon only.
- In a talk in one room, everything the microphone hears counts as you.
- When you change language in the middle of speaking, each part is written in its own language. A part shorter than two seconds is missed, and without a pause a word at the change can get lost.
- A strong accent can be taken for another language.
- The rules for the language were measured on made-up speech only.
- The title patterns know Teams in English.
- Another program on your Mac can pretend to be Stenographer and may then use the microphone and other permissions you gave to Stenographer.

## Models and other parts

The speaker model is [pyannote speaker-diarization-community-1](https://huggingface.co/pyannote/speaker-diarization-community-1), licensed under CC BY 4.0. You accept its terms on Hugging Face before the download. [THIRD-PARTY.md](THIRD-PARTY.md) lists everything that is shipped or downloaded, with its source, revision and licence.

The code is under the [MIT licence](LICENSE).

## A made-up day, for agents

`node sim/main.ts demo week` runs the real program with invented people and a clock that moves only when you say. It touches no installed Stenographer and no macOS permission. `node sim/main.ts help` lists the moves. The design is in [docs/design.md](docs/design.md).
