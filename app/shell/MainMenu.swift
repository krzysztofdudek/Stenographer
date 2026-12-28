// The menu bar of the app while its window is open. Without it ⌘C, ⌘V, ⌘W do nothing in the window. No Quit: the next
// meeting would be missed.
import AppKit

public func mainMenu() -> (main: NSMenu, windows: NSMenu) {
  let main = NSMenu()
  func under(_ title: String) -> NSMenu {
    let item = NSMenuItem(); main.addItem(item)
    let menu = NSMenu(title: title); item.submenu = menu
    return menu
  }
  let app = under("Stenographer")
  app.addItem(withTitle: "Hide Stenographer", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
  app.addItem(withTitle: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
  let edit = under("Edit")
  edit.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
  edit.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
  edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
  edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
  edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
  let windows = under("Window")
  windows.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
  windows.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
  let full = NSMenuItem(title: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
  full.keyEquivalentModifierMask = [.control, .command]; windows.addItem(full)
  return (main, windows)
}
