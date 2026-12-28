// Which meeting is transcribed next, one at a time, and when one is asked about again.
import Foundation

public let retryAfter: TimeInterval = 300
public let lookEvery: TimeInterval = 30
public let waitsExit: Int32 = 75

public struct Queue {
  public private(set) var running: Found?
  private var known: [Found] = []
  private var parked: Set<String> = [] // said to wait; asked again when something it waits for changes
  private var retryAt: [String: Date] = [:]

  public init() {}

  public mutating func look(_ meetings: [Found], now: Date) {
    // "Transcribe again" hands a failed meeting back: it does not sit out the rest of the wait.
    for m in meetings where m.status == .recorded && known.contains(where: { $0.id == m.id && $0.status == .failed }) { retryAt[m.id] = nil }
    known = meetings.sorted { $0.folder < $1.folder }
    for m in known where m.status == .failed && m.attempts < 2 && retryAt[m.id] == nil { retryAt[m.id] = now.addingTimeInterval(retryAfter) }
  }

  private func wanted(_ m: Found) -> Bool {
    if m.id == running?.id || parked.contains(m.id) { return false }
    switch m.status {
    case .recorded, .transcribing: return true
    case .failed: return m.attempts < 2
    default: return false
    }
  }

  public mutating func next(now: Date) -> Found? {
    guard running == nil, let m = known.first(where: { wanted($0) && retryAt[$0.id].map { $0 <= now } ?? true }) else { return nil }
    running = m
    retryAt[m.id] = nil
    return m
  }

  // `after` is the meeting as it stands on disk now, under whatever name it has. True when it failed.
  public mutating func ended(_ exit: Int32, after: Found?, now: Date) -> Bool {
    guard let m = running else { return false }
    running = nil
    known.removeAll { $0.id == m.id }
    if let after = after { known.append(after) }
    if exit == 0 { return false }
    if exit == waitsExit { parked.insert(m.id); return false }
    if let after = after, after.status == .failed, after.attempts >= 2 { return true }
    retryAt[m.id] = now.addingTimeInterval(retryAfter)
    return true
  }

  public mutating func askAgain() { parked = [] }

  public var queued: [String] { known.filter(wanted).map { $0.folder } }

  public var waiting: [Found] { known.filter { parked.contains($0.id) && $0.status == .recorded } }
}
