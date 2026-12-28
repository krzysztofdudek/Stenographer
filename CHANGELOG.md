# Changelog

## Unreleased

First release. It is an early version: recording live sound has not been tried yet.

### Added

- Stenographer records a Microsoft Teams call when it begins, or any talk when you choose **Record now**. It writes the text on your Mac, in Polish, English, Russian or Spanish.
- Every line has a time and a speaker. When you correct a name, Stenographer learns the voice and corrects your other meetings.
- The text goes into a folder of your choice for each area. The recording is deleted when the text is ready.
- You can install it from a ready app, without Apple's command line tools. It needs a Mac with Apple silicon, macOS 14.4, Node 22.18, `uv` and `ffmpeg`.
- `stenographer check` says what works and what is left for you to do.
- A plugin for Claude Code, Codex, GitHub Copilot, Cursor and Antigravity lets your agent find what was said in a meeting. What the agent reads goes to its model.
