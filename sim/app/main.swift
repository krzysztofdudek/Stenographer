// The made-up app, oma.stenographer.trial: the real shell and rules on made-up sides, one JSON object per line.
// The agreement is test/messages/trial.json.
import AppKit
import AppRules
import AppPorts
import AppShell

final class Trial {
  private let world = World()
  private lazy var clock = MadeUpClock(world)
  private lazy var sound = MadeUpSound(world)
  private lazy var permissions = MadeUpPermissions(world)
  private lazy var commands = MadeUpCommands(world)
  private lazy var desk = MadeUpDesk(world)
  private var shell: Shell?

  // `done` is called once, when the answer has been written.
  func take(_ request: [String: Any], _ done: @escaping () -> Void) {
    let n = request["n"] as? Int ?? 0
    func answer(_ rest: [String: Any] = ["ok": true]) { say(rest.merging(["n": n]) { $1 }); done() }
    func refuse(_ why: String) { answer(["error": why]) }
    func moved() {
      var rest: [String: Any] = ["ok": true]
      if let next = clock.next { rest["next"] = isoTime(next) }
      answer(rest)
    }
    let word = request["do"] as? String ?? ""
    if word == "start" {
      guard shell == nil else { return refuse("already started") }
      return start(request) ? moved() : refuse("start lacks what it needs")
    }
    guard let shell = shell else { return refuse("not started") }
    switch word {
    case "at":
      guard let now = (request["now"] as? String).flatMap(readTime) else { return refuse("no time") }
      clock.move(to: now)
      moved()
    case "processes":
      let list = request["processes"] as? [[String: Any]] ?? []
      world.processes = list.map { Heard(id: ($0["id"] as? NSNumber)?.uint32Value ?? 0, bundle: $0["bundle"] as? String ?? "", input: $0["input"] as? Bool ?? false) }
      answer()
    case "titles":
      world.titles = request["titles"] as? [String: [String]] ?? [:]
      answer()
    case "permissions":
      take(permissions: request)
      if request["answered"] as? Bool == true { permissions.answered() }
      answer()
    case "device-changed":
      guard let track = (request["track"] as? String).flatMap(Track.init) else { return refuse("no such track") }
      sound.deviceChanged(track)
      answer()
    case "sound-fails":
      for track in Track.allCases {
        let failure = request[track.rawValue] as? [String: Any]
        world.soundFails[track] = failure.map { SoundFailure(diskFull: $0["diskFull"] as? Bool ?? false, why: $0["why"] as? String ?? "") }
      }
      answer()
    case "disk":
      world.diskFull = request["full"] as? Bool ?? false
      answer()
    case "ended":
      guard let id = request["id"] as? Int, let exit = request["exit"] as? Int, commands.ended(id, Int32(exit)) else { return refuse("no such run") }
      answer()
    case "page-server":
      if let yes = request["answers"] as? Bool { commands.pageAnswers(yes) }
      else if let exit = request["ended"] as? Int { guard commands.pageEnded(Int32(exit)) else { return refuse("no page server") } }
      answer()
    case "look-menu":
      guard let menu = desk.menu else { return refuse("no menu") }
      menu.delegate?.menuNeedsUpdate?(menu)
      answer(["menu": read(menu)])
    case "choose":
      let path = request["path"] as? [String] ?? []
      guard let item = find(path) else { return refuse("no menu item: \(path.joined(separator: " ▸ "))") }
      desk.sheet = nil
      desk.button = request["button"] as? String
      _ = NSApp.sendAction(item.action!, to: item.target, from: item)
      answer(desk.sheet.map { ["ok": true, "sheet": $0] } ?? ["ok": true])
    case "asked":
      guard let ask = request["ask"] as? [String: Any], let line = try? JSONSerialization.data(withJSONObject: ask) else { return refuse("no ask") }
      desk.sheet = nil
      desk.button = request["button"] as? String
      guard let lines = commands.asked(String(decoding: line, as: UTF8.self)) else { return refuse("no page server") }
      guard let first = lines.first, let said = try? JSONSerialization.jsonObject(with: Data(first.utf8)) else { return refuse("no answer") }
      var rest: [String: Any] = ["answer": said]
      if let sheet = desk.sheet { rest["sheet"] = sheet }
      answer(rest)
    case "key":
      guard let page = desk.page else { return refuse("no window") }
      page.key(request["key"] as? String ?? "") { done in done == nil ? refuse("the page has not loaded") : answer() }
    case "look-page":
      guard let page = desk.page else { return refuse("no window") }
      page.look { seen in
        guard let seen = seen else { return refuse("the page has not loaded") }
        answer(["page": seen])
      }
    case "press", "type":
      guard let page = desk.page else { return refuse("no window") }
      let value = request[word == "press" ? "control" : "text"] as? String ?? ""
      let after: (Bool?) -> Void = { done in
        switch done {
        case true: answer()
        case false: refuse(word == "press" ? "no control: \(value)" : "no field has the focus")
        default: refuse("the page has not loaded")
        }
      }
      if word == "press" { page.press(value, after) } else { page.type(value, after) }
    case "quit":
      shell.stop()
      answer()
      exit(0)
    default:
      refuse("unknown: \(word)")
    }
  }

  private func take(permissions request: [String: Any]) {
    switch request["microphone"] as? String {
    case "allowed": world.microphone = .allowed
    case "refused": world.microphone = .refused
    case "notAsked": world.microphone = .notAsked
    default: break
    }
    if let accessibility = request["accessibility"] as? Bool { world.accessibility = accessibility }
  }

  private func start(_ request: [String: Any]) -> Bool {
    guard let base = request["base"] as? String, let file = request["defaults"] as? String,
          let defaults = try? String(contentsOfFile: file, encoding: .utf8),
          let now = (request["now"] as? String).flatMap(readTime),
          let zone = (request["zone"] as? String).flatMap(TimeZone.init(identifier:)),
          let icon = request["icon"] as? String, let drawing = try? String(contentsOfFile: icon, encoding: .utf8),
          let icons = try? Icons(drawing) else { return false }
    world.now = now
    world.zone = zone
    world.seed = request["seed"] as? Int ?? 0
    world.pid = Int32(request["pid"] as? Int ?? 0)
    world.show = request["show"] as? Bool ?? false
    take(permissions: request)
    if world.show { NSApp.setActivationPolicy(.accessory) }
    clock.moved = { [unowned self] in sound.written() }
    let shell = Shell(ports: Ports(clock: clock, sound: sound, titles: MadeUpTitles(world: world), permissions: permissions,
                                   files: MadeUpFiles(world: world), commands: commands, desk: desk),
                      paths: Paths(base: URL(fileURLWithPath: base, isDirectory: true)), defaults: defaults, icons: icons, pid: world.pid)
    self.shell = shell
    shell.start()
    return true
  }

  private func read(_ menu: NSMenu) -> [[String: Any]] {
    menu.items.map { item in
      if item.isSeparatorItem { return ["separator": true] }
      if let under = item.submenu { return ["item": item.title, "items": read(under)] }
      return [item.action == nil ? "line" : "item": item.title]
    }
  }

  private func find(_ path: [String]) -> NSMenuItem? {
    var menu = desk.menu
    if let menu = menu { menu.delegate?.menuNeedsUpdate?(menu) }
    var found: NSMenuItem?
    for title in path {
      found = menu?.items.first { $0.title == title && ($0.action != nil || $0.submenu != nil) }
      if found == nil { return nil }
      menu = found?.submenu
    }
    return found?.action == nil ? nil : found
  }
}

// Never an app of the Dock or of ⌘Tab, and never the active one, unless the world says `show`.
let application = NSApplication.shared
application.setActivationPolicy(.prohibited)
let trial = Trial()

// One request at a time: the next line is read when the answer is out. The end of the input ends the app.
DispatchQueue.global().async {
  let answered = DispatchSemaphore(value: 0)
  while let line = readLine() {
    guard let request = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any] else {
      DispatchQueue.main.async { say(["n": 0, "error": "not a request"]); answered.signal() }
      answered.wait()
      continue
    }
    DispatchQueue.main.async { trial.take(request) { answered.signal() } }
    answered.wait()
  }
  exit(0)
}
application.run()
