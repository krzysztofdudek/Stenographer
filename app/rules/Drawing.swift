// The drawings of Icon.svg, each taken out as a picture of its own, and what keeps another file from taking its place.
import Foundation

public let drawingNames = ["app", "idle", "recording", "transcribing", "paused", "failed"]

public struct DrawingFault: Error, Equatable {
  public let why: String
  public init(_ why: String) { self.why = why }
}

// A drawing taken out loses what stands beside it, and a shape that names it turns black without a word.
private let pointed = try! NSRegularExpression(pattern: #"url\(\s*["']?\s*#([^"')\s]+)"#)

private func elements(of node: XMLNode) -> [XMLElement] {
  ((node as? XMLElement).map { [$0] } ?? []) + (node.children ?? []).flatMap(elements(of:))
}

private func points(of element: XMLElement) -> [String] {
  var found: [String] = []
  let texts = (element.attributes ?? []).map { ($0.localName ?? "", $0.stringValue ?? "") }
    + (element.localName == "style" ? [("", element.stringValue ?? "")] : [])
  for (name, text) in texts {
    if name == "href", text.hasPrefix("#") { found.append(String(text.dropFirst())) }
    for match in pointed.matches(in: text, range: NSRange(text.startIndex..., in: text)) {
      if let range = Range(match.range(at: 1), in: text) { found.append(String(text[range])) }
    }
  }
  return found
}

public func drawings(_ text: String) -> Result<[String: Data], DrawingFault> {
  guard let document = try? XMLDocument(xmlString: text), let root = document.rootElement() else { return .failure(DrawingFault("Icon.svg cannot be read")) }
  var out: [String: Data] = [:]
  for name in drawingNames {
    let named = elements(of: root).filter { $0.localName == "svg" && $0.attribute(forName: "id")?.stringValue == name }
    if named.isEmpty { return .failure(DrawingFault("Icon.svg has no drawing named \(name)")) }
    if named.count > 1 { return .failure(DrawingFault("Icon.svg has more than one drawing named \(name)")) }
    let box = (named[0].attribute(forName: "viewBox")?.stringValue ?? "").split { " ,\n\t".contains($0) }.compactMap { Double($0) }
    guard box.count == 4, box[2] > 0, box[3] > 0 else { return .failure(DrawingFault("Icon.svg: the drawing \(name) has no viewBox")) }
    let inside = elements(of: named[0])
    let held = Set(inside.compactMap { $0.attribute(forName: "id")?.stringValue })
    if let lost = inside.flatMap(points(of:)).first(where: { !held.contains($0) }) {
      return .failure(DrawingFault("Icon.svg: the drawing \(name) names #\(lost), which it does not hold"))
    }
    // Detached first: a namespace added to an element of the document crashes XMLElement.
    let part = named[0].copy() as! XMLElement
    for place in ["x", "y", "width", "height"] { part.removeAttribute(forName: place) }
    part.addAttribute(XMLNode.attribute(withName: "width", stringValue: String(box[2])) as! XMLNode)
    part.addAttribute(XMLNode.attribute(withName: "height", stringValue: String(box[3])) as! XMLNode)
    for space in root.namespaces ?? [] where part.namespace(forPrefix: space.name ?? "") == nil { part.addNamespace(space.copy() as! XMLNode) }
    out[name] = Data(part.xmlString.utf8)
  }
  return .success(out)
}
