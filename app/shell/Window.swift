// The window: the page the command serves on 127.0.0.1, in a web view.
import AppKit
import WebKit
import AppPorts

// While the window is open the app is an ordinary one, with a Dock icon: an accessory app's window joins whatever Space is
// in front (even another app's full screen), cannot be moved to another desktop, has nowhere to minimise to and no full
// screen. Closed, the app is the menu bar's again.
public final class MeetingsWindow: NSObject, WKNavigationDelegate, NSWindowDelegate {
  public private(set) var window: NSWindow?
  private var web: WKWebView?
  private let clock: Clock
  private let desk: Desk
  private var port: Int
  private let dockIcon: NSImage
  private var url: URL { URL(string: "http://127.0.0.1:\(port)/")! }

  public init(port: Int, clock: Clock, desk: Desk, dockIcon: NSImage) { self.port = port; self.clock = clock; self.desk = desk; self.dockIcon = dockIcon }

  public func move(to port: Int) {
    guard port != self.port else { return }
    self.port = port
    web?.load(URLRequest(url: url))
  }

  public func show() {
    if window == nil {
      let cfg = WKWebViewConfiguration()
      cfg.mediaTypesRequiringUserActionForPlayback = [] // a click on an utterance plays it at once
      let view = WKWebView(frame: .zero, configuration: cfg)
      view.customUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Stenographer/1.0"
      view.navigationDelegate = self
      view.setValue(false, forKey: "drawsBackground")
      let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1400, height: 900),
                       styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
      w.title = "Stenographer"
      w.titlebarAppearsTransparent = true
      w.titleVisibility = .hidden
      w.appearance = NSAppearance(named: .darkAqua) // the title bar in the page's ink, still there to move the window by
      w.backgroundColor = NSColor(red: 11 / 255, green: 11 / 255, blue: 13 / 255, alpha: 1)
      w.contentView = view
      w.isReleasedWhenClosed = false
      w.minSize = NSSize(width: 980, height: 600)
      w.collectionBehavior = [.managed, .fullScreenPrimary]
      w.delegate = self
      w.center()
      w.setFrameAutosaveName("Stenographer.window")
      window = w; web = view
      view.load(URLRequest(url: url))
    } else if window?.isVisible != true {
      web?.reload() // closing the window keeps its page: opened again, it shows the current one
    }
    desk.present(window!, dockIcon: dockIcon)
  }

  public func windowWillClose(_ notification: Notification) {
    clock.after(0) { [weak self] in self?.desk.dismissed() }
  }

  // The server may still be starting: the page is asked for again a moment later.
  public func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    clock.after(1) { [weak self] in
      guard let self = self else { return }
      webView.load(URLRequest(url: self.url))
    }
  }
}
