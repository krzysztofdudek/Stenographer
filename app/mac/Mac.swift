// The real clock, titles, permissions and files.
import AppKit
import AVFoundation
import ApplicationServices
import AppRules
import AppPorts

public struct MacClock: Clock {
  public init() {}
  public func now() -> Date { Date() }
  public var zone: TimeZone { .current }
  public func newId() -> String { UUID().uuidString }
  public func every(_ seconds: TimeInterval, _ block: @escaping () -> Void) {
    Timer.scheduledTimer(withTimeInterval: seconds, repeats: true) { _ in block() }
  }
  public func after(_ seconds: TimeInterval, _ block: @escaping () -> Void) {
    DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: block)
  }
}

public struct MacTitles: Titles {
  public init() {}
  // Only the titles of the program's windows are read.
  public func titles(of program: CallProgram) -> [String] {
    guard AXIsProcessTrusted() else { return [] }
    var titles: [String] = []
    for app in NSWorkspace.shared.runningApplications where program.owns(app.bundleIdentifier ?? "") {
      let element = AXUIElementCreateApplication(app.processIdentifier)
      var windows: CFTypeRef?
      guard AXUIElementCopyAttributeValue(element, kAXWindowsAttribute as CFString, &windows) == .success, let list = windows as? [AXUIElement] else { continue }
      for w in list {
        var title: CFTypeRef?
        if AXUIElementCopyAttributeValue(w, kAXTitleAttribute as CFString, &title) == .success, let t = title as? String, !t.isEmpty { titles.append(t) }
      }
    }
    return titles
  }
}

public struct MacPermissions: Permissions {
  public init() {}
  public var microphone: MicrophonePermission {
    switch AVCaptureDevice.authorizationStatus(for: .audio) {
    case .authorized: return .allowed
    case .notDetermined: return .notAsked
    default: return .refused
    }
  }
  public var accessibility: Bool { AXIsProcessTrusted() }
  public func request(_ done: @escaping () -> Void) {
    DispatchQueue.global().async {
      let answered = DispatchSemaphore(value: 0)
      AVCaptureDevice.requestAccess(for: .audio) { _ in answered.signal() }
      answered.wait()
      probeSystemAudio()
      _ = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary)
      DispatchQueue.main.async(execute: done)
    }
  }
}

private func fileFailure(_ error: Error) -> FileFailure {
  let e = error as NSError
  let under = e.userInfo[NSUnderlyingErrorKey] as? NSError
  let full = e.code == NSFileWriteOutOfSpaceError || [e, under].contains { $0?.domain == NSPOSIXErrorDomain && $0?.code == Int(ENOSPC) }
  return FileFailure(diskFull: full, why: e.localizedDescription)
}

public struct MacFiles: Files {
  public init() {}
  public func read(_ file: URL) -> Data? { try? Data(contentsOf: file) }
  public func write(_ data: Data, to file: URL) -> Result<Void, FileFailure> {
    do { try data.write(to: file, options: .atomic); return .success(()) } catch { return .failure(fileFailure(error)) }
  }
  public func makeFolder(_ folder: URL) -> Result<Void, FileFailure> {
    do { try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true); return .success(()) } catch { return .failure(fileFailure(error)) }
  }
  public func exists(_ file: URL) -> Bool { FileManager.default.fileExists(atPath: file.path) }
  public func folders(in folder: URL) -> [URL] {
    let all = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.isDirectoryKey], options: .skipsHiddenFiles)) ?? []
    return all.filter { (try? $0.resourceValues(forKeys: [.isDirectoryKey]))?.isDirectory == true }
  }
  public func modified(_ file: URL) -> Date? { (try? FileManager.default.attributesOfItem(atPath: file.path))?[.modificationDate] as? Date }
  public func remove(_ file: URL) { try? FileManager.default.removeItem(at: file) }
}
