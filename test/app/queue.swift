import Foundation
import AppRules

private func at(_ seconds: Double) -> Date { Date(timeIntervalSince1970: 1_930_000_000 + seconds) }

private func meeting(_ id: String, _ status: MeetingStatus = .recorded, attempts: Int = 0, waits: String? = nil) -> Found {
  Found(id: id, folder: "/made/up/\(id)", status: status, attempts: attempts, waits: waits, error: waits == nil ? nil : "the speaker model is missing, run stenographer up")
}

func queueTests() {
  test("one at a time, oldest first; a failed one is tried once more after five minutes") {
    var q = Queue()
    q.look([meeting("b"), meeting("a")], now: at(0))
    expect(q.next(now: at(0))?.id == "a")
    expect(q.next(now: at(0)) == nil)
    expect(q.queued == ["/made/up/b"])
    expect(q.ended(1, after: meeting("a", .failed, attempts: 1), now: at(10)))
    expect(q.next(now: at(10))?.id == "b")
    expect(!q.ended(0, after: meeting("b", .done), now: at(20)))
    expect(q.next(now: at(309)) == nil)
    expect(q.queued == ["/made/up/a"], "a retry that waits is busy")
    expect(q.next(now: at(310))?.id == "a")
    expect(q.ended(1, after: meeting("a", .failed, attempts: 2), now: at(320)))
    q.look([meeting("a", .failed, attempts: 2)], now: at(900))
    expect(q.next(now: at(900)) == nil && q.queued.isEmpty)
  }

  test("75 waits, loses no turn and is asked again only when something changes") {
    var q = Queue()
    q.look([meeting("a")], now: at(0))
    _ = q.next(now: at(0))
    expect(!q.ended(75, after: meeting("a", waits: "models"), now: at(1)))
    q.look([meeting("a", waits: "models")], now: at(30))
    expect(q.next(now: at(30)) == nil && q.queued.isEmpty)
    expect(q.waiting.map { $0.id } == ["a"])
    q.askAgain()
    expect(q.next(now: at(31))?.id == "a")
  }

  test("deleted or moved since it was asked for: no failure, and a moved one is asked for where it is now") {
    var q = Queue()
    q.look([meeting("a"), meeting("b")], now: at(0))
    _ = q.next(now: at(0))
    expect(!q.ended(0, after: nil, now: at(1)))
    expect(q.next(now: at(1))?.id == "b")
    let moved = Found(id: "b", folder: "/made/up/other/b", status: .recorded, attempts: 0, waits: nil, error: nil)
    expect(!q.ended(0, after: moved, now: at(2)))
    expect(q.next(now: at(2))?.folder == "/made/up/other/b")
  }

  test("cut off by a crash it is begun again; asked for again after a failure it does not wait") {
    var q = Queue()
    q.look([meeting("a", .transcribing, attempts: 1), meeting("b", .failed, attempts: 1)], now: at(0))
    expect(q.next(now: at(0))?.id == "a")
    _ = q.ended(0, after: meeting("a", .done), now: at(1))
    q.look([meeting("b")], now: at(2))
    expect(q.next(now: at(2))?.id == "b")
  }
}
