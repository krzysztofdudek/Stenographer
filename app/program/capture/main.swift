// For a developer, built on purpose and never installed:
//   stenographer-capture <pid> <seconds> <folder>   records one process and the microphone, once the app is set up
import Foundation
import AppPorts
import AppMac

let base: URL = {
  if let moved = ProcessInfo.processInfo.environment["STENOGRAPHER_HOME"], !moved.isEmpty { return URL(fileURLWithPath: moved) }
  return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".oma/stenographer")
}()
let args = CommandLine.arguments

umask(0o077)
guard args.count > 3, let pid = Int32(args[1]), let seconds = Double(args[2]) else { print("usage: stenographer-capture <pid> <seconds> <folder>"); exit(2) }
guard FileManager.default.fileExists(atPath: Paths(base: base).setupDone.path) else { print("finish setting up in the menu first"); exit(2) }
let folder = URL(fileURLWithPath: args[3])
let sound = MacSound()
guard let target = sound.object(of: pid) else { print("process \(pid) plays no sound"); exit(3) }
switch sound.others([target], to: folder.appendingPathComponent("app.caf"), changed: {}) {
case .failure(let failure): print("failed: \(failure.why)"); exit(1)
case .success(let others):
  let mic = try? sound.microphone(to: folder.appendingPathComponent("mic.caf"), changed: {}).get()
  Thread.sleep(forTimeInterval: seconds)
  others.stop(); mic?.stop()
  print("recorded")
  exit(0)
}
