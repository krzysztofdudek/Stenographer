import Foundation
import AppRules



private func at(_ seconds: Double) -> Date { Date(timeIntervalSince1970: 1_930_000_000 + seconds) }

private let settings: Settings = {
  guard case .right(var s) = readSettings(#"{"callPrograms": [{"name": "Calls", "bundleIds": ["org.example.calls"]}]}"#, defaults: defaults) else { fatalError() }
  return s
}()

private func moment(_ t: Double, call: Bool, may: Bool = true, id: UInt32 = 7) -> Moment {
  Moment(now: at(t), processes: [Heard(id: id, bundle: "org.example.calls.helper", input: call)], settings: settings, mayRecord: may)
}

// Moments every two seconds; `call` says when the program has the microphone.
private func run(_ recorder: inout Recorder, _ from: Double, _ to: Double, call: Bool, may: Bool = true) -> [Effect] {
  stride(from: from, to: to, by: 2).flatMap { recorder.tick(moment($0, call: call, may: may)) }
}

private func ending(_ effects: [Effect]) -> [Effect] {
  effects.filter { if case .finish = $0 { return true }; return $0 == .discard }
}

private func begins(_ effects: [Effect]) -> Int { effects.filter { if case .begin = $0 { return true }; return false }.count }

func recordingTests() {
  test("a pause outlives the app: it holds after a start inside it, and is gone after its end") {
    for (until, saved) in [(at(3600), isoTime(at(3600))), (Date.distantFuture, "forever")] {
      var before = Recorder()
      _ = before.pause(until: until, now: at(0))
      expect(before.savedPause(at: at(1)) == saved, "\(before.savedPause(at: at(1)) ?? "none")")
      let status = try! JSONSerialization.data(withJSONObject: ["pausedUntil": before.savedPause(at: at(1))!])
      var inside = Recorder()
      inside.restore(status: status, now: at(1800), known: settings.callPrograms)
      expect(inside.pausedUntil == until && run(&inside, 1800, 1900, call: true).isEmpty)
      var after = Recorder()
      after.restore(status: status, now: at(3601), known: settings.callPrograms)
      let effects = run(&after, 3601, 3603, call: true)
      expect(begins(effects) == (saved == "forever" ? 0 : 1) && after.paused(at: at(3601)) == (saved == "forever"), "\(saved): \(effects)")
    }
  }

  test("a refusal outlives the app, until the call has been quiet for 20 seconds") {
    var before = Recorder()
    _ = run(&before, 0, 10, call: true)
    _ = before.skip(now: at(10), known: settings.callPrograms)
    let status = try! JSONSerialization.data(withJSONObject: ["leftAlone": before.savedRefusals()])
    var after = Recorder()
    after.restore(status: status, now: at(100), known: settings.callPrograms)
    expect(begins(run(&after, 100, 200, call: true)) == 0 && after.savedRefusals().count == 1)
    _ = run(&after, 200, 222, call: false)
    expect(after.savedRefusals().isEmpty && begins(run(&after, 222, 226, call: true)) == 1)
  }

  test("a track that did not start is tried again every five seconds, and the piece of the other stays due") {
    var r = Recorder()
    _ = r.tick(moment(0, call: true))
    r.started(.mic, ok: false)
    r.started(.app, ok: true)
    let tries = run(&r, 2, 12, call: true).compactMap { effect -> [Track]? in if case .piece(let tracks, _, _, _) = effect { return tracks }; return nil }
    expect(tries == [[.mic]], "\(tries)")
    r.started(.mic, ok: true)
    let pieces = run(&r, 12, 302, call: true).compactMap { effect -> [Track]? in if case .piece(let tracks, _, _, _) = effect { return tracks }; return nil }
    expect(pieces == [Track.allCases], "\(pieces)")
  }

  test("a call of 29 seconds is dropped, one of 31 is kept, and ends when it was last heard") {
    for (length, kept) in [(29.0, false), (31.0, true)] {
      var r = Recorder()
      var effects = [r.tick(moment(0, call: true)), r.tick(moment(length, call: true))].flatMap { $0 }
      effects += run(&r, length + 2, length + 30, call: false)
      expect(ending(effects) == [kept ? .finish(ended: at(length)) : .discard], "\(length): \(ending(effects))")
      expect(r.current == nil)
    }
  }

  test("a call ends after 20 seconds without the microphone, not before") {
    var r = Recorder()
    _ = run(&r, 0, 62, call: true)
    expect(ending(run(&r, 62, 80, call: false)).isEmpty)
    expect(ending(r.tick(moment(80, call: false))) == [.finish(ended: at(60))])
  }

  test("a call begins both tracks, of its program's sound, and five minutes later a new piece") {
    var r = Recorder()
    let first = r.tick(moment(0, call: true))
    expect(first == [.begin(area: "Work", program: settings.callPrograms[0], started: at(0)), .piece(tracks: [.mic, .app], number: 1, at: 0, others: [7]), .noteTitles], "\(first)")
    let later = run(&r, 2, 302, call: true).filter { $0 != .noteTitles }
    expect(later == [.piece(tracks: [.mic, .app], number: 2, at: 300, others: [7])], "\(later)")
  }

  test("a new device or a new sound process begins a new piece of that track") {
    var r = Recorder()
    _ = r.tick(moment(0, call: true))
    expect(r.deviceChanged(.mic, now: at(5)) == [.piece(tracks: [.mic], number: 2, at: 5, others: [7])])
    let moved = r.tick(moment(6, call: true, id: 9))
    expect(moved == [.piece(tracks: [.app], number: 3, at: 6, others: [9])], "\(moved)")
  }

  test("Do not record this meeting: a device change after it does nothing, and the call is left alone until it has ended") {
    var r = Recorder()
    _ = run(&r, 0, 10, call: true)
    expect(r.skip(now: at(10), known: settings.callPrograms) == [.discard])
    expect(r.deviceChanged(.mic, now: at(11)).isEmpty)
    expect(r.deviceChanged(.app, now: at(11)).isEmpty)
    expect(begins(run(&r, 12, 60, call: true)) == 0)
    expect(begins(run(&r, 60, 70, call: false)) == 0)
    expect(begins(run(&r, 70, 90, call: true)) == 0, "a silence shorter than 20 seconds is the same call")
    _ = run(&r, 90, 120, call: false)
    expect(begins(r.tick(moment(120, call: true))) == 1)
  }

  test("a pause ends and keeps a short recording, records no calls, and runs out") {
    var r = Recorder()
    _ = run(&r, 0, 10, call: true)
    expect(r.pause(until: at(3610), now: at(10)) == [.finish(ended: at(10))])
    expect(begins(run(&r, 12, 100, call: true)) == 0)
    expect(r.paused(at: at(100)))
    expect(begins(r.tick(moment(3612, call: true))) == 1)
    _ = r.pause(until: .distantFuture, now: at(3613))
    r.resume()
    expect(begins(r.tick(moment(3614, call: true))) == 1)
  }

  test("by hand: all sound of the Mac, also while paused, and a short one is kept") {
    var r = Recorder()
    _ = r.pause(until: .distantFuture, now: at(0))
    let effects = r.record(area: "Private", now: at(0), mayRecord: true)
    expect(effects == [.begin(area: "Private", program: nil, started: at(0)), .piece(tracks: [.mic, .app], number: 1, at: 0, others: nil)], "\(effects)")
    expect(r.stop(now: at(5)) == [.finish(ended: at(5))])
  }

  test("nothing is recorded without setup or with the microphone refused, nor with recordCalls off") {
    var r = Recorder()
    expect(run(&r, 0, 20, call: true, may: false).isEmpty)
    expect(r.record(area: "Work", now: at(20), mayRecord: false).isEmpty)
    var off = settings
    off.recordCalls = false
    expect(r.tick(Moment(now: at(22), processes: moment(22, call: true).processes, settings: off, mayRecord: true)).isEmpty)
  }

  test("a track that cannot be recorded, or a full disk, is told until it works again") {
    var r = Recorder()
    _ = r.tick(moment(0, call: true))
    r.started(.mic, ok: false)
    expect(r.failure == .noMicrophone)
    r.started(.mic, ok: true)
    r.started(.app, ok: false)
    expect(r.failure == .noOthers)
    r.diskIsFull()
    expect(r.failure == .diskFull)
    r.started(.app, ok: true)
    expect(r.failure == nil)
  }

  test("when nothing of a call can be recorded it is not tried again; a folder that could not be made is") {
    var r = Recorder()
    _ = r.tick(moment(0, call: true))
    r.abandon(now: at(0))
    expect(begins(run(&r, 2, 40, call: true)) == 0)
    var full = Recorder()
    _ = full.tick(moment(0, call: true))
    full.notBegun()
    expect(begins(full.tick(moment(2, call: true))) == 1)
  }
}
