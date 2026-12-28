import Foundation
import AppRules

private func facts(_ change: (inout AskFacts) -> Void = { _ in }) -> AskFacts {
  var f = AskFacts(setupDone: true, sheetOpen: false, askingMacOS: false, microphoneRefused: false, areas: ["Work", "Private"], recording: false, byHand: false)
  change(&f)
  return f
}

func askedTests() {
  test("the lines of the examples are read, and answered as the examples answer") {
    let cases = (try! JSONSerialization.jsonObject(with: Data(read("test/messages/asks.json").utf8)) as! [String: Any])["cases"] as! [[String: Any]]
    for one in cases {
      let line = String(decoding: try! JSONSerialization.data(withJSONObject: one["line"]!), as: UTF8.self)
      guard let (n, ask) = readAsk(line), let asked = ask else { expect(false, "\(one["name"]!)"); continue }
      guard let answer = one["answer"] as? [String: Any] else { continue }
      let said = try! JSONSerialization.jsonObject(with: Data(answerLine(n, refused: answer["refused"] as? String).utf8))
      expect((said as! NSDictionary).isEqual(to: answer), "\(one["name"]!)")
      expect(asked == (one["ask"] as! [String: Any])["ask"].map { word in
        word as! String == "record" ? Ask.record(area: (one["ask"] as! [String: Any])["area"] as! String) : word as! String == "stop" ? .stop : .setup
      })
    }
    expect(readAsk("for people") == nil && readAsk("{\"ask\":\"stop\"}") == nil)
    expect(readAsk("{\"n\":4,\"ask\":\"dance\"}")?.ask == nil && readAsk("{\"n\":4,\"ask\":\"record\"}")?.ask == nil)
  }

  test("nothing is recorded by an ask before the setup, without the microphone, or beside a recording") {
    let work = Ask.record(area: "Work")
    expect(refusal(work, facts()) == nil)
    expect(refusal(work, facts { $0.setupDone = false }) == "not set up yet: nothing is recorded")
    expect(refusal(work, facts { $0.setupDone = false; $0.sheetOpen = true }) == "not set up yet: nothing is recorded")
    expect(refusal(work, facts { $0.askingMacOS = true }) == "not set up yet: nothing is recorded")
    expect(refusal(work, facts { $0.microphoneRefused = true })?.hasPrefix("the microphone is not allowed") == true)
    expect(refusal(.record(area: "Elsewhere"), facts()) == "no such area: Elsewhere")
    expect(refusal(work, facts { $0.recording = true }) == "already recording")
    expect(refusal(work, facts { $0.recording = true; $0.byHand = true }) == "already recording")
  }

  test("stop ends only a recording by hand; the setup is refused only while its sheet is open") {
    expect(refusal(.stop, facts { $0.recording = true; $0.byHand = true }) == nil)
    expect(refusal(.stop, facts { $0.recording = true }) == "nothing is recorded by hand")
    expect(refusal(.stop, facts()) == "nothing is recorded by hand")
    expect(refusal(.setup, facts { $0.setupDone = false }) == nil)
    expect(refusal(.setup, facts()) == nil)
    expect(refusal(.setup, facts { $0.sheetOpen = true }) == "the sheet is open")
    expect(refusal(nil, facts()) != nil)
  }
}
