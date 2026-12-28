// The window's page, read and pressed where it is, shown or not.
import WebKit

// The page asks for its data by fetch: it is quiet when none is open. What it asks of the app is not waited for: the
// world answers that with the next request. A hidden page plays no sound.
private let watch = """
  (() => {
    let open = 0;
    const real = window.fetch;
    window.fetch = (...all) => { if (String(all[0]) === '/api/app') return real(...all); open++; return real(...all).then(async (r) => { await r.clone().arrayBuffer(); return r; }).finally(() => setTimeout(() => open--, 0)); };
    window.__open = () => open;
  })();
  """
private let mute = "HTMLMediaElement.prototype.play = function () { this.muted = true; return Promise.resolve(); };"

private let find = """
  const flat = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const controls = [...document.body.querySelectorAll('*')]
    .filter((el) => (el.matches('button, a[href], summary, [role=button]') || el.onclick) && shown(el))
    .map((el) => ({ el, name: flat(el.innerText) || flat(el.title) })).filter((c) => c.name);
  """

final class WebPage {
  let web: WKWebView

  // The page shows times in the zone of its computer, which here is the world's.
  init(_ web: WKWebView, silent: Bool, zone: String) {
    self.web = web
    let zoned = """
      for (const name of ['toLocaleDateString', 'toLocaleTimeString']) {
        const real = Date.prototype[name];
        Date.prototype[name] = function (locales, options) { return real.call(this, locales, { timeZone: '\(zone)', ...options }); };
      }
      """
    for source in silent ? [watch, zoned, mute] : [watch, zoned] {
      web.configuration.userContentController.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
  }

  private func script(_ body: String, _ arguments: [String: Any] = [:], _ done: @escaping (Any?) -> Void) {
    web.callAsyncJavaScript(body, arguments: arguments, in: nil, in: .page) { result in done(try? result.get()) }
  }

  // Quiet three times in a row, so that what one answer asks for next is seen.
  private func quiet(_ times: Int = 0, _ tries: Int = 500, _ done: @escaping (Bool) -> Void) {
    if times == 3 { return done(true) }
    if tries == 0 { return done(false) }
    script("return document.readyState === 'complete' && window.__open !== undefined && window.__open() === 0;") { [self] value in
      let now = !web.isLoading && value as? Bool == true
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.02) { self.quiet(now ? times + 1 : 0, tries - 1, done) }
    }
  }

  // A hidden page does not refresh itself, as a shown one does every few seconds.
  func look(_ done: @escaping ([String: Any]?) -> Void) {
    quiet { [self] loaded in
      guard loaded else { return done(nil) }
      script("if (typeof refresh === 'function') await refresh(false).catch(() => {});") { [self] _ in
        quiet { [self] _ in
          script(find + """
            const active = document.activeElement;
            // What a person sees and innerText does not say: what a field holds and whether a switch is on.
            const held = [...document.body.querySelectorAll('input, textarea, [aria-pressed]')].filter(shown).map((el) =>
              el.matches('input, textarea')
                ? `${el.title || el.placeholder}: ${el.value.split('\\n').filter(Boolean).join(' / ') || '(empty)'}`
                : `${flat(el.innerText)}: ${el.getAttribute('aria-pressed') === 'true' ? 'on' : 'off'}`);
            return {
              text: [...document.body.innerText.split('\\n').map(flat).filter(Boolean), ...held].join('\\n'),
              controls: controls.map((c) => c.name),
              field: active && active.matches('input, textarea') ? active.value : null,
            };
            """) { done($0 as? [String: Any]) }
        }
      }
    }
  }

  private func act(_ body: String, _ arguments: [String: Any], _ done: @escaping (Bool?) -> Void) {
    quiet { [self] loaded in
      guard loaded else { return done(nil) }
      script(body, arguments) { [self] value in quiet { _ in done(value as? Bool ?? false) } }
    }
  }

  // nil: the page has not loaded.
  func press(_ control: String, _ done: @escaping (Bool?) -> Void) {
    act(find + """
      // The whole text, or else its beginning when only one control begins so.
      const begun = controls.filter((c) => c.name.startsWith(control));
      const found = controls.find((c) => c.name === control) ?? (new Set(begun.map((c) => c.name)).size === 1 ? begun[0] : undefined);
      if (found) found.el.click();
      return !!found;
      """, ["control": control], done)
  }

  func key(_ key: String, _ done: @escaping (Bool?) -> Void) {
    act("(document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); return true;", ["key": key], done)
  }

  func type(_ text: String, _ done: @escaping (Bool?) -> Void) {
    act("""
      const field = document.activeElement;
      if (!field || !field.matches('input, textarea')) return false;
      field.value = text;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      return true;
      """, ["text": text], done)
  }
}
