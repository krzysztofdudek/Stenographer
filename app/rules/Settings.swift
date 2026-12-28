// What config.json says. The same rules as src/shared/domain/settings.ts: test/messages/settings.json holds both to them.
import Foundation

public struct CallProgram: Equatable {
  public let name: String
  public let bundleIds: [String] // beginnings
  public let area: String
  public let titlePatterns: [String]
  public let ignoreTitles: [String]

  public func owns(_ bundle: String) -> Bool { bundleIds.contains { bundle.hasPrefix($0) } }
}

public struct Area: Equatable {
  public let name: String
  public let folder: String?
  public let learnVoices: Bool
}

public struct Settings: Equatable {
  public let you: String
  public let languages: [String]
  public let port: Int
  public var recordCalls: Bool
  public let callPrograms: [CallProgram]
  public let areas: [Area]
}

public enum SettingsRead: Equatable {
  case right(Settings)
  case wrong(key: String, why: String)
}

public func isAreaName(_ name: String) -> Bool { !name.isEmpty && !name.hasPrefix(".") && !name.contains("/") && !name.contains(":") }

private typealias Loose = [String: Any]

private func object(_ text: String) -> Any? { try? JSONSerialization.jsonObject(with: Data(text.utf8), options: [.fragmentsAllowed]) }

// JSONSerialization gives numbers and booleans as one class.
private func isBool(_ value: Any) -> Bool { (value as? NSNumber).map { CFGetTypeID($0) == CFBooleanGetTypeID() } ?? false }

private func text(_ value: Any?) -> String? { (value as? String).flatMap { $0.isEmpty ? nil : $0 } }

private func texts(_ value: Any?) -> [String]? {
  guard let list = value as? [Any] else { return nil }
  let out = list.compactMap { text($0) }
  return out.count == list.count ? out : nil
}

private func patterns(_ value: Any?) -> [String]? {
  guard let list = value as? [Any] else { return nil }
  let out = list.compactMap { $0 as? String }
  return out.count == list.count && out.allSatisfy { (try? NSRegularExpression(pattern: $0)) != nil } ? out : nil
}

private func area(_ value: Any) -> Area? {
  guard let one = value as? Loose, let name = text(one["name"]), isAreaName(name) else { return nil }
  var folder: String?
  if let given = one["folder"], !(given is NSNull) { guard let path = text(given) else { return nil }; folder = path }
  var learn = true
  if let given = one["learnVoices"] { guard isBool(given), let value = given as? Bool else { return nil }; learn = value }
  return Area(name: name, folder: folder, learnVoices: learn)
}

private func program(_ value: Any, firstArea: String) -> CallProgram? {
  guard let one = value as? Loose, let name = text(one["name"]), let ids = texts(one["bundleIds"]),
        let place = one["area"].map({ text($0) }) ?? firstArea, isAreaName(place),
        let titles = patterns(one["titlePatterns"] ?? [Any]()), let ignored = patterns(one["ignoreTitles"] ?? [Any]()) else { return nil }
  return CallProgram(name: name, bundleIds: ids, area: place, titlePatterns: titles, ignoreTitles: ignored)
}

// `file` is nil when there is no config.json; `defaults` is the text of defaults.json.
public func readSettings(_ file: String?, defaults: String) -> SettingsRead {
  guard var all = object(defaults) as? Loose else { return .wrong(key: "file", why: "the defaults cannot be read") }
  if let file = file {
    guard let parsed = object(file) else { return .wrong(key: "file", why: "it cannot be read") }
    guard let own = parsed as? Loose else { return .wrong(key: "file", why: "it does not hold an object") }
    for (key, value) in own { all[key] = value }
  }
  guard let you = text(all["you"]), !you.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return .wrong(key: "you", why: "it has to be a name") }
  guard let languages = texts(all["languages"]), !languages.isEmpty else { return .wrong(key: "languages", why: "it has to be a list of languages") }
  guard let number = all["port"], !isBool(number), let value = (number as? NSNumber)?.doubleValue, value == value.rounded(), value >= 1, value <= 65535 else {
    return .wrong(key: "port", why: "it has to be a number from 1 to 65535")
  }
  guard let record = all["recordCalls"], isBool(record), let recordCalls = record as? Bool else { return .wrong(key: "recordCalls", why: "it has to be true or false") }
  let places = all["areas"] as? [Any] ?? []
  let areas = places.compactMap(area)
  guard !areas.isEmpty, areas.count == places.count, Set(areas.map { $0.name }).count == areas.count else { return .wrong(key: "areas", why: "each area needs its own name that can be a folder") }
  let listed = all["callPrograms"] as? [Any]
  let programs = listed?.compactMap { program($0, firstArea: areas[0].name) }
  guard let found = programs, found.count == listed?.count else { return .wrong(key: "callPrograms", why: "each program needs a name and bundleIds, and patterns that can be read") }
  return .right(Settings(you: you, languages: languages, port: Int(value), recordCalls: recordCalls, callPrograms: found, areas: areas))
}

// What a missing config.json is made with: only what is the person's, so that new defaults still arrive.
public func firstConfig(defaults: String) -> Data? {
  guard let all = object(defaults) as? Loose else { return nil }
  return try? JSONSerialization.data(withJSONObject: ["you": all["you"] ?? "Me", "areas": all["areas"] ?? [Any]()], options: [.prettyPrinted, .sortedKeys])
}
