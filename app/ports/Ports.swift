// What the app needs from the Mac. Everything answers on the main thread.
import AppKit
import AppRules

public struct Paths {
  public let base: URL
  public init(base: URL) { self.base = base }
  public var config: URL { base.appendingPathComponent("config/config.json") }
  public var glossary: URL { base.appendingPathComponent("config/glossary.txt") }
  public var data: URL { base.appendingPathComponent("data") }
  public var meetings: URL { data.appendingPathComponent("meetings") }
  public var status: URL { data.appendingPathComponent("status.json") }
  public var setupDone: URL { data.appendingPathComponent("setup-done") }
  public var modelsReady: URL { base.appendingPathComponent("cache/models/ready") }
}

public protocol Clock {
  func now() -> Date
  var zone: TimeZone { get }
  func newId() -> String
  func every(_ seconds: TimeInterval, _ block: @escaping () -> Void)
  func after(_ seconds: TimeInterval, _ block: @escaping () -> Void)
}

public struct SoundFailure: Error, Equatable {
  public let diskFull: Bool
  public let why: String
  public init(diskFull: Bool, why: String) { self.diskFull = diskFull; self.why = why }
}

public protocol Recording: AnyObject {
  var failure: SoundFailure? { get } // why it stopped writing, if it did
  func stop()
}

public protocol Sound {
  func processes() -> [Heard]
  // `changed`: the device or its rate is another; one file has one rate, so a new piece is due.
  func microphone(to file: URL, changed: @escaping () -> Void) -> Result<Recording, SoundFailure>
  // The sound of these processes, or all sound of the Mac for nil.
  func others(_ processes: [UInt32]?, to file: URL, changed: @escaping () -> Void) -> Result<Recording, SoundFailure>
}

public protocol Titles {
  func titles(of program: CallProgram) -> [String]
}

public enum MicrophonePermission { case allowed, refused, notAsked }

public protocol Permissions {
  var microphone: MicrophonePermission { get }
  var accessibility: Bool { get }
  // macOS asks for the microphone, the system audio and Accessibility.
  func request(_ done: @escaping () -> Void)
}

public struct FileFailure: Error {
  public let diskFull: Bool
  public let why: String
  public init(diskFull: Bool, why: String) { self.diskFull = diskFull; self.why = why }
}

public protocol Files {
  func read(_ file: URL) -> Data?
  // Whole or not at all.
  func write(_ data: Data, to file: URL) -> Result<Void, FileFailure>
  func makeFolder(_ folder: URL) -> Result<Void, FileFailure>
  func exists(_ file: URL) -> Bool
  func folders(in folder: URL) -> [URL]
  func modified(_ file: URL) -> Date?
  func remove(_ file: URL)
}

public protocol Server: AnyObject {
  // One line back to what the server has asked; nothing happens when it has ended.
  func answer(_ line: String)
  func stop()
}

public protocol Commands {
  func run(_ words: [String], ended: @escaping (Int32) -> Void)
  // `asked` gets each line of the server's output that begins with `{` (test/messages/asks.json).
  func serve(port: Int, asked: @escaping (String) -> Void, ended: @escaping (Int32) -> Void) -> Server
  func answers(port: Int, _ reply: @escaping (Bool) -> Void)
}

// The screen. The made-up one keeps what it is given and shows nothing.
public protocol Desk {
  func show(_ menu: NSMenu, _ icon: NSImage)
  func ask(title: String, text: String, buttons: [String]) -> Int
  func open(_ file: URL)
  func present(_ window: NSWindow, dockIcon: NSImage)
  func dismissed()
  // Run outside the main queue's blocks: a sheet opened from one would hold up every other until it is closed.
  func later(_ block: @escaping () -> Void)
}

public struct Ports {
  public let clock: Clock, sound: Sound, titles: Titles, permissions: Permissions, files: Files, commands: Commands, desk: Desk
  public init(clock: Clock, sound: Sound, titles: Titles, permissions: Permissions, files: Files, commands: Commands, desk: Desk) {
    self.clock = clock; self.sound = sound; self.titles = titles; self.permissions = permissions; self.files = files; self.commands = commands; self.desk = desk
  }
}
