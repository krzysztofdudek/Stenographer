// The command, started with node. Its input stays open as long as the app lives: --owned ends with it.
import Foundation
import AppPorts

private final class Running: Server {
  let process: Process
  private let input: FileHandle
  init(_ process: Process, input: FileHandle) {
    self.process = process
    self.input = input
    // Writing to a server that has just ended must fail, not end the app with SIGPIPE.
    _ = fcntl(input.fileDescriptor, F_SETNOSIGPIPE, 1)
  }
  func answer(_ line: String) { if process.isRunning { try? input.write(contentsOf: Data((line + "\n").utf8)) } }
  func stop() { if process.isRunning { process.terminate() } }
}

public final class MacCommands: Commands {
  private let base: URL
  private var inputs: [ObjectIdentifier: Pipe] = [:]

  public init(base: URL) { self.base = base }

  private func node() -> String {
    let written = (try? String(contentsOf: base.appendingPathComponent("program/node-path"), encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines)
    return written.flatMap { $0.isEmpty ? nil : $0 } ?? "/usr/local/bin/node"
  }

  // Read to the end even when nobody is asked anything: a full pipe would stop the server.
  private func lines(of output: Pipe, _ asked: @escaping (String) -> Void) {
    var rest = Data()
    output.fileHandleForReading.readabilityHandler = { handle in
      let more = handle.availableData
      if more.isEmpty { handle.readabilityHandler = nil; return }
      rest.append(more)
      while let end = rest.firstIndex(of: 10) {
        let line = String(decoding: rest[rest.startIndex..<end], as: UTF8.self)
        rest.removeSubrange(rest.startIndex...end)
        if line.hasPrefix("{") { DispatchQueue.main.async { asked(line) } }
      }
    }
  }

  private func start(_ words: [String], output: Any, ended: @escaping (Int32) -> Void) -> (Process, Pipe) {
    let p = Process()
    let nodePath = node()
    p.executableURL = URL(fileURLWithPath: nodePath)
    p.arguments = [base.appendingPathComponent("program/current/src/main.ts").path] + words
    var env = ProcessInfo.processInfo.environment
    let home = FileManager.default.homeDirectoryForCurrentUser.path
    env["PATH"] = ([URL(fileURLWithPath: nodePath).deletingLastPathComponent().path] + (env["PATH"].map { [$0] } ?? [])
      + ["\(home)/.local/bin", "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"]).joined(separator: ":")
    p.environment = env
    p.qualityOfService = .utility
    let input = Pipe()
    p.standardInput = input
    p.standardOutput = output
    let log = base.appendingPathComponent("cache/logs/stenographer.log")
    try? FileManager.default.createDirectory(at: log.deletingLastPathComponent(), withIntermediateDirectories: true)
    if !FileManager.default.fileExists(atPath: log.path) { FileManager.default.createFile(atPath: log.path, contents: nil) }
    if let h = try? FileHandle(forWritingTo: log) { h.seekToEndOfFile(); p.standardError = h }
    inputs[ObjectIdentifier(p)] = input
    p.terminationHandler = { [weak self] done in
      DispatchQueue.main.async {
        self?.inputs[ObjectIdentifier(done)] = nil
        ended(done.terminationStatus)
      }
    }
    do { try p.run() } catch { DispatchQueue.main.async { ended(127) } }
    return (p, input)
  }

  public func run(_ words: [String], ended: @escaping (Int32) -> Void) { _ = start(words, output: FileHandle.nullDevice, ended: ended) }

  public func serve(port: Int, asked: @escaping (String) -> Void, ended: @escaping (Int32) -> Void) -> Server {
    let output = Pipe()
    lines(of: output, asked)
    let (process, input) = start(["ui", "--port", String(port), "--owned"], output: output, ended: ended)
    return Running(process, input: input.fileHandleForWriting)
  }

  public func answers(port: Int, _ reply: @escaping (Bool) -> Void) {
    var request = URLRequest(url: URL(string: "http://127.0.0.1:\(port)/api/status")!)
    request.timeoutInterval = 1
    URLSession.shared.dataTask(with: request) { _, response, _ in
      let yes = (response as? HTTPURLResponse)?.statusCode == 200
      DispatchQueue.main.async { reply(yes) }
    }.resume()
  }
}
