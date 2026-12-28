// The app's rules on lists of moments, and its settings on the examples both programs share. `swift run app-test`.
import Foundation
import AppRules

var failed = 0
var tests = 0

func test(_ name: String, _ body: () -> Void) {
  let before = failed
  tests += 1
  body()
  if failed > before { print("FAILED \(name)") }
}

func expect(_ ok: Bool, _ what: @autoclosure () -> String = "", line: UInt = #line) {
  if !ok { failed += 1; print("  line \(line) \(what())") }
}

let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
func read(_ path: String) -> String { try! String(contentsOf: root.appendingPathComponent(path), encoding: .utf8) }
let defaults = read("src/shared/domain/defaults.json")
let zone = TimeZone(identifier: "UTC")!

recordingTests()
menuTests()
queueTests()
settingsTests()
meetingTests()
drawingTests()
askedTests()
print("\(tests) tests, \(failed) failed")
exit(failed == 0 ? 0 : 1)
