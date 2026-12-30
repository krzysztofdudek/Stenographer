# Stenographer: architecture

What a person sees: [design.md](design.md). `(not built yet)` marks what has no code.

**The shape** is a hexagon with ports.

Three programs share one folder. The **app** (Swift) records (macOS gives it the permissions) and depends on no other. The **command** (TypeScript, run by Node as it is) does the rest and serves the page. The **speech** program (Python) ends with its work and frees its memory.

Command **areas**: `voices` (prints, samples, answers, who an utterance is), `meetings` (states, text, copies; uses voices), `people` (People and Ears; uses both). `src/shared/` is no area: it holds ports, their adapters and `domain/` (`fault.ts`, settings), and uses none.

## Types

`may use` is complete. Swift folders are modules in `Package.swift`.

| Type | Files | What, and why apart | May use |
|---|---|---|---|
| `domain` | `src/*/domain/` | what the product decides; pure | domain, offers |
| `offers` | `src/*/offers.ts` | all other areas see | domain, port, use-case |
| `port` | `src/*/ports/*.ts` | one thing needed from outside | domain, port, offers |
| `use-case` | `src/*/use-cases/` | one action; gives a result or a named refusal | domain, port, use-case, offers |
| `screen-state` | `src/*/screens/*.state.ts` | a screen's content, as data | domain, screen-state, offers |
| `page` | `src/page/` | draws it, decides nothing | page |
| `adapter` | `src/*/adapters/<port>/` | the real side of one port | domain, port, adapter |
| `adapter-of-time-and-chance` | `src/shared/adapters/{clock,ids}/` | alone asks time or chance | port |
| `composition` | `src/app.ts` | `makeApp(ports)`; shipped and simulated | domain, port, use-case, screen-state, offers |
| `door` | `src/doors/` | `words.ts`, `http.ts`; catches faults | composition, screen-state, page, door |
| `program` | `src/main.ts` | hands real sides to the composition | composition, door, adapter, adapter-of-time-and-chance, package |
| `package` | `package.json` | the version, which only the program reads here | – |
| `app-rules` | `app/rules/` | what to record and show; pure | app-rules |
| `app-port` | `app/ports/` | clock, sound, titles, permissions, files, commands, desk | app-rules, app-port |
| `app-shell` | `app/shell/` | menu, window, icon | app-rules, app-port, app-shell |
| `drawing` | `app/drawing/` | `Icon.svg`, the only drawing of the app; apart, because no code changes with it | – |
| `app-mac` | `app/mac/` | real sides; alone opens the microphone | app-rules, app-port, app-mac |
| `app-program` | `app/program/` | hands the real sides to the shell; `--test-window`, `--test-commands`. `capture/` in it is a program of its own, `stenographer-capture`, which only a developer builds | app-shell, app-port, app-mac |
| `speech-rules` | `speech/rules.py`, `phrases.json` | joins, cuts where the language changes, picks readings, drops made-up sentences; pure | speech-rules |
| `speech-models` | `speech/models.py` | Whisper, speaker split, prints | speech-rules |
| `speech-program` | `speech/main.py`, `requirements.txt` | joins the two | speech-rules, speech-models |
| `setup` | `up`, `check`, `off` | install, look, take away | program, builder |
| `builder` | `build` | makes the app from its source; apart, because `up` and `release` need the same app | – |
| `release` | `release` | lays a draft of a release, and makes it public; never installed | builder, test-tool |
| `workflow` | `.github/workflows/*.yml` | the tests on Linux; only reads | – |
| `plugin-door` | `{.claude-plugin,.cursor-plugin}/marketplace.json`, `plugin/plugin.json`, `plugin/.claude-plugin/plugin.json` | where each agent program finds the plugin | – |
| `agent-skill` | `plugin/skills/stenographer/SKILL.md` | the plugin's one skill | – |
| `simulated-side` | `sim/ports/<area>/<port>.ts` | the made-up side of a port | domain, port, simulated-side, pace |
| `simulated-mac` | `sim/app/` | made-up sides of `app-port` | app-rules, app-port, app-shell, simulated-mac |
| `pace` | `sim/pace.ts` | durations; holds halfway | – |
| `real-only` | `sim/real-only.ts` | makes and removes a world's folder and real ports | port, adapter |
| `world` | `sim/worlds/` | inhabitants and history | simulator |
| `simulator` | other `sim/*.ts` | opens and moves a world, plays the app, journals, checks | domain, port, composition, simulated-side, pace, simulator, real-only |
| `simulator-program` | `sim/main.ts` | starts one | door, simulator, world |
| `behaviour-test` | `test/behaviour/` | domain and program in a world | domain, screen-state, simulator, world, messages |
| `contract` | `test/contracts/` | what a port promises, on both sides | domain, port, simulated-side, pace, adapter, adapter-of-time-and-chance, driver, messages |
| `app-test` | `test/app/` | both `rules` with made-up input | app-rules, speech-rules, messages |
| `messages` | `test/messages/*.json` | agreement examples for both sides | – |
| `whole-test` | `test/smoke/` | what ships; `up`, `check`, `off` with made-up tools | driver, messages |
| `driver` | `test/driver/` | starts programs; may look again and again | driver |
| `test-tool` | `test/run.mjs` | the runner | – |
| `law-document` | this page, `.lawcheck/law.yaml` | must name the same | |

## Rules

"Inner" is domain, offers, port, use-case, screen-state, composition. The law: `.lawcheck/`.

- `nothing-from-outside` (inner, simulated-side, simulator, world, pace): no package, Node module or name of the machine (`process`, `fetch`, `console`, `window`). Else no world can run it.
- `time-and-chance-through-ports` (TypeScript but its adapter, `pace`, `driver`; app-rules, app-shell): no clock, timer, random number. `page`, which has no port, may set a timer. Else tests wait, or fail at midnight.
- `refusals-are-returned` (domain, use-case): only `fault(…)` is thrown, or a caught one again; every exception is a defect.
- `faults-reach-the-door` (inner, adapters): a `catch` throws again, hands the fault on or says why not. A swallowed fault loses a recording.
- `port-has-two-sides` (port, adapters, contract, real-only): real side, simulated side, contract; an always-real port only the first, `files` all. Else the world lies.
- `areas-apart` (areas and `shared`): another area only through `offers.ts`, in the one direction above; of `shared` only `ports/` and `domain/`.
- `app-does-not-know-the-simulator` (all that ships): no `isDemo`, no word of `sim/`. Else people run what no test ran.
- `nothing-leaves` (all that ships but `setup`): no `http(s)://` other than `127.0.0.1` and `localhost`, except in licences. The sound goes nowhere (R2).
- `drawing-only-draws` (drawing): only `Icon.svg`, with the six named drawings and what drawing tools commonly write: shapes, gradients, filters, styles, links to `#names` inside. No script, picture, text or handler, and nothing that points outside. The type goes without `nothing-leaves`, since the format names its namespace by a web address. Nothing opens that address: macOS 27.2 draws the file with and without it, and other programs ask for it.
- `app-keeps-to-its-files` (app-*): no string names `Transcript.`, `voices.json`, `labels.jsonl`, `samples/`: the command's.
- `no-packages` (src, setup): imports only `node:` and own files; `up` installs no npm.
- `speech-rules-import-nothing` (speech-rules): only standard modules without the machine, so tests need no model.
- `tests-never-wait` (tests but driver): in JavaScript no timer, sleep, deadline or clock.
- `tests-start-nothing` (behaviour-test): imports only the test runner and `node:assert`, reaches no machine.
- `invented-only` (sim, tests): no home path, mailbox, telephone number, outside host: no real people. `sim` reads no environment.
- `workflow-is-pinned` (workflow): each action by its whole commit, `contents: read` at the top, nothing that may write, no `pull_request_target`, no `${{ … }}` inside a command. A release goes out only when it says green.
- `doors-agree` (plugin-door): the marketplace's name, one name and description, the version of `package.json`, no hook, server or other key. An agent program with an old door goes on with an old skill, and nobody notices.
- `skill-keeps-its-words` (agent-skill): the head that all programs can read, at most 6,000 bytes, and "A fault of Stenographer itself" word for word.
- `without-apples-tools` (setup): starts no `git`, `python3`, `swift` or other name that on a Mac without Apple's command line tools only opens a window, and `uv venv` only with `--managed-python`: without it `uv` 0.11.8 tried every `python3` of the PATH. `up` breaks this in seven places, which step 7a mends; until then `node test/run.mjs --all` is red on them.
- `document-names-the-law` (law-document): every type and rule of the law stands here.

Also run `tsc`. Root files have no type.

**The law cannot see:** names built at run time; who opens the microphone; impure imports of `app-rules`; who reads `STENOGRAPHER_HOME`; shell uses beyond sourced or path-run scripts; a wrong reason in a `catch`; how much a contract tests; the clock's `wait`, which its contract does not promise, since a test of it would wait.

## Where things lie

Under `~/.oma/stenographer/`; `STENOGRAPHER_HOME`, read by the two `program` types alone, moves it. Outside: only `~/Library/LaunchAgents/oma.stenographer.plist`.

- **The person:** `config/config.json`, `config/glossary.txt`; `up` or the app makes a missing one while there was never a setup or a meeting; after that a missing or unreadable `config.json` is a wrong setting. The command writes what the window changes.
- **The app:** `data/status.json` every two seconds, `data/setup-done`, and in `data/meetings/<area>/<yyyy.MM.dd HH.mm - Title>/` the pieces (`Recording - microphone 001.caf`, `… - call 001.caf`) and `meeting.json` while its status is `recording`.
- **The command:** `meeting.json` from `recorded` on, both transcripts, the copies, `Recording.wav` of an import, `data/voices.json`, `data/voices/<meeting>.json` (its prints), `data/labels.jsonl` (answers), `data/samples/<meeting>/`, `data/lock`, `data/copies.json` (a hash of what was last written into each copy, noted before it is written, and the copies that wait for their folder). A transcription and a cut work in `data/work/<process>-…/`, removed when they end; `tidy` and the next transcription empty what a process that is gone left there.
- **`up`:** `program/`, `cache/models/`, `cache/python/<hash of requirements.txt>/` and the mark `.stenographer`, without which `off` removes nothing and `up` takes no folder that holds other things. Logs `cache/logs/`.
- **Rights:** the folder and what the app writes are for the account alone (0700, 0600); `up` mends an older installation.

**The signature** names only the app's identifier, so that a rebuilt app keeps the permissions, and a released one those of a built one. It follows that another program which signs itself with the same identifier may inherit them, until releases are signed with a certificate.

**`voices.json`** keeps for each person one share for each meeting, `{meeting, voice, print}`; the print is their plain mean. A correction moves the share to the right name. A deleted meeting leaves its shares; one moved to an area that teaches nothing takes them away. Forgetting takes the person's shares and samples, their name from answers and guesses, and their voice's prints from each `data/voices/<meeting>.json`. The person's own stand under `me`.

**New fields:**

- `voices.json`: `last`, the one answer that can be taken back, and at most one answer or undo in `pending`.
- `labels.jsonl`: `about` (`voice` or `line`; missing means `line`, as every older answer), `check: 'drawn'`, and the label `?guest`. No longer written, but read and kept: `badText`, `reviewed`, `check: 'random'`, `?far`.
- `meeting.json`: `checks`, at most two: `[{"line":"2.00-5.00","order":0.0031}]`.

```
"last": {"key":"<meeting>@2.00-5.00","at":"2031-03-10T09:00:00.000Z","meeting":"<id>","voice":"app:1",
  "asks":"check","guess":"Bob","label":"Dan","about":"voice",
  "before":{"answer":null,"manual":null,"absent":false,"share":null},
  "effect":{"meetings":2,"named":0,"renamed":14,"lost":3}}
"pending": [{"kind":"answer","answer":{<its line of labels.jsonl>}}]     or [{"kind":"undo","of":{<last>}}]
```

`before` is what stood there: the older answer to that line, the name in `manual`, whether the new person stood in `absent`, and the share of the voice with whose it was, `{"name":"Bob","share":{…}}`. `effect` is `null` until the pass has ended, and stays so when a stop cut the pass: the sentence then has no numbers.

## The queue of voices

**What it knows** is a summary of each finished meeting, held in the memory of the page server: for each voice of the others its print, its number of lines, those without a name, its samples; the drawn lines; `manual`, `absent`, area, `transcribed`. `meeting-store` gets `version(folder)`, another text when `meeting.json` or `Transcript.jsonl` changed. A question reads the transcripts and prints of those meetings only whose version is another, and of the one it shows. All are read once, after the start, while the page answers in between. Both numbers and the reasons in `left` are counted from the texts, so they move as the pass writes.

**What it works out** is pure (`src/people/domain/`), from the summaries, the library and the answers. The name of each voice is asked of `recognise` *now*, so the next question need not wait for the texts.

- **Reach** of a voice without a name: its lines and those of every other such voice whose print matches its print at `PERSON_MIN`. In an area that teaches nothing: its own lines. Most reach first, then the newer meeting.
- **Worth asking:** a reach of at least min(10, 0.5% of all lines of others), or two meetings in it. And a sample to play, and no answer about that voice. An older answer, without `about`, is about the voice only when `manual` has its label for that voice, or it is `?several`.
- **"Is it Dan too?":** for an answer about a voice with the guess Bob and the label Dan, every voice whose `manual` is Bob, that has no answer about it later than that one, and whose print matches Dan's at `PERSON_MIN` (0.7). Measured: a voice reaches 0.66 against the print of its own person in 95% of cases, and the best wrong person 0.65 at most. The lead over Bob is not asked for: Bob's print is the one that is spoiled. These come first of all. `2` and `0` write the label Bob.
- `?guest`, `?dont-know` and `?unknown` keep every voice in that voice's reach quiet, until two meetings with such a voice have a `transcribed` later than the answer.
- The sample played first is the good one whose own print is nearest to the print of its voice.

**Drawn lines.** When a transcription ends, before the sound goes, two different lines are drawn by `ids.below` from all *n* lines of the others of 1.5 to 20 seconds, named or not, clear or not. Each gets its sample, and stands in `checks` with `order` = −ln(*u*) · *k* / *n*, where *k* is how many were drawn (2, or fewer when there are fewer) and *u* is `(ids.below(1000000) + 1) / 1000000`. The check is the lowest `order` among the drawn lines that have no answer, a name given by itself now, and a sample. So a line stands for the *n*/*k* it was drawn from, and the plain share of right answers is the honest number; a test weighs a meeting of 10 lines against one of 300. The other kept samples would flatter: they are clear and long. The order is stored, so a restart asks the same check, unless a new meeting brought a lower one. It is due by counting answers, and meetings by `transcribed`, since the last answer with `check: 'drawn'`. Meetings from before have none.

**What "no" in a check moves.** The line's own print against the print of its voice: at `UTTERANCE_MIN` or more the answer is `about: 'voice'`, else, or without a print, `about: 'line'` `(not tried yet: a first value)`.

**Names** (`voices/domain/recognise.ts`) also mind the answers about voices: `?unknown` or `?guest` given against a name keeps that voice from that name; `?several` keeps it from any name as a whole, so that only the prints of its lines name them. When Meetings names a voice again, the answers about that voice take the new name.

**A sample without sound** (a WAV of 80 bytes or fewer) is no sample: none is written, the queue asks no question by it, and a cut takes the next piece that may hold the line.

**`learn`** takes the answers about voices, and the older ones that are about theirs by the rule above. An answer about a line teaches nothing: today it would hand the whole voice to whoever answered last.

### An answer, and its undo

One at a time: an answer or undo that comes while a pass runs waits for its end. One hold of `data/lock`, in this order:

1. Compare: the voice still has the name the question showed. Else refuse, and write nothing.
2. `voices.json`: the share placed under the new name (or with nobody: no name, or an area that teaches nothing), `last`, and the answer in `pending`.
3. `labels.jsonl`, then `manual` and `absent` in `meeting.json`.

The request ends here, with the next question. The pass, `relabelAll`, follows behind it: texts, names and copies, each meeting in its own hold. It counts with the function that writes the texts: lines that got a name, changed it, or lost it, and their meetings. At its end one write puts these into `effect` and empties `pending`.

Every other change by a person (a name, "was not there", move, delete, rename, forget, `learn`) first finishes what is pending; so do the start of `ui` and `tidy`. Finishing reads `pending` and does steps 2 and 3 again in one hold, which does no harm, then the pass. When the meeting has gone, step 3 writes nothing. Only a refusal in steps 1 and 2 refuses the answer; what fails later stays in `pending`, and while that cannot be finished the next answer is refused with the reason. A fault of the pass is shown by the next look of the page, never swallowed; tests await its end.

**Undo** compares `at` with `last` and does the same backwards: the share goes back to whom it was from (or to nobody), the earlier answer to that line returns or the line has none, `manual` and `absent` as before, `last` empty, the undo in `pending`, and the pass. The question it answered is the next one, when its meeting is still there. Texts and copies are never stored for it: they follow from prints and answers.

- Meeting gone: only the share and the pass.
- Its area teaches nothing now: no share is put back.
- `last` is emptied by a renaming, forgetting, `learn`, and by naming or "was not there" for that meeting. Forgetting has to: `last` may hold the person's print.

Gone from `src/`: the four modes, `skip`, `pending(mode)`, `nextReview`, `bad`, the counts `noise`, `who`, `check` and `bad`, batches of 30 and 100.

## The settings, written by three

- The port `settings` gets `configFile`, which `opener` opens, `texts()`, each file with a `version` (a hash of its content), and `saveConfig(text, version)`, `saveGlossary(text, version)`: `saved`, `changed` or `disk-full`. Under `data/lock`, read again, compared, written whole. An editor holds no lock, so one that saves in the milliseconds between is overwritten.
- `src/shared/domain/settings.ts` puts a change into the *text* of the file: parsed, only the named keys replaced, areas matched by name so that a key inside one stays, then judged by `readSettings`. What that refuses is not written. A missing key is written only when it was changed.
- The use cases stand in `meetings`, which has the areas. `copies` gets `there(areaFolder)`, since it alone knows what `~` is.
- The app writes these files only when they are missing, and sees a change within two seconds, as today.

## Two at once

- Only the app starts transcriptions, one at a time. `transcribing` at its start means cut off.
- A change by the command holds `data/lock` for one meeting or file, reads afresh, writes whole files. The lock names its process and its start time, and is void without it. A person's change exits 1 after 30 seconds; a finished transcription waits. The app never takes it.
- After the models a transcription reads `meeting.json` again. Folder gone: it writes nothing, 0. Else it uses the names and place of now, also for a failure.
- A run through all meetings reads prints and answers once, again only when changed, and lets the page answer in between.
- `voices.json` notes a renaming or forgetting until the last meeting has it. `tidy` finishes what was cut off, and names again where names no longer follow from prints and answers.
- When the text is ready: texts, prints, samples (cut by `meetings`, kept by `voices`), `done`; only then the sound goes. `tidy` takes what a crash left.
- `delete` and `move` are refused while `recording`, `move` also while `transcribing`.

## Agreements, with examples in `test/messages/`

**App → command:** `<node-path> program/current/src/main.ts <words>`.

- `process <folder> --owned`: 0 done, or nothing to do, also when the folder is not there any more (the meeting was deleted or moved since the app asked); 75 it waits (`waits` in `meeting.json` says for `models` or `settings`), and the app asks again when it starts, and when the settings or `cache/models/ready` change, which `up` writes after fetching a model; else failed. The command writes the third cut-off as `failed`. The app finds a meeting by `id`, and looks for `recorded` ones every 30 seconds.
- `ui --port <port> --owned`: 4 when the port is taken; asked again every five seconds.
- `--owned` ends with the app's end of its input, its models too.
- **`ui --owned` asks the app**, `test/messages/asks.json`: a line on its output, `{"n":1,"ask":"record","area":"Work"}`, `{"n":2,"ask":"stop"}` or `{"n":3,"ask":"setup"}`; the app answers on its input `{"n":1,"ok":true}` or `{"n":1,"refused":"<why>"}`. Lines that do not begin with `{` are for people. The app answers at once and opens the sheet of `setup` after that; while the sheet is open, another `setup` is refused with "the sheet is open". Without an answer in five seconds, by the clock port handed to the adapter, the ask ends as refused, and an answer that comes later is dropped. It alone decides: `record` needs the setup done, the microphone, an area of the settings and nothing being recorded; `stop` a recording by hand. A pipe, since a wish in a file could start a recording an hour later. When the page server ends, what it asked is dropped. An answer written to a page server that has just ended must not end the app (SIGPIPE).
- `tidy` every six hours and after a change of settings.

**`meeting.json`:** `id, started, ended, app, area, tracks {mic|app|mixed: [{file, at}]}, windows, status`; the command adds `title, attempts, waits, error, transcribed, utterances, speakers {name: voice}, manual {voice: name}, absent, copy, copyError, source`. A voice is `<track>:<number>`, `at` is seconds.

**`status.json`:** `updated, pid, recording, transcribing, queued, microphone, accessibility, paused, lastError, setupDone, page` (`starting`, `answers`, `port taken`), and only while paused `pausedUntil` (a time or `forever`), and only while a call that was refused still runs `leftAlone` (`[{program, lastHeard}]`), both of which the app reads at its start. While recording also `since` and `byHand`. An open menu stops it. `busy` reads it and asks launchd for the app; older than 6 seconds is busy.

**Settings:** `src/shared/domain/defaults.json` holds the defaults, also for the app; `test/messages/settings.json` right and wrong examples for both.

**Page → `http.ts`:** `GET /api/` `areas, status, meetings, people, meeting?id`, sound in ranges, which WebKit needs: `play?id&track&start&end, sample?clip, audio?key`. `POST /api/meeting/` `name {id, from, to}, absent {id, name}, move {id, area}, delete, retry, show {id, what}`; `person/rename {from, to}, forget {name}`. Refused: `{error}`, 400 or 404. Another `Host` or `Origin`: 403. Every answer carries `frame-ancestors 'none'`. There is no login and no secret, as for all these programs.

The queue and the window:

- `GET /api/ears`: `{looking: {read, all}|null, lines: {named, all}, checks: {right, told}, waiting, left: [{why, voices, lines}], said: {text, at}|null, writing, question|null, people}`. `why` in `left`: `little`, `guest`, `not sure`, `several`, `not speech`, `no sample`; each line without a name stands under one, and with `waiting` 0 they add up to all of them. `at` is there when it can be taken back; `writing` while the pass runs. `question`: `{key, asks: "who"|"check"|"too", why, guess, other, fit, title, started, samples, before, after, suggest, here}`. `other` is Dan in "Is it Dan too?". Asked again, it gives the same question. Example: `{"key":"<meeting>@2.00-5.00","asks":"too","guess":"Bob","label":"Dan"}` moves that voice to Dan.
- `POST /api/answer {key, asks, guess, label}` and `POST /api/undo {at}` give what `GET ears` gives. Refused: 400, and the page asks again.
- `GET /api/settings`: `{version, languages: [{code, name, on}], areas: [{name, folder, learns, takenBy}], glossary: {text, version}, wrong|null}`. `POST /api/settings {version, change}`, where `change` is one of `{languages}`, `{folder: {area, folder}}`, `{add: {name, folder, learnVoices}}`, `{remove}`; `POST /api/glossary {version, text}`; both give what `GET settings` gives, or 409 with `{error, now}` when the file is another. `POST /api/settings/open`.
- `POST /api/app {ask, area}`: `{ok: true}`, or 400 with the app's reason, and from a server that is not the app's with "Record from the menu or the app's window." `GET status` adds `asks`: whether this server is the app's own.
- `takenBy` is why an area cannot be taken out, else `null`. While `wrong` is not `null`, `languages` and `areas` are empty. `/api/glossary` takes any text as it is.

**The icon:** `app/drawing/Icon.svg` holds six drawings, each an `<svg id viewBox>` of its own inside the one `<svg>`: `app`, `idle`, `recording`, `transcribing`, `paused`, `failed`. The shell takes one out by its name and lets macOS draw it at any size: `NSImage` was seen to draw such a part, gradient and blur included. The five are templates: macOS takes their alpha and not their colour. `up` copies the file into the app and counts it among the sources that call for a new build; the new program writes the sizes 16 to 1024 of `app` (`--icon <folder>`), `iconutil` joins them for Finder and macOS's questions. When a name is missing or cannot be drawn, that step fails and nothing is swapped. Each drawing holds its own gradients and other `<defs>`: taken out alone it loses what stands beside it, and a shape turns black without a word. So `--icon` also fails on a `#name` that its drawing does not hold. The shell is handed the text of the file, as it is handed `defaults.json`.

**Release, `build`, `up`**:

- **The version** stands in `package.json` alone. `build` writes it into `Info.plist`, the plugin's files repeat it (`doors-agree`), and `version` prints it: `main.ts` reads the file and hands it to `words.ts`.
- **`build <folder>`** makes `<folder>/Stenographer.app`, drawing, icon, plist and signature included, from the source beside it. 1 with the reason, and no app, when it cannot. It is what `up` does today, moved. `build --hash` prints the hash of the sources, `package.json` and `build` itself now among them; `build` also writes it into the app as `source.sha256`. In a working copy `up` builds, and puts a new app in place, only when that hash is another. From a release it puts in the release's app whenever the installed one differs from it in any file (`.DS_Store` aside), the same sources or not.
- **The archive** is one folder `stenographer-<version>/`: `Stenographer.app`, `src`, `speech`, `package.json`, `up`, `check`, `off`, `plugin`, `.claude-plugin`, `.cursor-plugin`, `LICENSE`, `THIRD-PARTY.md`, and `SHA256SUMS` over all other files, in the form of `shasum -a 256`. A file beside them that the list does not name is no fault: whoever unpacks it may leave a note there. The README and the changelog stay out, since they may still change between draft and release. The `tar` has sorted names, one time (that of the commit), no owner and no extended attributes.
- **The ready app** is checked in this order: macOS, the mark `com.apple.quarantine`, `shasum -c`, `codesign --verify --strict -R '=identifier "oma.stenographer"'`. Then it takes the way of a built one: `other.app`, `busy`, the swap, back when it does not run.
- **Without Apple's tools** `/usr/bin/git` and `/usr/bin/python3` only open a window. So the swap runs in the Python that `up` made, by `uv venv --managed-python` (seen: without that word `uv` 0.11.8 tries each `python3` of the PATH; the line that signs in to Hugging Face says `uvx --managed-python` for the same reason), and the code of the voice print model comes as the archive of its commit: `hubconf.py` and `redimnet2/`, held against one SHA-256 over their sorted content, since GitHub does not promise the bytes of such an archive. A clone from before with that content stays.
- **A folder without the mark** is taken when no file but `.DS_Store` lies in it outside `cache/`.
- **One Mac, one job.** The launchd label is the same for every folder, so `up` first asks launchd for the program of the loaded job, and reads the folder out of the plist. Another one, whose app is there or whose job is loaded, ends it with 1. `off` compares the same way already.
- **`stenographer check` and `up`** are answered by the launcher that `up` writes, before Node, from `program/current/`. All other words go to `main.ts`; its help names both.
- **`up` in `program/current/`** knows by its own place that it is the installed one. It takes no app and copies no program: there `next` and `other.app` are not made, and nothing is swapped. Python, models, settings, `node-path`, launcher and job go the usual way. When the app does not run or the job changed, `busy` is asked and the app started.
- **The launcher and `node-path` belong to the swap:** written after `busy` has said yes, and put back with the old program. An older program has no `check` in it, so a launcher that came early would lead nowhere.

**`release`** calls `build`, packs, and has `test/smoke/release.test.ts` try the archive, whose path it hands over in `STENOGRAPHER_RELEASE`. That test unpacks it into an empty folder and there runs a first installation, an update with its swap, `check` and `off`, with a made-up home, `launchctl`, `uv` and downloads, and with the real `shasum`, `codesign` and app; the app only draws its icons (`--icon`), which shows nothing. First on its PATH stand a `git`, `swift`, `python3`, `xcrun` and `xcode-select` that fail and write down who called; at the end none was called. A call by its full path passes them, and `without-apples-tools` sees that one. Without the variable the test makes a small archive of its own with a made-up app, so it runs on every Mac like the others.

Each test and build of `release` runs behind `RELEASE_RUN` when that is set, a command typed before it, so that whoever releases can give the heavy work its turn on their computer.

`release` asks GitHub with `gh`: the result of the workflow `check` for the commit; the draft, with `--target <commit>`, so that the tag cannot land on a newer `main`; and, for `--publish`, its files and its commit back.

**`check.yml`,** on every pull request and on `main`, only reads: the types, `node test/run.mjs --all` with the law, `test:app`, on Linux, with Node 24, `ffmpeg` and `npm install --global lawcheck@0.2.0`.

**The plugin** is the folder `plugin/`, so that an agent program copies the skill and not the whole repository. `plugin/plugin.json` has the form Agent Plugins 1.0.0, which Codex, Copilot, Cursor and Antigravity read. 1.1.0 adds only hooks, and Antigravity's command does not take it. Claude Code reads `plugin/.claude-plugin/plugin.json`.

**The made-up app,** `trial.json`: `start` also takes `icon`, a path; `{"do":"asked","ask":…}` stands for a line of the page server and gives its answer, and the sheet where one opens; `{"do":"key","key":"ArrowLeft"}` presses a key in the page.

**Speech:** `main.py track <pieces.json> <out.json> --one-speaker|--speakers` gives `{seconds, utterances [{start, end, speaker, lang, text, unclear}], voices {speaker: {model, seconds, embedding}}, turns}`; `clips <wavs.json> <out.json>` gives `{model, embeddings}`, one for each WAV in the order given, `null` for one that cannot be read or is shorter than 0.3 s; `learn` goes on without it and says how many it left out. 16 kHz mono WAV. Run by the Python that `up` made with `uv pip sync --require-hashes` from `requirements.txt`, which names every package with its hashes. Whisper is read at one fixed revision. The glossary stands last in the prompt, because Whisper cuts its beginning. What `rules.what_was_said` refuses is read again without it. **Memory:** the libraries keep what they have freed, so three things hold it down: MLX may keep 0.5 GB beside the model, the speaker split takes 8 pieces at once, and Whisper goes before the voice prints are made. Measured on made-up conversations, a transcription took 5.4 GB at its highest for 5 minutes and 5.5 GB for 30; an hour was not run whole, and its speaker split alone took 3.2 GB. Without these three it passed 6 GB within seconds.

**Queue,** if `lease` is on the PATH: `out --for <n>m --because transcription --as <id>`, then `in --as <id>`; never waited for. `<n>` is 10 and three times the recording's minutes, at most 180; 30 when its length is unknown.

**`up`** asks `busy`, then swaps app and program in one move each. They stay when `status.json` changes three times under a new process and its `page` is `answers` or `port taken`; else both go back.

## Ports

| Area | Ports |
|---|---|
| shared | `clock`, `ids`, `settings`, `files` (whole writes, `data/lock`; folders 0700, files 0600) |
| voices | `voice-store`, `sample-store` (with the answers) |
| meetings | `meeting-store`, `copies`, `speech`, `sound` (ffmpeg), `notice`, `opener` (Finder), `queue`, `app-status`, `app-requests` (asks the app, and says whether this server is the app's own; else `no-app`) |

An adapter is handed the ports it needs: stores and settings `files`, their only way to the disk; `files` the clock.

**Always real,** in the world's folder:

- `shared/files`: a cut-off write proves nothing on a made-up disk. `sim/ports/shared/files.ts` wraps it, and alone holds a write, stops it halfway or calls the disk full; so it has a contract, the others none.
- `shared/settings`: both programs read one `config.json`.
- `voices/voice-store`, `voices/sample-store`: what a crash leaves shows only in files.
- `meetings/meeting-store`: the app writes what the command reads.
- `meetings/copies`: what it may delete depends on the rest of the folder, here inside the world.

## The world

`openWorld` runs `makeApp` in its process and moves its ports. Tests hand it the simulated recorder, which writes what the app would.

On a Mac `sim/main.ts` hands in the made-up app instead, `oma.stenographer.trial`: `app-shell` on `sim/app`, spoken to by lines, with no launchd. It gives the menu as data, chooses an item, and reads and presses the page in an unshown window; the world runs its `process` and `ui`. Elsewhere `look window` and `press` use the screen states.

- A made-up piece holds its sentences, which the made-up speech reads there.
- `pass` stops at each due moment until that work has ended.
- After every move: no sentence said while recording is missing, unless dropped or deleted; nothing is recorded when paused, refused or not set up; `done` has no sound; menu, list and folders agree.
- `end`, or an idle hour, ends it and removes its folder.

For the queue:

- The simulated side of `app-requests` hands what is asked to the simulated recorder, on a Mac to the made-up app. The simulated `ids` can be told what `below` gives next; `week` says so which lines are drawn. `folder` makes a folder in the world.
- `edit` writes the file as an editor does, without the lock. `key` and `press` do the same thing.
- After every move also: with no `pending`, naming every meeting again changes nothing; the first number is what counting in the transcripts gives.
- Tests: for each kind of answer, everything under `data/` and in the areas' folders is after an undo what it was before the answer, by content and without regard to order, `last`, samples and `copies.json` aside; the same with each line of the design's table in between, and with a stop at each write. 500 meetings: with no change in between, the second question reads no transcript but the one it shows. One voice of Dan named Bob by hand: after "no, Dan" and one "Dan too" the other voices of Dan carry the name. `learn` after "only this line is Dan" leaves Bob's share. An old random answer silences no voice. Settings: an `edit` between reading and saving, keys nobody knows, a wrong file.

## Steps

1. **Law:** done.
2. **Ports, both sides:** done.
3. **World and tests.** One builder makes the design's moves and worlds, another `sim/app`. *Then:* every case of today's tests passes on the new code, the page server's in `test/smoke/`, and only now `lib/`, `bin/` and the old tests go; tests for two at once, killed halfway at each write, and each limit. The law's `required` then widens to `app/**` and `test/**`.
4. **The queue and the window,** on step 3 when it has landed. Each order names this document, the skills drawing-board and proving-ground, and the commit of the law.
   - **a. The agreements,** one builder: `test/messages/` (`asks.json` new; `page`, `status`, `trial`, `settings` changed), the port `app-requests` with both sides and its contract, the new calls and fields of the always-real `settings`, `copies`, `meeting-store`, `sample-store` and `voice-store`, `Commands.serve` in `app/ports` with its two sides. *Then:* types check, contracts pass, Swift builds, the program does what it did.
   - Side by side after a:
     - **b. The queue:** `src/voices`, `src/people` with `learn.ts`, the drawing of lines and naming in `src/meetings` (`clips`, `transcribe`, `tidy`, `texts`, `changes`), `ears.state.ts`, their lines in `app.ts` and `http.ts`. *Then:* the tests of the queue above pass; `mode`, `skip` and `bad` are nowhere in `src/`; answers of today's form are still read.
     - **c. Settings and asking:** `src/shared/domain/settings.ts`, new use cases and a screen state in `src/meetings`, `areasState` (an area outside the settings only while it holds a meeting), their lines in `app.ts` and `http.ts`. *Then:* the tests of settings pass; without the app every ask is refused.
     - **d. The app:** `app/rules/Asked.swift`, shell, `status.json`, `Icon.svg` with today's drawing, `up`, `sim/app`. *Then:* `trial.json` is followed; nothing is recorded before the sheet was agreed to, whoever asks; `up` with a drawing that lacks a name swaps nothing.
   - Between b and e the Ears tab does not work: nothing is released, and b to e land together.
   - **e. The page,** one builder after b and c: `src/page`, `sim/window.ts`, the moves `key`, `edit` and `folder`, the world `week`. It needs d only for the button of the setup on a Mac. *Then:* by words alone, `week` goes to "Nothing worth asking" and one undo back; the marks `(not built yet)` of this step are gone.
   - Another drawing may land at any time after d: it is `Icon.svg` alone.
5. **The made-up day,** for a person or an agent. *Then:* an agent goes from `new` to a named voice by words alone.
6. **Live trial.**
7. **The release and the plugin.** Each order names this document, the skills drawing-board and proving-ground, and the commit of the law. Side by side:
   - **a. `build` and `up`:** `build`, `up`, `check`, `off`, `package.json` with its version, `version` and the help in `words.ts` and `main.ts`, the words "run up" in `Shell.swift`, `transcribe.ts`, `python.ts` and `check`, their tests and `test/messages/meeting.json`. *Then:* the law has no debt; the tests of `up` pass as strict as before, and new ones show:
     - each refusal of a ready app; an installation and an update that call none of Apple's tools; a working copy that builds as it did, and anew after a change of `build`;
     - another folder in the plist: 1, and `launchctl` was asked nothing that changes;
     - a first installation with the release in `cache/` and a stray file beside it;
     - 75 and a rollback leave launcher and `node-path` byte for byte; `check` works after both;
     - `stenographer up` after the release was deleted: a missing model comes, the app is not started again; `check`, `up` and `off` with a `node-path` that is gone, and with no Node;
     - **settings:** `config.json` and `glossary.txt` are byte for byte the same after `off` and `up`, an update, a rollback, a 75, `stenographer up`, and an `up` cut after each of its steps; a lone `glossary.txt` too; with meetings there and `config.json` gone, `up` makes none and `check` says it.
   - After a, side by side:
     - **b. The plugin's doors:** the four files of `plugin-door`. *Then:* the law passes, and Claude Code, Codex and Copilot install it from the folder into a made-up home and list the skill.
     - **c. `check.yml`.** *Then:* it is green on `main`.
   - After b and c, side by side:
     - **d. `release`, `test/smoke/release.test.ts`** with its lines in `test/run.mjs`: how many programs it may start, and that Linux skips it. The owner agrees to both. *Then:* with a made-up `gh`, both halves pass and each refusal has a test; a sum that differs publishes nothing; nothing real was sent out.
     - **e. The README:** the lines of "A release", the plugin, that a model reads what an agent reads, and "What macOS says the first time" with `(not seen yet)`. *Then:* the marks `(not built yet)` of this step are gone.
   - **f. The first release.** The look comes first, on GitHub's own Mac runner, from a branch that never reaches `main`: an archive packed as `release` packs it is installed by the download line, and a copy with a browser's mark is opened. The sentences under "What macOS says the first time" are written from that, "What macOS does with it" in the design is corrected, and the owner agrees to them and to the changelog. Then `./release` lays the draft from the commit that holds them, and `--publish` follows with the sum. *Then:* the lines of the README, typed on a Mac without Apple's tools, end with 0 and "Stenographer is running." stands in what they print.

**What step 4 changes of step 3:** nothing while that runs. After it, `ears.test.ts` is written anew, and the calls of `ears.next` and `ears.answer` in `stop-changing`, `stop-importing`, `transcripts` and `test/smoke/page` take the new form, as strict as before. `week` keeps its people and gets more lines and drawn ones. `sim/recorder.ts` answers what is asked, `sim/window.ts` gets Ears, Settings and the app's state, `sim/checks.ts` two more checks.
