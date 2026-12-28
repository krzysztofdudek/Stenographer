// swift-tools-version:5.9
import PackageDescription

let package = Package(
  name: "Stenographer",
  platforms: [.macOS("14.4")],
  targets: [
    .target(name: "AppRules", path: "app/rules"),
    .target(name: "AppPorts", dependencies: ["AppRules"], path: "app/ports"),
    .target(name: "AppShell", dependencies: ["AppRules", "AppPorts"], path: "app/shell"),
    .target(name: "AppMac", dependencies: ["AppRules", "AppPorts"], path: "app/mac"),
    .executableTarget(name: "Stenographer", dependencies: ["AppShell", "AppPorts", "AppMac"], path: "app/program", exclude: ["capture"]),
    // For a developer alone: up does not build it, so no installed program records on a word from outside.
    .executableTarget(name: "stenographer-capture", dependencies: ["AppPorts", "AppMac"], path: "app/program/capture"),
    .executableTarget(name: "oma.stenographer.trial", dependencies: ["AppRules", "AppPorts", "AppShell"], path: "sim/app"),
    .executableTarget(name: "app-test", dependencies: ["AppRules"], path: "test/app"),
  ]
)
