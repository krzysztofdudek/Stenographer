// When to record, begin a new piece, keep and drop. It is told the moment and what is heard, and says what to do.
import Foundation

public let quietSeconds: TimeInterval = 20
public let shortestCall: TimeInterval = 30
public let pieceSeconds: TimeInterval = 300
public let titlesEvery: TimeInterval = 15
public let retrySeconds: TimeInterval = 5

public enum Track: String, CaseIterable { case mic, app }

public struct Heard: Equatable {
  public let id: UInt32
  public let bundle: String
  public let input: Bool
  public init(id: UInt32, bundle: String, input: Bool) { self.id = id; self.bundle = bundle; self.input = input }
}

public struct Moment {
  public let now: Date
  public let processes: [Heard]
  public let settings: Settings
  public let mayRecord: Bool // set up, and the microphone not refused
  public init(now: Date, processes: [Heard], settings: Settings, mayRecord: Bool) {
    self.now = now; self.processes = processes; self.settings = settings; self.mayRecord = mayRecord
  }
}

public enum Effect: Equatable {
  case begin(area: String, program: CallProgram?, started: Date)
  // The tracks named are closed and begun again; `others` is nil for all sound of the Mac.
  case piece(tracks: [Track], number: Int, at: TimeInterval, others: [UInt32]?)
  case noteTitles
  case finish(ended: Date)
  case discard
}

public enum Failure: Equatable { case diskFull, noMicrophone, noOthers }

public struct Current: Equatable {
  public let area: String
  public let program: CallProgram? // none: by hand
  public let started: Date
  public var lastHeard: Date
  var pieceStarted: Date
  var tried: Date
  var titlesNoted: Date
  var number: Int
  var others: Set<UInt32>
  var diskFull = false
  var missing: Set<Track> = []
  public var manual: Bool { program == nil }
}

public struct Recorder {
  public private(set) var current: Current?
  public private(set) var pausedUntil: Date?
  // A call left alone, until it has been quiet as long as ends a call. Only one the person refused outlives the app.
  private var leftAlone: [(program: CallProgram, lastHeard: Date, refused: Bool)] = []
  private var heard: [Heard] = []

  public init() {}

  public func paused(at now: Date) -> Bool { pausedUntil.map { $0 > now } ?? false }

  // What status.json keeps of a pause, so that it outlives the app.
  public func savedPause(at now: Date) -> String? {
    guard paused(at: now), let until = pausedUntil else { return nil }
    return until == .distantFuture ? "forever" : isoTime(until)
  }

  public func savedRefusals() -> [[String: String]] {
    leftAlone.filter { $0.refused }.map { ["program": $0.program.name, "lastHeard": isoTime($0.lastHeard)] }
  }

  // `known` are the programs of the settings; a refusal of one that is gone from them is dropped.
  public mutating func restore(status: Data?, now: Date, known: [CallProgram]) {
    guard let data = status, let all = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
    for one in all["leftAlone"] as? [[String: String]] ?? [] {
      if let program = known.first(where: { $0.name == one["program"] }), let heard = one["lastHeard"].flatMap(readTime) {
        leftAlone.append((program, heard, true))
      }
    }
    guard let saved = all["pausedUntil"] as? String,
          let until = saved == "forever" ? .distantFuture : readTime(saved), until > now else { return }
    pausedUntil = until
  }

  public var failure: Failure? {
    guard let c = current else { return nil }
    if c.diskFull { return .diskFull }
    if c.missing.contains(.mic) { return .noMicrophone }
    return c.missing.contains(.app) ? .noOthers : nil
  }

  private func objects(of program: CallProgram) -> Set<UInt32> { Set(heard.filter { program.owns($0.bundle) }.map { $0.id }) }
  private func inCall(_ program: CallProgram) -> Bool { heard.contains { $0.input && program.owns($0.bundle) } }

  public mutating func tick(_ m: Moment) -> [Effect] {
    heard = m.processes
    if let until = pausedUntil, until <= m.now { pausedUntil = nil }
    leftAlone = leftAlone.compactMap { one in
      if inCall(one.program) { return (one.program, m.now, one.refused) }
      return m.now.timeIntervalSince(one.lastHeard) < quietSeconds ? one : nil
    }
    guard let c = current else {
      guard m.settings.recordCalls, m.mayRecord, pausedUntil == nil,
            let program = m.settings.callPrograms.first(where: { p in inCall(p) && !leftAlone.contains { $0.program.name == p.name } }) else { return [] }
      return begin(area: program.area, program: program, now: m.now)
    }
    var effects: [Effect] = []
    if let program = c.program {
      if inCall(program) { current?.lastHeard = m.now }
      else if m.now.timeIntervalSince(c.lastHeard) >= quietSeconds { return close(now: m.now, keep: false) }
      let found = objects(of: program)
      if !found.isEmpty && found != c.others {
        current?.others = found
        effects.append(newPiece([.app], now: m.now))
      }
      if m.now.timeIntervalSince(c.titlesNoted) >= titlesEvery { current?.titlesNoted = m.now; effects.append(.noteTitles) }
    }
    if let retried = retry(now: m.now, beside: effects) { effects.append(retried) }
    if effects.allSatisfy({ $0 == .noteTitles }) && m.now.timeIntervalSince(c.pieceStarted) >= pieceSeconds { effects.append(newPiece(Track.allCases, now: m.now)) }
    return effects
  }

  // A track that did not start is tried again, without putting off the next piece of the one that runs.
  private mutating func retry(now: Date, beside effects: [Effect]) -> Effect? {
    guard let c = current, !c.missing.isEmpty, now.timeIntervalSince(c.tried) >= retrySeconds,
          !effects.contains(where: { if case .piece = $0 { return true }; return false }) else { return nil }
    let due = c.pieceStarted
    let again = newPiece(Track.allCases.filter { c.missing.contains($0) }, now: now)
    current!.pieceStarted = due
    return again
  }

  private mutating func begin(area: String, program: CallProgram?, now: Date) -> [Effect] {
    let others = program.map { objects(of: $0) } ?? []
    current = Current(area: area, program: program, started: now, lastHeard: now, pieceStarted: now, tried: now, titlesNoted: now, number: 0, others: others)
    let first = newPiece(Track.allCases, now: now)
    return [.begin(area: area, program: program, started: now), first] + (program == nil ? [] : [.noteTitles])
  }

  private mutating func newPiece(_ tracks: [Track], now: Date) -> Effect {
    current!.number += 1
    current!.pieceStarted = now
    current!.tried = now
    let c = current!
    return .piece(tracks: tracks, number: c.number, at: now.timeIntervalSince(c.started), others: c.manual ? nil : c.others.sorted())
  }

  public mutating func record(area: String, now: Date, mayRecord: Bool) -> [Effect] {
    current == nil && mayRecord ? begin(area: area, program: nil, now: now) : []
  }

  public mutating func stop(now: Date) -> [Effect] { close(now: now, keep: false) }

  private mutating func close(now: Date, keep: Bool) -> [Effect] {
    guard let c = current else { return [] }
    current = nil
    let ended = c.manual || keep ? now : c.lastHeard
    if !keep && !c.manual && ended.timeIntervalSince(c.started) < shortestCall { return [.discard] }
    return [.finish(ended: ended)]
  }

  // `known` are the programs of the settings: a call that runs beside a recording by hand is left alone too.
  public mutating func skip(now: Date, known: [CallProgram]) -> [Effect] {
    guard let c = current else { return [] }
    current = nil
    var programs = c.program.map { [$0] } ?? []
    programs += known.filter { inCall($0) }
    for p in programs {
      leftAlone.removeAll { $0.program.name == p.name }
      leftAlone.append((p, now, true))
    }
    return [.discard]
  }

  public mutating func pause(until: Date, now: Date) -> [Effect] {
    pausedUntil = until
    return close(now: now, keep: true)
  }

  public mutating func resume() { pausedUntil = nil }

  public mutating func deviceChanged(_ track: Track, now: Date) -> [Effect] {
    current == nil ? [] : [newPiece([track], now: now)]
  }

  public mutating func started(_ track: Track, ok: Bool) {
    if ok { current?.missing.remove(track); current?.diskFull = false } else { current?.missing.insert(track) }
  }

  public mutating func diskIsFull() { current?.diskFull = true }

  // Nothing of it can be recorded: the call is not tried again.
  public mutating func abandon(now: Date) {
    if let p = current?.program { leftAlone.append((p, now, false)) }
    current = nil
  }

  // The folder could not be made: tried again at the next moment.
  public mutating func notBegun() { current = nil }
}
