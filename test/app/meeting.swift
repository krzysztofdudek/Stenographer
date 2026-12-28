import Foundation
import AppRules

private func object(_ data: Data) -> [String: Any] { try! JSONSerialization.jsonObject(with: data) as! [String: Any] }

func meetingTests() {
  let started = readTime("2031-03-10T09:00:00.000Z")!

  test("a meeting's folder and record are as the examples of the command have them") {
    expect(meetingFolderName(started, zone: zone, attempt: 1) == "2031.03.10 09.00 - Meeting")
    expect(meetingFolderName(started, zone: zone, attempt: 2) == "2031.03.10 09.00 - Meeting (2)")
    var record = MeetingRecord(id: "00000000-0000-4000-8000-000000000001", started: started, program: nil, area: "Work")
    record.add(.mic, file: pieceName(.mic, 1), at: 0)
    record.add(.app, file: pieceName(.app, 1), at: 0)
    record.add(.mic, file: pieceName(.mic, 2), at: 300.5)
    let examples = object(Data(read("test/messages/meeting.json").utf8))["cases"] as! [[String: Any]]
    let byHand = examples.first { $0["name"] as? String == "by hand" }!["meeting"] as! [String: Any]
    let made = object(record.json(ended: started.addingTimeInterval(12)))
    expect(NSDictionary(dictionary: made).isEqual(to: byHand), "\(made)")
  }

  test("only titles that match are kept, the others while none has") {
    var record = MeetingRecord(id: "a", started: started, program: nil, area: "Work")
    let patterns = [#"^Meeting compact view \| (.+)$"#]
    expect(record.note(["Chat | Bob"], patterns: patterns) && record.windows == ["Chat | Bob"])
    expect(record.note(["Chat | Bob", "Meeting compact view | Sync"], patterns: patterns) && record.windows == ["Meeting compact view | Sync"], "\(record.windows)")
    expect(!record.note(["Chat | Carol"], patterns: patterns) && record.windows == ["Meeting compact view | Sync"])
  }

  test("after a crash the meeting ends with its last piece, and what the app does not know stays") {
    let left = Data(#"{"id": "a", "started": "2031-03-10T09:00:00.000Z", "status": "recording", "extra": 1, "tracks": {"mic": [{"file": "Recording - microphone 001.caf", "at": 0}], "app": []}}"#.utf8)
    expect(pieces(of: left) == ["Recording - microphone 001.caf"])
    let done = object(closed(left, lastWritten: started.addingTimeInterval(420))!)
    expect(done["status"] as? String == "recorded" && done["ended"] as? String == "2031-03-10T09:07:00.000Z" && done["extra"] as? Int == 1, "\(done)")
    expect(object(closed(left, lastWritten: nil)!)["ended"] as? String == "2031-03-10T09:00:00.000Z")
    expect(closed(record(), lastWritten: nil) == nil)
  }
}

private func record() -> Data { Data(#"{"id": "a", "status": "done"}"#.utf8) }
