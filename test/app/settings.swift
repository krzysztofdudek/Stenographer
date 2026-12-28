import Foundation
import AppRules

private func plain(_ s: Settings) -> [String: Any] {
  ["you": s.you, "languages": s.languages, "port": s.port, "recordCalls": s.recordCalls,
   "callPrograms": s.callPrograms.map { ["name": $0.name, "bundleIds": $0.bundleIds, "area": $0.area, "titlePatterns": $0.titlePatterns, "ignoreTitles": $0.ignoreTitles] },
   "areas": s.areas.map { ["name": $0.name, "folder": $0.folder.map { $0 as Any } ?? NSNull(), "learnVoices": $0.learnVoices] }]
}

private func text(_ example: [String: Any]) -> String? {
  if let text = example["text"] as? String { return text }
  let config = example["config"]!
  return config is NSNull ? nil : String(decoding: try! JSONSerialization.data(withJSONObject: config, options: [.fragmentsAllowed]), as: UTF8.self)
}

func settingsTests() {
  let examples = try! JSONSerialization.jsonObject(with: Data(read("test/messages/settings.json").utf8)) as! [String: [[String: Any]]]

  test("settings: every right example reads as it says") {
    for one in examples["right"]! {
      // The examples are of the defaults the app is shipped with.
      guard case .right(let s) = readSettings(text(one), defaults: defaults) else { expect(false, "\(one["name"]!)"); continue }
      expect(NSDictionary(dictionary: plain(s)).isEqual(to: one["settings"] as! [String: Any]), "\(one["name"]!): \(plain(s))")
    }
  }

  test("settings: every wrong example names its key") {
    for one in examples["wrong"]! {
      guard case .wrong(let key, _) = readSettings(text(one), defaults: defaults) else { expect(false, "\(one["name"]!) read as right"); continue }
      expect(key == one["key"] as! String, "\(one["name"]!): \(key)")
    }
  }

  test("the first config.json holds only the person's name and areas, and reads right") {
    let made = String(decoding: firstConfig(defaults: defaults)!, as: UTF8.self)
    let keys = (try! JSONSerialization.jsonObject(with: Data(made.utf8)) as! [String: Any]).keys.sorted()
    expect(keys == ["areas", "you"], "\(keys)")
    expect(readSettings(made, defaults: defaults) == readSettings(nil, defaults: defaults))
  }
}
