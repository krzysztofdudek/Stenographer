// The pictures of Icon.svg: the Dock icon while the window is open, the menu bar's five states, and the sizes of the
// app's own icon. macOS draws them at whatever size they are shown.
import AppKit
import AppRules

public struct IconsRefused: Error { public let why: String }

public struct Icons {
  private let pictures: [String: NSImage]
  public var app: NSImage { pictures["app"]! }

  public init(_ drawing: String) throws {
    var pictures: [String: NSImage] = [:]
    let parts: [String: Data]
    switch drawings(drawing) {
    case .success(let found): parts = found
    case .failure(let fault): throw IconsRefused(why: fault.why)
    }
    for (name, data) in parts {
      // Drawn once, small, to see that there is something to show.
      guard let picture = NSImage(data: data), let seen = bitmap(picture, 32), drawn(seen) else { throw IconsRefused(why: "Icon.svg: the drawing \(name) cannot be drawn") }
      let side: CGFloat = name == "app" ? 512 : 18
      picture.size = NSSize(width: side, height: side)
      picture.isTemplate = name != "app"
      pictures[name] = picture
    }
    self.pictures = pictures
  }

  func menuBar(_ state: IconState) -> NSImage { pictures["\(state)"]! }

  // The files iconutil joins.
  public func iconSet() -> [String: Data] {
    var files: [String: Data] = [:]
    for size in [16, 32, 128, 256, 512] {
      for (scale, mark) in [(1, ""), (2, "@2x")] {
        files["icon_\(size)x\(size)\(mark).png"] = bitmap(app, size * scale)?.representation(using: .png, properties: [:])
      }
    }
    return files
  }
}

private func bitmap(_ picture: NSImage, _ pixels: Int) -> NSBitmapImageRep? {
  guard let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels, bitsPerSample: 8, samplesPerPixel: 4,
                                   hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0),
        let context = NSGraphicsContext(bitmapImageRep: rep) else { return nil }
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = context
  picture.draw(in: NSRect(x: 0, y: 0, width: pixels, height: pixels))
  NSGraphicsContext.restoreGraphicsState()
  return rep
}

private func drawn(_ rep: NSBitmapImageRep) -> Bool {
  (0..<rep.pixelsHigh).contains { y in (0..<rep.pixelsWide).contains { x in (rep.colorAt(x: x, y: y)?.alphaComponent ?? 0) > 0 } }
}
