import Foundation
import AppRules

private func facts(_ change: (inout MenuFacts) -> Void = { _ in }) -> MenuView {
  var f = MenuFacts(now: Date(timeIntervalSince1970: 1_930_000_000), zone: zone)
  f.areas = ["Work", "Private"]
  change(&f)
  return menu(f)
}

private func titles(_ view: MenuView) -> [String] {
  view.entries.compactMap {
    switch $0 {
    case .action(let title, _): return title
    case .submenu(let title, _): return title
    default: return nil
    }
  }
}

func menuTests() {
  test("the higher row wins, with its icon and its first line") {
    let since = Date(timeIntervalSince1970: 1_930_000_000)
    var rows: [(inout MenuFacts) -> Void] = [
      { $0.error = "transcription failed (see the meetings window)" },
      { $0.takenPort = 4741 },
      { $0.waiting = (2, "the speaker model is missing, run stenographer up") },
      { $0.pausedUntil = .distantFuture },
      { $0.microphoneRefused = true },
      { $0.setupDone = false },
      { $0.wrong = ("file", "it cannot be read") },
      { $0.transcribing = true; $0.moreWaiting = 2 },
      { $0.recordingSince = since },
      { $0.failure = .diskFull },
    ]
    let lines: [(IconState, String)] = [
      (.failed, "Error: transcription failed (see the meetings window)"),
      (.failed, "Error: port 4741 is taken; change it in Settings"),
      (.failed, "2 meetings wait: the speaker model is missing, run stenographer up"),
      (.paused, "Paused until you resume"),
      (.failed, "Error: the microphone is not allowed (System Settings → Privacy & Security)"),
      (.idle, "Not set up yet: nothing is recorded"),
      (.failed, "Error: config.json cannot be read"),
      (.transcribing, "Transcribing, 2 more waiting"),
      (.recording, "Recording since \(clockTime(since, zone: zone))"),
      (.failed, "Recording, but the disk is full"),
    ]
    expect(facts().line == "Waiting for a call" && facts().icon == .idle)
    expect(facts { $0.recordCalls = false }.line == "Calls are not recorded by themselves")
    var so: [(inout MenuFacts) -> Void] = []
    for (row, (icon, line)) in zip(rows, lines) {
      so.append(row)
      let view = facts { f in so.forEach { $0(&f) } }
      expect(view.line == line && view.icon == icon, "\(view.line)")
    }
    rows = []
  }

  test("what can be chosen") {
    let tail = ["Meetings…", "Settings…", "Glossary of names…"]
    expect(titles(facts()) == ["Record now", "Pause for an hour", "Pause until I resume"] + tail, "\(titles(facts()))")
    expect(titles(facts { $0.setupDone = false }) == ["Finish setting up…"] + tail)
    expect(titles(facts { $0.recordingSince = $0.now }) == ["Do not record this meeting, delete it", "Pause for an hour", "Pause until I resume"] + tail)
    expect(titles(facts { $0.recordingSince = $0.now; $0.byHand = true }).first == "Stop recording")
    expect(titles(facts { $0.pausedUntil = .distantFuture }) == ["Record now", "Resume"] + tail)
    expect(!titles(facts { $0.microphoneRefused = true }).contains("Record now"))
    expect(titles(facts { $0.error = "x" }).contains("Dismiss the error"))
  }
}
