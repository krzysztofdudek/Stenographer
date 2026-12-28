// Menu, window and icon, and what joins the rules to the Mac. It works on ports alone.
import AppKit
import AppRules
import AppPorts

private let setupText = """
  Stenographer records your microphone and the sound of the others in a talk, and writes them down on this computer.

  Muting yourself in a call does not mute this recording.

  The others in a talk have to be told that it is recorded. In many places the law also asks for their consent. That is yours to do, every time.

  When you continue, macOS asks you to allow the microphone, the system audio and Accessibility (for the titles of meeting windows).
  """

private let transcriptionFailed = "transcription failed (see the meetings window)"

private final class Open {
  let folder: URL
  var record: MeetingRecord
  var recordings: [Track: Recording] = [:]
  init(folder: URL, record: MeetingRecord) { self.folder = folder; self.record = record }
}

public final class Shell: NSObject, NSMenuDelegate {
  private let ports: Ports
  private let paths: Paths
  private let defaults: String
  private let pid: Int32
  private var settings: Settings
  private var wrong: (key: String, why: String)?
  private var settingsRead = false
  private var configSeen: Date?
  private var modelsSeen: Date?
  private var setupDone = false
  private var asking = false
  private var sheetOpen = false
  private var recorder = Recorder()
  private var open: Open?
  private var queue = Queue()
  private var looked = Date.distantPast
  private var unwritten: [(file: URL, data: Data)] = [] // ends of meetings the disk did not take
  private var tidied = Date.distantPast
  private var error: String?
  private var server: Server?
  private var serverNumber = 0
  private var page = "starting"
  private let icons: Icons
  public let window: MeetingsWindow
  public let menu = NSMenu()

  // `defaults` is the text of defaults.json.
  public init(ports: Ports, paths: Paths, defaults: String, icons: Icons, pid: Int32) {
    self.ports = ports; self.paths = paths; self.defaults = defaults; self.icons = icons; self.pid = pid
    guard case .right(let initial) = readSettings(nil, defaults: defaults) else { fatalError("defaults.json is wrong") }
    settings = initial
    window = MeetingsWindow(port: initial.port, clock: ports.clock, desk: ports.desk, dockIcon: icons.app)
    super.init()
    menu.delegate = self
  }

  public func start() {
    setupDone = ports.files.exists(paths.setupDone)
    makeMissing()
    modelsSeen = ports.files.modified(paths.modelsReady)
    readSettingsIfChanged()
    window.move(to: settings.port)
    recover()
    recorder.restore(status: ports.files.read(paths.status), now: ports.clock.now(), known: settings.callPrograms)
    if setupDone && ports.permissions.microphone == .notAsked { ask() }
    tidied = ports.clock.now()
    serve()
    ports.clock.every(2) { [weak self] in self?.tick() }
    tick()
  }

  public func stop() { server?.stop() }

  private func makeMissing() {
    for folder in [paths.meetings, paths.config.deletingLastPathComponent()] { _ = ports.files.makeFolder(folder) }
    if !ports.files.exists(paths.config), !hadSettings, let data = firstConfig(defaults: defaults) { _ = ports.files.write(data, to: paths.config) }
    if !ports.files.exists(paths.glossary) { _ = ports.files.write(Data("# Names and terms to be spelled right, one per line.\n".utf8), to: paths.glossary) }
  }

  // MARK: settings

  // After the setup or a first meeting a config.json that is missing was lost, and its absence says nothing.
  private var hadSettings: Bool { setupDone || meetingFolders().contains { ports.files.exists($0.appendingPathComponent("meeting.json")) } }

  private func readSettingsIfChanged() {
    let at = ports.files.modified(paths.config)
    if settingsRead && at == configSeen && wrong == nil { return }
    let first = !settingsRead
    settingsRead = true; configSeen = at
    let file = ports.files.read(paths.config).map { String(decoding: $0, as: UTF8.self) }
    let lost = file == nil && (ports.files.exists(paths.config) || hadSettings)
    switch lost ? .wrong(key: "file", why: "it is missing or cannot be read") : readSettings(file, defaults: defaults) {
    case .right(let read):
      wrong = nil
      let moved = read.port != settings.port
      let changed = read != settings
      settings = read
      if first { return }
      if moved { window.move(to: read.port); page = "starting"; serve() }
      queue.askAgain()
      if changed { tidy() }
    case .wrong(let key, let why):
      wrong = (key, why)
      // The file may be the one that says not to record calls: a start so records only by hand.
      if first { settings.recordCalls = false }
    }
  }

  private func tidy() {
    // Under wrong settings the command could take copies away and rename the person.
    guard wrong == nil else { return }
    tidied = ports.clock.now()
    ports.commands.run(["tidy"]) { _ in }
  }

  // MARK: the page

  private func serve() {
    serverNumber += 1
    let number = serverNumber
    server?.stop()
    if page != "port taken" { page = "starting" }
    server = ports.commands.serve(port: settings.port, asked: { [weak self] line in
      // What a server that has ended asked is dropped.
      if let self = self, number == self.serverNumber, self.server != nil { self.asked(line) }
    }) { [weak self] exit in
      guard let self = self, number == self.serverNumber else { return }
      self.server = nil
      self.page = exit == 4 ? "port taken" : "starting"
      self.ports.clock.after(5) { [weak self] in
        if let self = self, number == self.serverNumber { self.serve() }
      }
    }
  }

  private func asked(_ line: String) {
    guard let (n, ask) = readAsk(line) else { return }
    let facts = AskFacts(setupDone: setupDone, sheetOpen: sheetOpen, askingMacOS: asking, microphoneRefused: ports.permissions.microphone == .refused,
                         areas: settings.areas.map { $0.name }, recording: recorder.current != nil, byHand: recorder.current?.manual ?? false)
    var refused = refusal(ask, facts)
    var opensSheet = false
    if refused == nil {
      let now = ports.clock.now()
      switch ask {
      case .record(let area):
        apply(recorder.record(area: area, now: now, mayRecord: mayRecord))
        if open == nil { refused = error ?? "nothing could be recorded" }
      case .stop: apply(recorder.stop(now: now))
      case .setup:
        sheetOpen = true
        opensSheet = true
      case nil: break
      }
      refresh()
      writeStatus()
    }
    server?.answer(answerLine(n, refused: refused))
    // The page is answered at once: the sheet holds everything until the person answers it.
    if opensSheet {
      ports.desk.later { [weak self] in
        self?.finishSetup()
        self?.refresh()
        self?.writeStatus()
      }
    }
  }

  private func askPage() {
    guard server != nil, page != "answers" else { return }
    let number = serverNumber
    ports.commands.answers(port: settings.port) { [weak self] yes in
      if let self = self, yes, number == self.serverNumber, self.server != nil { self.page = "answers" }
    }
  }

  // MARK: a moment

  private var mayRecord: Bool { setupDone && !asking && ports.permissions.microphone != .refused }

  public func tick() {
    let now = ports.clock.now()
    readSettingsIfChanged()
    let models = ports.files.modified(paths.modelsReady)
    if models != modelsSeen { modelsSeen = models; queue.askAgain() }
    if now.timeIntervalSince(tidied) >= 6 * 3600 { tidy() }
    writeEnds()
    apply(recorder.tick(Moment(now: now, processes: ports.sound.processes(), settings: settings, mayRecord: mayRecord)))
    for recording in open?.recordings.values.map({ $0 }) ?? [] where recording.failure?.diskFull == true { recorder.diskIsFull() }
    if now.timeIntervalSince(looked) >= lookEvery { look() }
    pump()
    askPage()
    refresh()
    writeStatus()
  }

  // MARK: recording

  private func apply(_ effects: [Effect]) {
    for effect in effects {
      switch effect {
      case .begin(let area, let program, let started): if !begin(area: area, program: program, started: started) { return }
      case .piece(let tracks, let number, let at, let others): piece(tracks, number: number, at: at, others: others)
      case .noteTitles: noteTitles()
      case .finish(let ended): finish(ended: ended)
      case .discard: discard()
      }
    }
  }

  private func begin(area: String, program: CallProgram?, started: Date) -> Bool {
    let place = paths.meetings.appendingPathComponent(area)
    var folder = place.appendingPathComponent(meetingFolderName(started, zone: ports.clock.zone, attempt: 1))
    var attempt = 2
    while ports.files.exists(folder) { folder = place.appendingPathComponent(meetingFolderName(started, zone: ports.clock.zone, attempt: attempt)); attempt += 1 }
    let record = MeetingRecord(id: ports.clock.newId(), started: started, program: program, area: area)
    var made = ports.files.makeFolder(folder)
    if case .success = made { made = ports.files.write(record.json(), to: folder.appendingPathComponent("meeting.json")) }
    if case .failure(let failure) = made {
      ports.files.remove(folder)
      error = failure.diskFull ? "the disk is full" : "no folder for the meeting: \(failure.why)"
      recorder.notBegun()
      return false
    }
    open = Open(folder: folder, record: record)
    return true
  }

  private func piece(_ tracks: [Track], number: Int, at: TimeInterval, others: [UInt32]?) {
    guard let open = open else { return }
    var why = ""
    for track in tracks {
      open.recordings[track]?.stop()
      open.recordings[track] = nil
      let name = pieceName(track, number)
      let file = open.folder.appendingPathComponent(name)
      let changed = { [weak self] in
        guard let self = self else { return }
        self.apply(self.recorder.deviceChanged(track, now: self.ports.clock.now()))
      }
      // An empty list would take all sound of the Mac.
      let result: Result<Recording, SoundFailure> = track == .mic ? ports.sound.microphone(to: file, changed: changed)
        : others?.isEmpty == true ? .failure(SoundFailure(diskFull: false, why: "the call plays no sound"))
        : ports.sound.others(others, to: file, changed: changed)
      switch result {
      case .success(let recording):
        open.recordings[track] = recording
        open.record.add(track, file: name, at: at)
        recorder.started(track, ok: true)
      case .failure(let failure):
        why = failure.why
        recorder.started(track, ok: false)
        if failure.diskFull { recorder.diskIsFull() }
      }
    }
    save()
    if open.recordings.isEmpty && number == 1 {
      recorder.abandon(now: ports.clock.now())
      discard()
      error = "nothing could be recorded: \(why)"
    }
  }

  private func save() {
    guard let open = open else { return }
    if case .failure(let failure) = ports.files.write(open.record.json(), to: open.folder.appendingPathComponent("meeting.json")), failure.diskFull { recorder.diskIsFull() }
  }

  private func noteTitles() {
    guard let open = open, let program = recorder.current?.program else { return }
    if open.record.note(ports.titles.titles(of: program), patterns: program.titlePatterns) { save() }
  }

  private func close() -> Open? {
    let closed = open
    Track.allCases.forEach { closed?.recordings[$0]?.stop() }
    open = nil
    return closed
  }

  private func finish(ended: Date) {
    guard let open = close() else { return }
    unwritten.append((open.folder.appendingPathComponent("meeting.json"), open.record.json(ended: ended)))
    writeEnds()
    look()
  }

  private func writeEnds() {
    let waiting = unwritten.count
    unwritten = unwritten.filter { end in
      // A meeting that was deleted by hand since is not made again.
      guard ports.files.exists(end.file) else { return false }
      guard case .failure(let failure) = ports.files.write(end.data, to: end.file) else { return false }
      error = failure.diskFull ? "the disk is full" : "the meeting could not be saved: \(failure.why)"
      return true
    }
    if unwritten.count < waiting { looked = .distantPast }
  }

  private func discard() {
    guard let open = close() else { return }
    ports.files.remove(open.folder)
  }

  // MARK: transcribing

  private func meetingFolders() -> [URL] { ports.files.folders(in: paths.meetings).flatMap { ports.files.folders(in: $0) } }

  private func meeting(in folder: URL) -> Found? {
    ports.files.read(folder.appendingPathComponent("meeting.json")).flatMap { found($0, folder: folder.path) }
  }

  private func recover() {
    for folder in meetingFolders() {
      let file = folder.appendingPathComponent("meeting.json")
      guard let json = ports.files.read(file) else { continue }
      let last = pieces(of: json).compactMap { ports.files.modified(folder.appendingPathComponent($0)) }.max()
      if let ended = closed(json, lastWritten: last) { _ = ports.files.write(ended, to: file) }
    }
  }

  private func look() {
    looked = ports.clock.now()
    queue.look(meetingFolders().compactMap(meeting(in:)), now: looked)
  }

  private func pump() {
    guard wrong == nil, let next = queue.next(now: ports.clock.now()) else { return }
    ports.commands.run(["process", next.folder, "--owned"]) { [weak self] exit in
      guard let self = self else { return }
      let after = self.meetingFolders().compactMap(self.meeting(in:)).first { $0.id == next.id }
      if self.queue.ended(exit, after: after, now: self.ports.clock.now()) { self.error = transcriptionFailed }
      else if exit == 0 && self.error == transcriptionFailed { self.error = nil }
      self.refresh()
      self.pump()
    }
  }

  // MARK: state

  private var facts: MenuFacts {
    let now = ports.clock.now()
    var f = MenuFacts(now: now, zone: ports.clock.zone)
    f.recordingSince = recorder.current?.started
    f.byHand = recorder.current?.manual ?? false
    f.failure = recorder.failure
    f.transcribing = queue.running != nil
    f.moreWaiting = queue.queued.count
    f.wrong = wrong
    f.setupDone = setupDone
    f.microphoneRefused = ports.permissions.microphone == .refused
    f.pausedUntil = recorder.paused(at: now) ? recorder.pausedUntil : nil
    let waiting = queue.waiting
    if let first = waiting.first { f.waiting = (waiting.count, first.error ?? (first.waits == "models" ? "a model is missing, run stenographer up" : "the settings are wrong")) }
    f.takenPort = page == "port taken" ? settings.port : nil
    f.error = error
    f.recordCalls = settings.recordCalls
    f.areas = settings.areas.map { $0.name }
    return f
  }

  private func writeStatus() {
    let f = facts
    var status: [String: Any] = [
      "updated": isoTime(f.now), "pid": pid,
      "recording": open?.folder.path ?? NSNull(), "transcribing": queue.running?.folder ?? NSNull(), "queued": queue.queued,
      "microphone": ports.permissions.microphone == .allowed ? "allowed" : "not allowed",
      "accessibility": ports.permissions.accessibility ? "allowed" : "not allowed",
      "paused": f.pausedUntil != nil,
      // `check` reads a wrong setting from here.
      "lastError": wrong.map { $0.key == "file" ? "config.json cannot be read" : "config.json: \($0.key): \($0.why)" } ?? error ?? f.takenPort.map { "port \($0) is taken; change it in Settings" } ?? "",
      "setupDone": setupDone, "page": page,
    ]
    if open != nil, let current = recorder.current {
      status["since"] = isoTime(current.started)
      status["byHand"] = current.manual
    }
    if let pause = recorder.savedPause(at: f.now) { status["pausedUntil"] = pause }
    let refusals = recorder.savedRefusals()
    if !refusals.isEmpty { status["leftAlone"] = refusals }
    guard let data = try? JSONSerialization.data(withJSONObject: status, options: [.prettyPrinted, .sortedKeys]) else { return }
    _ = ports.files.write(data, to: paths.status)
  }

  // MARK: menu

  private func item(_ entry: MenuEntry) -> NSMenuItem {
    switch entry {
    case .separator: return .separator()
    case .line(let text): return NSMenuItem(title: text, action: nil, keyEquivalent: "")
    case .action(let title, let action):
      let item = NSMenuItem(title: title, action: #selector(choose(_:)), keyEquivalent: "")
      item.target = self; item.representedObject = action
      return item
    case .submenu(let title, let entries):
      let item = NSMenuItem(title: title, action: nil, keyEquivalent: "")
      let under = NSMenu()
      entries.forEach { under.addItem(self.item($0)) }
      item.submenu = under
      return item
    }
  }

  private func build(_ view: MenuView) {
    menu.removeAllItems()
    view.entries.forEach { menu.addItem(item($0)) }
  }

  public func menuNeedsUpdate(_ menu: NSMenu) { build(AppRules.menu(facts)) }

  private var shown: MenuView?

  private func refresh() {
    let view = AppRules.menu(facts)
    // An open menu is not rebuilt under the person's pointer.
    if view != shown { shown = view; build(view) }
    ports.desk.show(menu, icons.menuBar(view.icon))
  }

  @objc private func choose(_ sender: NSMenuItem) {
    guard let action = sender.representedObject as? MenuAction else { return }
    let now = ports.clock.now()
    switch action {
    case .finishSetup: finishSetup()
    case .record(let area): apply(recorder.record(area: area, now: now, mayRecord: mayRecord))
    case .stop: apply(recorder.stop(now: now))
    case .skip: apply(recorder.skip(now: now, known: settings.callPrograms))
    case .pauseHour: apply(recorder.pause(until: now.addingTimeInterval(3600), now: now))
    case .pauseForever: apply(recorder.pause(until: .distantFuture, now: now))
    case .resume: recorder.resume()
    case .dismiss: error = nil
    case .meetings: openWindow()
    case .settings: makeMissing(); ports.desk.open(ports.files.exists(paths.config) ? paths.config : paths.config.deletingLastPathComponent())
    case .glossary: makeMissing(); ports.desk.open(paths.glossary)
    }
    refresh()
    writeStatus()
  }

  public func openWindow() { window.show() }

  // MARK: the first start

  private func finishSetup() {
    sheetOpen = true
    let pressed = ports.desk.ask(title: "Tell the others that you record", text: setupText, buttons: ["I understand, continue", "Not now"])
    sheetOpen = false
    // Agreed to again, nothing changes and macOS is not asked again.
    guard pressed == 0, !setupDone else { return }
    if case .failure(let failure) = ports.files.write(Data(isoTime(ports.clock.now()).utf8), to: paths.setupDone) {
      error = "setup could not be saved: \(failure.why)"
      return
    }
    setupDone = true
    ask()
  }

  private func ask() {
    asking = true
    ports.permissions.request { [weak self] in self?.asking = false }
  }
}
