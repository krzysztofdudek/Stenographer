import Foundation
import AppRules

private func file(_ names: [String], inside: String = "") -> String {
  "<svg xmlns=\"http://www.w3.org/2000/svg\">" + names.map { "<svg id=\"\($0)\" viewBox=\"0 0 18 18\">\($0 == "paused" ? inside : "")<rect width=\"9\" height=\"9\"/></svg>" }.joined() + "</svg>"
}

private func fault(_ text: String) -> String? {
  if case .failure(let fault) = drawings(text) { return fault.why }
  return nil
}

func drawingTests() {
  test("the drawing in the repository holds the six, and each stands on its own") {
    guard case .success(let parts) = drawings(read("app/drawing/Icon.svg")) else { return expect(false, fault(read("app/drawing/Icon.svg")) ?? "") }
    expect(parts.keys.sorted() == drawingNames.sorted())
    for (name, part) in parts { expect(String(decoding: part, as: UTF8.self).contains("xmlns"), name) }
  }

  test("a file without one of the names, or with one twice, is refused and the name said") {
    expect(fault(file(drawingNames)) == nil)
    expect(fault(file(drawingNames.filter { $0 != "paused" })) == "Icon.svg has no drawing named paused")
    expect(fault(file(drawingNames + ["idle"])) == "Icon.svg has more than one drawing named idle")
    expect(fault("not a drawing") == "Icon.svg cannot be read")
  }

  test("a #name that its drawing does not hold is refused, one it holds is not") {
    for points in ["fill=\"url(#far)\"", "fill=\"url('#far')\"", "href=\"#far\""] {
      expect(fault(file(drawingNames, inside: "<use \(points)/>")) == "Icon.svg: the drawing paused names #far, which it does not hold", points)
      expect(fault(file(drawingNames, inside: "<g id=\"far\"/><use \(points)/>")) == nil, points)
    }
    expect(fault(file(drawingNames, inside: "<style>rect { fill: url(#far) }</style>")) != nil)
    expect(fault(file(drawingNames, inside: "<rect fill=\"#fa0\"/>")) == nil)
  }
}
