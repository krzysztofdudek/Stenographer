// The made-up screen: it keeps what it is given. Menu and window are put on the real one only when the world says `show`.
import AppKit
import WebKit
import AppPorts

final class MadeUpDesk: Desk {
  private let world: World
  private var item: NSStatusItem?
  private(set) var menu: NSMenu?
  private(set) var page: WebPage?
  // What the sheet of the request at hand said, and the button that request names.
  var sheet: [String: Any]?
  var button: String?
  init(_ world: World) { self.world = world }

  func show(_ menu: NSMenu, _ icon: NSImage) {
    self.menu = menu
    guard world.show else { return }
    if item == nil { item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength) }
    item?.menu = menu
    item?.button?.image = icon
  }

  // The sheet itself is never shown: the world answers it.
  func ask(title: String, text: String, buttons: [String]) -> Int {
    let pressed = button.flatMap { buttons.firstIndex(of: $0) } ?? 0
    sheet = ["title": title, "text": text, "buttons": buttons, "pressed": buttons[pressed]]
    return pressed
  }

  func open(_ file: URL) { world.call("open", ["file": file.path]) }

  func present(_ window: NSWindow, dockIcon: NSImage) {
    if let web = window.contentView as? WKWebView, page?.web !== web { page = WebPage(web, silent: !world.show, zone: world.zone.identifier) }
    world.call("present")
    guard world.show else { return }
    NSApp.setActivationPolicy(.regular)
    NSApp.applicationIconImage = dockIcon
    NSApp.activate(ignoringOtherApps: true)
    window.makeKeyAndOrderFront(nil)
  }

  func dismissed() { if world.show { NSApp.setActivationPolicy(.accessory) } }

  // Nothing here holds anything up, and the answer of the request has to hold the sheet.
  func later(_ block: @escaping () -> Void) { block() }
}
