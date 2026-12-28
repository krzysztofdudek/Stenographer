// The real screen: the icon in the menu bar, the sheet, the window.
import AppKit
import AppPorts

public final class MacDesk: Desk {
  private var item: NSStatusItem?

  public init() {}

  public func show(_ menu: NSMenu, _ icon: NSImage) {
    if item == nil { item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength) }
    item?.menu = menu
    item?.button?.image = icon
  }

  public func ask(title: String, text: String, buttons: [String]) -> Int {
    let alert = NSAlert()
    alert.messageText = title
    alert.informativeText = text
    buttons.forEach { alert.addButton(withTitle: $0) }
    NSApp.activate(ignoringOtherApps: true)
    return alert.runModal().rawValue - NSApplication.ModalResponse.alertFirstButtonReturn.rawValue
  }

  public func open(_ file: URL) { NSWorkspace.shared.open(file) }

  // While the window is open the app is an ordinary one, with a Dock icon: an accessory app's window joins whatever Space
  // is in front, cannot be moved to another desktop, has nowhere to minimise to and no full screen.
  public func present(_ window: NSWindow, dockIcon: NSImage) {
    if NSApp.activationPolicy() != .regular { NSApp.setActivationPolicy(.regular); NSApp.applicationIconImage = dockIcon }
    if window.isMiniaturized { window.deminiaturize(nil) }
    NSApp.activate(ignoringOtherApps: true)
    window.makeKeyAndOrderFront(nil)
  }

  public func dismissed() { NSApp.setActivationPolicy(.accessory) }

  public func later(_ block: @escaping () -> Void) {
    RunLoop.main.perform(inModes: [.common], block: block)
    CFRunLoopWakeUp(CFRunLoopGetMain())
  }
}
