# Changelog

## Unreleased

### Fixed

- Deleting a meeting that waits for its transcription, or moving it to another area, no longer shows "Error: transcription failed" on the menu bar icon.

## 0.1.1 (2026-12-29)

### Fixed

- The list of names to be spelled right no longer stands in a text in the place of what was said. Such a part is read again without the list.
- Clear English with an accent is no longer marked `[unclear: …]` only because of the accent.
- A transcription no longer takes more and more memory. It took at most 5.5 GB for 30 minutes of speech.
- `up` from a release no longer keeps an app you built yourself from the same source and calls it up to date. It now puts in the release's app.
- A sample without sound no longer stops `learn`, which now says how many it left out. Stenographer asks no question by such a sample, and a line that begins just before the next part of a recording is cut from the right part.

## 0.1.0 (2026-12-28)

First release. It is an early version: one recording started by hand has worked with real sound. Not tried yet: a Teams call that starts recording by itself, the titles of real Teams windows, a change of audio device or sleep during a meeting, and an area's folder with real meetings.

### Added

- Stenographer records a Microsoft Teams call when it begins, or any talk when you choose **Record now**. It writes the text on your Mac, in Polish, English, Russian or Spanish.
- When you change language while you speak, each part is written in its own language. A part shorter than two seconds is missed, and without a pause a word at the change can get lost.
- Every line has a time and a speaker. When you correct a name, Stenographer learns the voice and corrects your other meetings.
- The text goes into a folder of your choice for each area. The recording is deleted when the text is ready.
- Each line of `Transcript.jsonl` carries the id of its meeting, so a program can recognise a meeting after you rename or move it.
- You can install it from a ready app, without Apple's command line tools. It needs a Mac with Apple silicon, macOS 14.4, Node 22.18, `uv` and `ffmpeg`.
- `stenographer check` says what works and what is left for you to do.
- A plugin for Claude Code, Codex, GitHub Copilot, Cursor and Antigravity lets your agent find what was said in a meeting. What the agent reads goes to its model.
