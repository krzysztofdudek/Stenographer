// What the page server asks of the app (test/messages/asks.json), and what the app answers. It alone decides.
import Foundation

public enum Ask: Equatable { case record(area: String), stop, setup }

public struct AskFacts {
  public var setupDone: Bool
  public var sheetOpen: Bool
  public var askingMacOS: Bool // macOS's questions about the microphone are on the screen
  public var microphoneRefused: Bool
  public var areas: [String]
  public var recording: Bool
  public var byHand: Bool
  public init(setupDone: Bool, sheetOpen: Bool, askingMacOS: Bool, microphoneRefused: Bool, areas: [String], recording: Bool, byHand: Bool) {
    self.setupDone = setupDone; self.sheetOpen = sheetOpen; self.askingMacOS = askingMacOS; self.microphoneRefused = microphoneRefused
    self.areas = areas; self.recording = recording; self.byHand = byHand
  }
}

// nil for a line that carries no number, so no answer could be told apart; `ask` is nil for one the app does not know.
public func readAsk(_ line: String) -> (n: Int, ask: Ask?)? {
  guard let read = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any], let n = read["n"] as? Int else { return nil }
  switch read["ask"] as? String {
  case "record": return (n, (read["area"] as? String).map { .record(area: $0) })
  case "stop": return (n, .stop)
  case "setup": return (n, .setup)
  default: return (n, nil)
  }
}

public func refusal(_ ask: Ask?, _ facts: AskFacts) -> String? {
  switch ask {
  case nil: return "the app does not know what is asked"
  case .setup: return facts.sheetOpen ? "the sheet is open" : nil
  case .record(let area):
    if !facts.setupDone || facts.askingMacOS { return "not set up yet: nothing is recorded" }
    if facts.microphoneRefused { return "the microphone is not allowed (System Settings → Privacy & Security)" }
    if !facts.areas.contains(area) { return "no such area: \(area)" }
    return facts.recording ? "already recording" : nil
  case .stop:
    return facts.recording && facts.byHand ? nil : "nothing is recorded by hand"
  }
}

public func answerLine(_ n: Int, refused: String?) -> String {
  var answer: [String: Any] = ["n": n]
  if let why = refused { answer["refused"] = why } else { answer["ok"] = true }
  return String(decoding: (try? JSONSerialization.data(withJSONObject: answer, options: [.sortedKeys, .withoutEscapingSlashes])) ?? Data(), as: UTF8.self)
}
