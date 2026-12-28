// The made-up sides of the app's ports. What the app would do to the Mac is told to the world as a call instead.
import AppKit
import AppRules
import AppPorts

final class World {
  var now = Date(timeIntervalSince1970: 0)
  var zone = TimeZone(identifier: "UTC")!
  var seed = 0
  var pid: Int32 = 0
  var show = false
  var processes: [Heard] = []
  var titles: [String: [String]] = [:]
  var microphone = MicrophonePermission.notAsked
  var accessibility = false
  var diskFull = false
  var soundFails: [Track: SoundFailure] = [:]
  func call(_ name: String, _ rest: [String: Any] = [:]) { say(rest.merging(["call": name]) { $1 }) }
}

func say(_ line: [String: Any]) {
  var data = try! JSONSerialization.data(withJSONObject: line, options: [.sortedKeys, .withoutEscapingSlashes])
  data.append(10)
  FileHandle.standardOutput.write(data)
}

// The time stands until a request moves it.
final class MadeUpClock: Clock {
  private struct Due { let at: Date; let order: Int; let every: TimeInterval?; let block: () -> Void }
  private let world: World
  private var waiting: [Due] = []
  private var order = 0
  private var ids = 0
  var moved: () -> Void = {}

  init(_ world: World) { self.world = world }

  func now() -> Date { world.now }
  var zone: TimeZone { world.zone }
  // Another start of the app in the same world must not give an id again.
  func newId() -> String { ids += 1; return "\(world.seed)-\(world.pid)-\(Int(world.now.timeIntervalSince1970))-\(ids)" }
  func every(_ seconds: TimeInterval, _ block: @escaping () -> Void) { wait(seconds, seconds, block) }
  func after(_ seconds: TimeInterval, _ block: @escaping () -> Void) { wait(seconds, nil, block) }

  private func wait(_ seconds: TimeInterval, _ every: TimeInterval?, _ block: @escaping () -> Void) {
    order += 1
    waiting.append(Due(at: world.now.addingTimeInterval(seconds), order: order, every: every, block: block))
  }

  private var first: Int? { waiting.indices.min { (waiting[$0].at, waiting[$0].order) < (waiting[$1].at, waiting[$1].order) } }

  var next: Date? { first.map { waiting[$0].at } }

  func move(to target: Date) {
    while let i = first, waiting[i].at <= target {
      let due = waiting.remove(at: i)
      world.now = max(world.now, due.at)
      if let every = due.every { wait(every, every, due.block) }
      moved()
      due.block()
    }
    world.now = max(world.now, target)
    moved()
  }
}

final class MadeUpRecording: Recording {
  let file: URL
  private let world: World
  private(set) var open = true
  var changed: () -> Void
  init(_ file: URL, _ world: World, changed: @escaping () -> Void) { self.file = file; self.world = world; self.changed = changed }
  var failure: SoundFailure? { world.diskFull ? SoundFailure(diskFull: true, why: "the disk is full") : nil }
  // A real recording writes all the time; after a kill the meeting ends where the file was last written.
  func written() { try? FileManager.default.setAttributes([.modificationDate: world.now], ofItemAtPath: file.path) }
  func stop() {
    guard open else { return }
    written()
    open = false
    world.call("stopped", ["file": file.path])
  }
}

final class MadeUpSound: Sound {
  private let world: World
  private var recordings: [Track: MadeUpRecording] = [:]
  init(_ world: World) { self.world = world }

  func processes() -> [Heard] { world.processes }

  func microphone(to file: URL, changed: @escaping () -> Void) -> Result<Recording, SoundFailure> {
    begin(.mic, file, [:], changed)
  }

  func others(_ processes: [UInt32]?, to file: URL, changed: @escaping () -> Void) -> Result<Recording, SoundFailure> {
    begin(.app, file, ["processes": processes.map { $0 as Any } ?? NSNull()], changed)
  }

  private func begin(_ track: Track, _ file: URL, _ more: [String: Any], _ changed: @escaping () -> Void) -> Result<Recording, SoundFailure> {
    if let failure = world.soundFails[track] { return .failure(failure) }
    if world.diskFull { return .failure(SoundFailure(diskFull: true, why: "the disk is full")) }
    do { try Data().write(to: file) } catch { return .failure(SoundFailure(diskFull: false, why: error.localizedDescription)) }
    let recording = MadeUpRecording(file, world, changed: changed)
    recording.written()
    recordings[track] = recording
    world.call("record", more.merging(["track": track.rawValue, "file": file.path]) { $1 })
    return .success(recording)
  }

  func written() { recordings.values.filter { $0.open }.forEach { $0.written() } }

  func deviceChanged(_ track: Track) {
    if let recording = recordings[track], recording.open { recording.changed() }
  }
}

struct MadeUpTitles: Titles {
  let world: World
  func titles(of program: CallProgram) -> [String] { world.accessibility ? world.titles[program.name] ?? [] : [] }
}

final class MadeUpPermissions: Permissions {
  private let world: World
  private var done: (() -> Void)?
  init(_ world: World) { self.world = world }
  var microphone: MicrophonePermission { world.microphone }
  var accessibility: Bool { world.accessibility }
  func request(_ done: @escaping () -> Void) {
    self.done = done
    world.call("permissions")
  }
  func answered() { done?(); done = nil }
}

// The world's folder on the real disk; only a full disk is made up.
struct MadeUpFiles: Files {
  let world: World
  private let disk = FileManager.default
  private var full: FileFailure { FileFailure(diskFull: true, why: "the disk is full") }

  func read(_ file: URL) -> Data? { try? Data(contentsOf: file) }
  func write(_ data: Data, to file: URL) -> Result<Void, FileFailure> {
    if world.diskFull { return .failure(full) }
    do { try data.write(to: file, options: .atomic); return .success(()) } catch { return .failure(FileFailure(diskFull: false, why: error.localizedDescription)) }
  }
  func makeFolder(_ folder: URL) -> Result<Void, FileFailure> {
    if exists(folder) { return .success(()) }
    if world.diskFull { return .failure(full) }
    do { try disk.createDirectory(at: folder, withIntermediateDirectories: true); return .success(()) } catch { return .failure(FileFailure(diskFull: false, why: error.localizedDescription)) }
  }
  func exists(_ file: URL) -> Bool { disk.fileExists(atPath: file.path) }
  // Paths stay as they were given: a listing by URL would follow links in them.
  func folders(in folder: URL) -> [URL] {
    let names = (try? disk.contentsOfDirectory(atPath: folder.path)) ?? []
    return names.filter { !$0.hasPrefix(".") }.sorted().compactMap { name in
      var isFolder: ObjCBool = false
      let url = folder.appendingPathComponent(name)
      return disk.fileExists(atPath: url.path, isDirectory: &isFolder) && isFolder.boolValue ? url : nil
    }
  }
  func modified(_ file: URL) -> Date? { (try? disk.attributesOfItem(atPath: file.path))?[.modificationDate] as? Date }
  func remove(_ file: URL) { try? disk.removeItem(at: file) }
}

final class MadeUpCommands: Commands {
  private final class Page: Server {
    let asked: (String) -> Void
    let ended: (Int32) -> Void
    let stopped: (Page) -> Void
    var answered: [String] = []
    init(asked: @escaping (String) -> Void, ended: @escaping (Int32) -> Void, stopped: @escaping (Page) -> Void) { self.asked = asked; self.ended = ended; self.stopped = stopped }
    func answer(_ line: String) { answered.append(line) }
    func stop() { stopped(self) }
  }

  private let world: World
  private var runs: [Int: (Int32) -> Void] = [:]
  private var number = 0
  private var page: Page?
  private var answering = false
  init(_ world: World) { self.world = world }

  func run(_ words: [String], ended: @escaping (Int32) -> Void) {
    number += 1
    runs[number] = ended
    world.call("run", ["id": number, "words": words])
  }

  func serve(port: Int, asked: @escaping (String) -> Void, ended: @escaping (Int32) -> Void) -> Server {
    answering = false
    let new = Page(asked: asked, ended: ended) { [weak self] old in
      guard let self = self, self.page === old else { return }
      self.page = nil
      self.world.call("stop-serving")
    }
    page = new
    world.call("serve", ["port": port])
    return new
  }

  func answers(port: Int, _ reply: @escaping (Bool) -> Void) { reply(answering) }

  func ended(_ id: Int, _ exit: Int32) -> Bool {
    guard let ended = runs.removeValue(forKey: id) else { return false }
    ended(exit)
    return true
  }

  // A line of the page server: what the app has answered to it by the time it returns, or nil without a server.
  func asked(_ line: String) -> [String]? {
    guard let page = page else { return nil }
    page.answered = []
    page.asked(line)
    return page.answered
  }

  func pageAnswers(_ yes: Bool) { answering = yes }

  func pageEnded(_ exit: Int32) -> Bool {
    guard let gone = page else { return false }
    page = nil
    answering = false
    gone.ended(exit)
    return true
  }
}
