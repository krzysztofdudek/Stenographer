// The sound: which processes play and listen (Core Audio's process objects), the sound of
// chosen processes through a private tap and aggregate device into a file, and the microphone into a file.
import AVFoundation
import CoreAudio
import AppRules
import AppPorts

// MARK: - Core Audio: which processes play and listen

func address(_ selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
  AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
}

func readUInt32(_ object: AudioObjectID, _ selector: AudioObjectPropertySelector) -> UInt32 {
  var addr = address(selector); var value: UInt32 = 0; var size = UInt32(MemoryLayout<UInt32>.size)
  return AudioObjectGetPropertyData(object, &addr, 0, nil, &size, &value) == noErr ? value : 0
}

func readString(_ object: AudioObjectID, _ selector: AudioObjectPropertySelector) -> String {
  var addr = address(selector); var value: Unmanaged<CFString>?; var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
  guard AudioObjectGetPropertyData(object, &addr, 0, nil, &size, &value) == noErr, let v = value else { return "" }
  return v.takeRetainedValue() as String
}

private func audioProcesses() -> [(heard: Heard, pid: pid_t)] {
  var addr = address(kAudioHardwarePropertyProcessObjectList); var size: UInt32 = 0
  let system = AudioObjectID(kAudioObjectSystemObject)
  guard AudioObjectGetPropertyDataSize(system, &addr, 0, nil, &size) == noErr, size > 0 else { return [] }
  var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
  guard AudioObjectGetPropertyData(system, &addr, 0, nil, &size, &ids) == noErr else { return [] }
  return ids.map { id in
    var pid: pid_t = -1; var paddr = address(kAudioProcessPropertyPID); var psize = UInt32(MemoryLayout<pid_t>.size)
    _ = AudioObjectGetPropertyData(id, &paddr, 0, nil, &psize, &pid)
    return (Heard(id: id, bundle: readString(id, kAudioProcessPropertyBundleID), input: readUInt32(id, kAudioProcessPropertyIsRunningInput) != 0), pid)
  }
}

// A write that fails is kept: the app says why a recording stopped growing.
private final class Writer {
  private let file: AVAudioFile
  private let url: URL
  private(set) var failure: SoundFailure?
  init(_ file: AVAudioFile, _ url: URL) { self.file = file; self.url = url }
  func write(_ buffer: AVAudioPCMBuffer) {
    do { try file.write(from: buffer) } catch { failure = soundFailure(error, at: url) }
  }
}

private func soundFailure(_ error: Error, at url: URL) -> SoundFailure {
  let free = (try? url.deletingLastPathComponent().resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]))?.volumeAvailableCapacityForImportantUsage
  return SoundFailure(diskFull: (free ?? Int64.max) < 10_000_000, why: "\(error)")
}

struct RecorderError: Error, CustomStringConvertible { let description: String }
func check(_ status: OSStatus, _ what: String) throws {
  if status != noErr { throw RecorderError(description: "\(what) failed (\(status))") }
}

func defaultOutputUID() throws -> String {
  var addr = address(kAudioHardwarePropertyDefaultSystemOutputDevice); var device = AudioObjectID(0); var size = UInt32(MemoryLayout<AudioObjectID>.size)
  try check(AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &device), "default output device")
  let uid = readString(device, kAudioDevicePropertyDeviceUID)
  if uid.isEmpty { throw RecorderError(description: "default output device has no UID") }
  return uid
}

// MARK: - The sound of given processes, through a private tap and aggregate device, into a file

private final class TapRecorder: Recording {
  private var tapID = AudioObjectID(kAudioObjectUnknown)
  private var aggregateID = AudioObjectID(kAudioObjectUnknown)
  private var procID: AudioDeviceIOProcID?
  private var writer: Writer?
  var failure: SoundFailure? { writer?.failure }
  private var listeners: [(AudioObjectID, AudioObjectPropertyAddress, AudioObjectPropertyListenerBlock)] = []

  // onChange: the output device or its sample rate changed (headphones switched to a call): the caller starts a new piece
  // with a new recorder, since one file has one sample rate.
  init(processes: [AudioObjectID], url: URL, onChange: (() -> Void)? = nil) throws {
    let description = processes.isEmpty
      ? CATapDescription(stereoGlobalTapButExcludeProcesses: [])
      : CATapDescription(stereoMixdownOfProcesses: processes)
    description.uuid = UUID()
    description.muteBehavior = .unmuted
    description.isPrivate = true
    description.name = "Stenographer"
    try check(AudioHardwareCreateProcessTap(description, &tapID), "process tap")
    let output = try defaultOutputUID()
    let aggregate: [String: Any] = [
      kAudioAggregateDeviceNameKey: "Stenographer",
      kAudioAggregateDeviceUIDKey: UUID().uuidString,
      kAudioAggregateDeviceMainSubDeviceKey: output,
      kAudioAggregateDeviceIsPrivateKey: true,
      kAudioAggregateDeviceIsStackedKey: false,
      kAudioAggregateDeviceTapAutoStartKey: true,
      kAudioAggregateDeviceSubDeviceListKey: [[kAudioSubDeviceUIDKey: output]],
      kAudioAggregateDeviceTapListKey: [[kAudioSubTapDriftCompensationKey: true, kAudioSubTapUIDKey: description.uuid.uuidString]],
    ]
    try check(AudioHardwareCreateAggregateDevice(aggregate as CFDictionary, &aggregateID), "aggregate device")
    var asbd = AudioStreamBasicDescription(); var size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
    var addr = address(kAudioTapPropertyFormat)
    try check(AudioObjectGetPropertyData(tapID, &addr, 0, nil, &size, &asbd), "tap format")
    // The tap names its own format (48 kHz), but the aggregate delivers at the output device's rate: headphones in a call
    // run at 24 or 16 kHz, and a file labelled with the tap's rate plays the speech twice as fast. The device's rate wins.
    var rate = Float64(0); var rsize = UInt32(MemoryLayout<Float64>.size); var raddr = address(kAudioDevicePropertyNominalSampleRate)
    if AudioObjectGetPropertyData(aggregateID, &raddr, 0, nil, &rsize, &rate) == noErr, rate > 0 { asbd.mSampleRate = rate }
    guard let format = AVAudioFormat(streamDescription: &asbd) else { throw RecorderError(description: "tap format not usable") }
    let file = try AVAudioFile(forWriting: url, settings: format.settings, commonFormat: .pcmFormatFloat32, interleaved: format.isInterleaved)
    let writer = Writer(file, url)
    self.writer = writer
    try check(AudioDeviceCreateIOProcIDWithBlock(&procID, aggregateID, DispatchQueue(label: "stenographer.tap")) { _, input, _, _, _ in
      guard let buffer = AVAudioPCMBuffer(pcmFormat: format, bufferListNoCopy: input, deallocator: nil) else { return }
      writer.write(buffer)
    }, "tap reader")
    try check(AudioDeviceStart(aggregateID, procID), "tap start")
    if let onChange = onChange {
      for (object, selector) in [(aggregateID, kAudioDevicePropertyNominalSampleRate),
                                 (AudioObjectID(kAudioObjectSystemObject), kAudioHardwarePropertyDefaultSystemOutputDevice)] {
        var addr = address(selector)
        let block: AudioObjectPropertyListenerBlock = { _, _ in onChange() }
        if AudioObjectAddPropertyListenerBlock(object, &addr, DispatchQueue.main, block) == noErr { listeners.append((object, addr, block)) }
      }
    }
  }

  func stop() {
    for (object, addr, block) in listeners { var a = addr; AudioObjectRemovePropertyListenerBlock(object, &a, DispatchQueue.main, block) }
    listeners = []
    if let p = procID { AudioDeviceStop(aggregateID, p); AudioDeviceDestroyIOProcID(aggregateID, p) }
    if aggregateID != kAudioObjectUnknown { AudioHardwareDestroyAggregateDevice(aggregateID) }
    if tapID != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tapID) }
    procID = nil; aggregateID = kAudioObjectUnknown; tapID = kAudioObjectUnknown; writer = nil
  }
}

// MARK: - The microphone into a file

private final class MicRecorder: Recording {
  private let engine = AVAudioEngine()
  private var writer: Writer?
  var failure: SoundFailure? { writer?.failure }
  private var observer: NSObjectProtocol?

  // onChange: the input device changed (headphones plugged in, a new default): the engine stopped, the caller starts a
  // new piece with a new recorder.
  init(url: URL, onChange: (() -> Void)? = nil) throws {
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    if format.channelCount == 0 { throw RecorderError(description: "no microphone") }
    let file = try AVAudioFile(forWriting: url, settings: format.settings, commonFormat: .pcmFormatFloat32, interleaved: format.isInterleaved)
    let writer = Writer(file, url)
    self.writer = writer
    input.installTap(onBus: 0, bufferSize: 4096, format: format) { buffer, _ in writer.write(buffer) }
    if let onChange = onChange {
      observer = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { _ in onChange() }
    }
    try engine.start()
  }

  func stop() {
    if let o = observer { NotificationCenter.default.removeObserver(o); observer = nil }
    engine.inputNode.removeTap(onBus: 0)
    engine.stop()
    writer = nil
  }
}

public struct MacSound: Sound {
  public init() {}

  public func processes() -> [Heard] { audioProcesses().map { $0.heard } }

  public func object(of pid: pid_t) -> UInt32? { audioProcesses().first { $0.pid == pid }?.heard.id }

  public func microphone(to file: URL, changed: @escaping () -> Void) -> Result<Recording, SoundFailure> {
    do { return .success(try MicRecorder(url: file, onChange: changed)) } catch { return .failure(soundFailure(error, at: file)) }
  }

  public func others(_ processes: [UInt32]?, to file: URL, changed: @escaping () -> Void) -> Result<Recording, SoundFailure> {
    do { return .success(try TapRecorder(processes: processes ?? [], url: file, onChange: changed)) } catch { return .failure(soundFailure(error, at: file)) }
  }
}

// A one-second tap of the whole Mac, so that macOS asks about the system audio.
func probeSystemAudio() {
  let file = FileManager.default.temporaryDirectory.appendingPathComponent("stenographer-permission.caf")
  if let tap = try? TapRecorder(processes: [], url: file) { Thread.sleep(forTimeInterval: 1); tap.stop() }
  try? FileManager.default.removeItem(at: file)
}
