// What the icon and the menu say. The higher case wins.
import Foundation

public enum IconState: Equatable { case idle, recording, transcribing, failed, paused }

public enum MenuAction: Equatable {
  case finishSetup, record(area: String), stop, skip, pauseHour, pauseForever, resume, dismiss, meetings, settings, glossary
}

public enum MenuEntry: Equatable {
  case line(String)
  case separator
  case action(String, MenuAction)
  case submenu(String, [MenuEntry])
}

public struct MenuFacts {
  public var now: Date
  public var zone: TimeZone
  public var failure: Failure?
  public var recordingSince: Date?
  public var byHand = false
  public var transcribing = false
  public var moreWaiting = 0
  public var wrong: (key: String, why: String)?
  public var setupDone = true
  public var microphoneRefused = false
  public var pausedUntil: Date?
  public var waiting: (count: Int, why: String)?
  public var takenPort: Int?
  public var error: String?
  public var recordCalls = true
  public var areas: [String] = []

  public init(now: Date, zone: TimeZone) { self.now = now; self.zone = zone }
}

public struct MenuView: Equatable {
  public let icon: IconState
  public let entries: [MenuEntry]
  public var line: String { if case .line(let text) = entries[0] { return text }; return "" }
}

private func status(_ f: MenuFacts) -> (IconState, String) {
  if let since = f.recordingSince {
    switch f.failure {
    case .diskFull: return (.failed, "Recording, but the disk is full")
    case .noMicrophone: return (.failed, "Recording, but without your microphone")
    case .noOthers: return (.failed, "Recording, but without the others")
    case nil: return (.recording, "Recording\(f.byHand ? " (by hand)" : "") since \(clockTime(since, zone: f.zone))")
    }
  }
  if f.transcribing { return (.transcribing, f.moreWaiting > 0 ? "Transcribing, \(f.moreWaiting) more waiting" : "Transcribing") }
  if let wrong = f.wrong { return (.failed, wrong.key == "file" ? "Error: config.json cannot be read" : "Error: config.json: \(wrong.key): \(wrong.why)") }
  if !f.setupDone { return (.idle, "Not set up yet: nothing is recorded") }
  if f.microphoneRefused { return (.failed, "Error: the microphone is not allowed (System Settings → Privacy & Security)") }
  if let until = f.pausedUntil { return (.paused, until == .distantFuture ? "Paused until you resume" : "Paused until \(clockTime(until, zone: f.zone))") }
  if let waiting = f.waiting { return (.failed, "\(waiting.count) meeting\(waiting.count == 1 ? " waits" : "s wait"): \(waiting.why)") }
  if let port = f.takenPort { return (.failed, "Error: port \(port) is taken; change it in Settings") }
  if let error = f.error { return (.failed, "Error: \(error.prefix(80))") }
  return (.idle, f.recordCalls ? "Waiting for a call" : "Calls are not recorded by themselves")
}

public func menu(_ f: MenuFacts) -> MenuView {
  let (icon, line) = status(f)
  var entries: [MenuEntry] = [.line(line), .separator]
  if !f.setupDone {
    entries.append(.action("Finish setting up…", .finishSetup))
  } else {
    if f.recordingSince != nil {
      if f.byHand { entries.append(.action("Stop recording", .stop)) }
      entries.append(.action("Do not record this meeting, delete it", .skip))
    } else if !f.microphoneRefused {
      entries.append(.submenu("Record now", f.areas.map { .action($0, .record(area: $0)) }))
    }
    if f.pausedUntil != nil { entries.append(.action("Resume", .resume)) }
    else { entries += [.action("Pause for an hour", .pauseHour), .action("Pause until I resume", .pauseForever)] }
  }
  if f.error != nil { entries.append(.action("Dismiss the error", .dismiss)) }
  entries += [.separator, .action("Meetings…", .meetings), .action("Settings…", .settings), .action("Glossary of names…", .glossary)]
  return MenuView(icon: icon, entries: entries)
}
