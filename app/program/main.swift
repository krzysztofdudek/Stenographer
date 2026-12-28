// The menu bar app: hands the real sides to the shell.
//   Stenographer                        the menu bar app
//   Stenographer --test-window <port>   opens the window on a page served at that port, goes through full screen, zoom,
//                                       minimise and close, prints what it saw, and quits; records nothing
//   Stenographer --icon <folder>       writes the sizes of the app's icon there, for iconutil; says what Icon.svg lacks
//   Stenographer --test-commands <port>   serves and runs the command of STENOGRAPHER_HOME through the real side and prints
//                                       what happens; no window, nothing recorded
import AppKit
import AppShell
import AppPorts
import AppMac

// Whatever the app writes, and the command it starts, is readable by the account alone.
umask(0o077)

let base: URL = {
  if let moved = ProcessInfo.processInfo.environment["STENOGRAPHER_HOME"], !moved.isEmpty { return URL(fileURLWithPath: moved) }
  return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".oma/stenographer")
}()
let paths = Paths(base: base)
let args = CommandLine.arguments

// --test-window <port>: the window on a page another server gives, taken through what a person does with
// it, each step printed as ok or FAIL. Records nothing and starts no server.
final class WindowCheck: NSObject, NSApplicationDelegate {
  private let window: MeetingsWindow
  private var failed = false

  init(port: Int, icons: Icons) { window = MeetingsWindow(port: port, clock: MacClock(), desk: MacDesk(), dockIcon: icons.app) }

  private func see(_ what: String, _ ok: Bool) { print("\(ok ? "ok  " : "FAIL") \(what)"); if !ok { failed = true } }
  private func after(_ seconds: Double, _ step: @escaping () -> Void) { DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: step) }

  func applicationDidFinishLaunching(_ notification: Notification) {
    see("starts in the menu bar only", NSApp.activationPolicy() == .accessory)
    window.show()
    after(2) { [self] in
      guard let w = window.window else { see("window opened", false); return finish() }
      see("window opened and in front", w.isVisible && w.isKeyWindow)
      see("an ordinary app while it is open (Dock icon, ⌘Tab)", NSApp.activationPolicy() == .regular)
      see("on the desktop in front", w.isOnActiveSpace)
      see("may go full screen", w.collectionBehavior.contains(.fullScreenPrimary))
      w.toggleFullScreen(nil)
      after(3) { [self] in
        see("full screen, on a desktop of its own", w.styleMask.contains(.fullScreen))
        w.toggleFullScreen(nil)
        after(3) { [self] in
          see("back from full screen", !w.styleMask.contains(.fullScreen))
          let before = w.frame
          w.zoom(nil)
          after(1.5) { [self] in
            let screen = w.screen?.visibleFrame ?? .zero
            see("zoom fills the screen", w.frame.width >= screen.width - 2 && w.frame.height >= screen.height - 40)
            w.setFrame(before, display: true)
            w.miniaturize(nil)
            after(2) { [self] in
              see("minimised to the Dock", w.isMiniaturized)
              _ = NSApp.delegate?.applicationShouldHandleReopen?(NSApp, hasVisibleWindows: false)
              window.show()
              after(2) { [self] in
                see("back from the Dock", !w.isMiniaturized && w.isVisible)
                w.performClose(nil)
                after(1.5) { [self] in
                  see("closed, the app is the menu bar's again", !w.isVisible && NSApp.activationPolicy() == .accessory)
                  finish()
                }
              }
            }
          }
        }
      }
    }
  }

  private func finish() { exit(failed ? 1 : 0) }
}

// A file the bundle holds; without it there is no app.
func bundled(_ name: String, _ type: String) -> String {
  if let url = Bundle.main.url(forResource: name, withExtension: type), let text = try? String(contentsOf: url, encoding: .utf8) { return text }
  print("\(name).\(type) is missing from the app")
  exit(1)
}

func icons() -> Icons {
  do { return try Icons(bundled("Icon", "svg")) }
  catch {
    print((error as? IconsRefused)?.why ?? error.localizedDescription)
    exit(1)
  }
}

// Answers each ask with the ask itself; the second is the last, and the server is stopped after its answer.
if args.count > 2 && args[1] == "--test-commands", let port = Int(args[2]) {
  let commands = MacCommands(base: base)
  var server: Server?
  server = commands.serve(port: port, asked: { line in
    print("asked \(line)")
    server?.answer("{\"heard\":\(line)}")
    if line.contains("\"n\":2") { server?.stop() }
  }) { status in
    print("ended \(status)")
    server?.answer("{}")
    commands.run(["after", "it"]) { status in print("run \(status)"); exit(0) }
  }
  RunLoop.main.run()
}

if args.count > 2 && args[1] == "--icon" {
  let folder = URL(fileURLWithPath: args[2])
  do {
    let files = icons().iconSet()
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    for (name, data) in files { try data.write(to: folder.appendingPathComponent(name)) }
  } catch {
    print("the icon could not be written: \(error.localizedDescription)")
    exit(1)
  }
  exit(0)
}

if args.count > 2 && args[1] == "--test-window", let port = Int(args[2]) {
  let check = WindowCheck(port: port, icons: icons())
  NSApplication.shared.delegate = check
  NSApplication.shared.setActivationPolicy(.accessory)
  NSApplication.shared.run()
}

if args.count > 1 && args[1].hasPrefix("--") {
  print("unknown words: \(args.dropFirst().joined(separator: " "))")
  exit(2)
}

let defaults = bundled("defaults", "json")

final class Delegate: NSObject, NSApplicationDelegate {
  let shell: Shell
  init(_ shell: Shell) { self.shell = shell }
  func applicationDidFinishLaunching(_ notification: Notification) { shell.start() }
  func applicationWillTerminate(_ notification: Notification) { shell.stop() }
  // A click on the Dock icon while the window is open (also minimised) brings it back.
  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool { shell.openWindow(); return true }
}

let shell = Shell(ports: Ports(clock: MacClock(), sound: MacSound(), titles: MacTitles(), permissions: MacPermissions(),
                               files: MacFiles(), commands: MacCommands(base: base), desk: MacDesk()),
                  paths: paths, defaults: defaults, icons: icons(), pid: ProcessInfo.processInfo.processIdentifier)
let application = NSApplication.shared
let delegate = Delegate(shell)
application.delegate = delegate
application.setActivationPolicy(.accessory)
let menus = mainMenu()
application.mainMenu = menus.main
application.windowsMenu = menus.windows
application.run()
