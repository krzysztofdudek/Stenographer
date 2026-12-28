// The meeting's folder name and meeting.json, as long as the app owns it.
import Foundation

private func formatter(_ format: String, _ zone: TimeZone) -> DateFormatter {
  let f = DateFormatter()
  f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = zone; f.dateFormat = format
  return f
}

public func clockTime(_ date: Date, zone: TimeZone) -> String { formatter("HH:mm", zone).string(from: date) }

public func meetingFolderName(_ started: Date, zone: TimeZone, attempt: Int) -> String {
  "\(formatter("yyyy.MM.dd HH.mm", zone).string(from: started)) - Meeting" + (attempt > 1 ? " (\(attempt))" : "")
}

public func isoTime(_ date: Date) -> String {
  let f = ISO8601DateFormatter()
  f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
  return f.string(from: date)
}

public func readTime(_ text: String) -> Date? {
  let f = ISO8601DateFormatter()
  f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
  return f.date(from: text)
}

public func pieceName(_ track: Track, _ number: Int) -> String {
  String(format: "Recording - %@ %03d.caf", track == .mic ? "microphone" : "call", number)
}

private func data(_ value: [String: Any]) -> Data { (try? JSONSerialization.data(withJSONObject: value, options: [.prettyPrinted, .sortedKeys])) ?? Data() }

private func object(_ data: Data) -> [String: Any]? { (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] }

public struct MeetingRecord {
  public let id: String
  let started: Date
  let app: String
  let area: String
  private var tracks: [Track: [(file: String, at: TimeInterval)]] = [.mic: [], .app: []]
  public private(set) var windows: [String] = []

  public init(id: String, started: Date, program: CallProgram?, area: String) {
    self.id = id; self.started = started; self.app = program?.name ?? "manual"; self.area = area
  }

  public mutating func add(_ track: Track, file: String, at: TimeInterval) { tracks[track, default: []].append((file, at)) }

  // Titles that match a pattern of the program are kept alone; the others only while none has matched, for a person to
  // write a pattern from. True when the list changed.
  public mutating func note(_ titles: [String], patterns: [String]) -> Bool {
    var all = windows
    for title in titles where !all.contains(title) { all.append(title) }
    let read = patterns.compactMap { try? NSRegularExpression(pattern: $0) }
    let matched = all.filter { title in read.contains { $0.firstMatch(in: title, range: NSRange(title.startIndex..., in: title)) != nil } }
    let kept = matched.isEmpty ? all : matched
    defer { windows = kept }
    return kept != windows
  }

  public func json(ended: Date? = nil) -> Data {
    var out: [String: Any] = [
      "id": id, "started": isoTime(started), "app": app, "area": area, "status": ended == nil ? "recording" : "recorded",
      "tracks": Dictionary(uniqueKeysWithValues: tracks.map { track, pieces in (track.rawValue, pieces.map { ["file": $0.file, "at": $0.at] as [String: Any] }) }),
    ]
    if !windows.isEmpty { out["windows"] = windows }
    if let ended = ended { out["ended"] = isoTime(ended) }
    return data(out)
  }
}

public enum MeetingStatus: String { case recording, recorded, transcribing, done, empty, failed }

public struct Found: Equatable {
  public let id: String
  public let folder: String
  public let status: MeetingStatus
  public let attempts: Int
  public let waits: String?
  public let error: String?

  public init(id: String, folder: String, status: MeetingStatus, attempts: Int = 0, waits: String? = nil, error: String? = nil) {
    self.id = id; self.folder = folder; self.status = status; self.attempts = attempts; self.waits = waits; self.error = error
  }
}

public func found(_ json: Data, folder: String) -> Found? {
  guard let m = object(json), let id = m["id"] as? String, let status = (m["status"] as? String).flatMap(MeetingStatus.init) else { return nil }
  return Found(id: id, folder: folder, status: status, attempts: m["attempts"] as? Int ?? 0, waits: m["waits"] as? String, error: m["error"] as? String)
}

// The files a left-over recording names.
public func pieces(of json: Data) -> [String] {
  let tracks = object(json)?["tracks"] as? [String: [[String: Any]]] ?? [:]
  return tracks.values.flatMap { $0 }.compactMap { $0["file"] as? String }
}

// A recording cut off by a crash: it ends where its last piece stopped being written. Keys the app does not know stay.
public func closed(_ json: Data, lastWritten: Date?) -> Data? {
  guard var m = object(json), m["status"] as? String == "recording" else { return nil }
  m["status"] = "recorded"
  m["ended"] = lastWritten.map(isoTime) ?? m["started"]
  return data(m)
}
