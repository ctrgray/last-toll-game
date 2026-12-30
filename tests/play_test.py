#!/usr/bin/env python3
"""Play every chapter automatically in headless Firefox and check saving. Needs only Python 3 and Firefox."""
import functools, http.server, json, os, shutil, socket, subprocess, sys, tempfile, threading, time

GAME = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'game')
MAC = '/Applications/Firefox.app/Contents/MacOS/firefox'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Firefox:
    """Just enough of Firefox's Marionette protocol to open a page and run JavaScript in it."""

    def __init__(self, path, profile):
        with socket.socket() as s:
            s.bind(('127.0.0.1', 0))
            port = s.getsockname()[1]
        with open(os.path.join(profile, 'user.js'), 'w') as f:
            # no start page, so the tests work without a network
            f.write(f'user_pref("marionette.port", {port});'
                    'user_pref("browser.startup.page", 0);'
                    'user_pref("browser.startup.homepage_override.mstone", "ignore");')
        self.process = subprocess.Popen(
            [path, '--headless', '--marionette', '--no-remote', '--profile', profile],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(150):
            try:
                self.socket = socket.create_connection(('127.0.0.1', port), 1)
                break
            except OSError:
                time.sleep(.2)
        else:
            raise RuntimeError('Firefox did not start')
        self.socket.settimeout(60)
        self.stream, self.count = self.socket.makefile('rb'), 0
        self._read()
        self.call('WebDriver:NewSession', {})

    def _read(self):
        size = b''
        while not size.endswith(b':'):
            byte = self.stream.read(1)
            if not byte:
                raise RuntimeError('Firefox closed the connection')
            size += byte
        return json.loads(self.stream.read(int(size[:-1])))

    def call(self, method, params):
        self.count += 1
        data = json.dumps([0, self.count, method, params]).encode()
        self.socket.sendall(str(len(data)).encode() + b':' + data)
        reply = self._read()
        if reply[2]:
            raise RuntimeError(reply[2]['message'])
        return reply[3]

    def open(self, url):
        self.call('WebDriver:Navigate', {'url': url})
        time.sleep(1)
        self.js('window.E = []; addEventListener("error", e => E.push(e.message + " @ " + e.filename + ":" + e.lineno)); 0')

    def js(self, code):
        args = {'script': 'return window.eval(arguments[0])', 'args': [code], 'sandbox': None}
        return self.call('WebDriver:ExecuteScript', args)['value']

    def quit(self):
        try:
            self.call('Marionette:Quit', {'flags': ['eForceQuit']})
        finally:
            self.process.wait(20)


# Run the game for up to 1.5 real seconds without drawing, then report where it is.
STEP = '''(() => {
  const start = performance.now();
  while (performance.now() - start < 1500) {
    for (let i = 0; i < 40; i++) {
      if (G.mode === 'read') G.closeRead();
      if (G.mode !== 'play') break;
      G.frame(.033);
    }
    if (G.mode === 'choice') document.querySelector('#choice button').click();
    if (G.mode === 'end' || G.mode === 'card') break;
  }
  return [G.mode, G.lastObj, E.length];
})()'''

FLEE = '''window.deaths = 0;
  Object.defineProperty(G, 'god', { get: () => false, set() {} });
  { const die = G.die, input = G.botInput;
    G.die = function () { deaths++; return die.call(this); };
    G.botInput = function (dt) { this.keys.ShiftLeft = true; return input.call(this, dt); }; }
  G.shots = 0; G.build(CHAPTER); G.bot = G.manual = true; G.botStyle = 'run'; G.start(CHAPTER);
  G.frame(.033); G.noDraw = true; 0'''

failures = []


def check(name, ok, detail=''):
    print(('ok    ' if ok else 'FAIL  ') + name + ('' if ok or not detail else f'  ({detail})'), flush=True)
    if not ok:
        failures.append(name)


def saved(browser, url, value):
    browser.js(f'localStorage.setItem("lasttoll", {json.dumps(value)}); 0')
    browser.open(url)
    return browser.js('[!!G.R, document.querySelectorAll("#tBtns button").length, G.set.q]')


def run(browser, url):
    browser.open(url)
    check('title screen loads', browser.js('!!G.R && document.querySelectorAll("#tBtns button").length > 0'))

    bad = json.dumps({'set': {'q': 5, 'sens': 'x'}, 'save': {'ch': 99, 'max': -3, 'notes': 'x'}})
    for name, value in (('out-of-range', bad), ('unreadable', '{not json'), ('empty', 'null')):
        ready, buttons, quality = saved(browser, url, value)
        check(f'{name} saved data still loads', ready and buttons > 0 and quality in (0, 1, 2))
    check('blocked storage does not crash', browser.js('''(() => {
      const real = Storage.prototype.getItem;
      Storage.prototype.getItem = () => { throw new Error('blocked'); };
      try { return G.loadSave() === null; } finally { Storage.prototype.getItem = real; }
    })()'''))

    saved(browser, url, json.dumps({'save': {'ch': 2, 'max': 2, 'notes': ['cart', 'shrine']}}))
    browser.js('[...document.querySelectorAll("#tBtns button")].find(b => b.textContent === "Chapters").click(); 0')
    browser.js('document.querySelector("#tBtns button").click(); 0')
    time.sleep(1)
    browser.js('document.querySelector("#card .b").click(); 0')
    kept = browser.js('JSON.parse(localStorage.getItem("lasttoll")).save.notes.join()')
    check('replaying a chapter keeps the journal', kept == 'cart,shrine', kept)

    browser.open(url)
    press = 'b => b.textContent === "Acknowledgements"'
    browser.js(f'[...document.querySelectorAll("#tBtns button")].find({press}).click(); 0')
    shown = '!document.querySelector("#ack").classList.contains("hide")'
    opened = browser.js(shown)
    browser.js('document.querySelector("#ack .b").click(); 0')
    check('acknowledgements page opens and closes', opened and not browser.js(shown))

    saved(browser, url, json.dumps({'save': {'ch': 1, 'max': 1, 'notes': ['cart']}}))
    browser.js('[...document.querySelectorAll("#tBtns button")].find(b => b.textContent === "Settings").click(); 0')
    browser.js('document.querySelector("#s3").click(); 0')
    kept = browser.js('JSON.parse(localStorage.getItem("lasttoll")).save.notes.join()')
    check('changing a setting on the title screen keeps the journal', kept == 'cart', kept)

    for chapter in range(5):
        browser.js('localStorage.clear(); 0')
        browser.open(url)
        # draw a couple of real frames first, so rendering errors show up too
        browser.js(f'''G.shots = 0; G.build({chapter}); G.bot = true; G.manual = true; G.start({chapter});
                       G.frame(.033); G.frame(.033); G.noDraw = true; 0''')
        deadline = time.time() + 180
        while True:
            mode, objective, errors = browser.js(STEP)
            if mode in ('card', 'end') or errors or time.time() > deadline:
                break
        check(f'chapter {chapter + 1} can be finished', mode in ('card', 'end') and not errors,
              f'stopped at "{objective}" {browser.js("E.slice(0, 3)")}')

    # run from everything and take real damage. The hounds are in these two chapters
    for chapter in range(2):
        browser.js('localStorage.clear(); 0')
        browser.open(url)
        browser.js(FLEE.replace('CHAPTER', str(chapter)))
        deadline = time.time() + 120
        while True:
            mode, objective, errors = browser.js(STEP)
            if mode in ('card', 'end') or errors or time.time() > deadline:
                break
        deaths = browser.js('window.deaths')
        check(f'chapter {chapter + 1} can be finished by running away', mode in ('card', 'end') and not errors and deaths <= chapter,
              f'stopped at "{objective}", {deaths} deaths')

    browser.open(url)
    browser.js('G.R.gl.getExtension("WEBGL_lose_context").loseContext(); 0')
    time.sleep(1)
    check('lost graphics offers a reload',
          browser.js('!document.querySelector("#err").classList.contains("hide") && !!document.querySelector("#err button")'))


def main():
    path = os.environ.get('FIREFOX') or shutil.which('firefox') or (MAC if os.path.exists(MAC) else None)
    if not path:
        sys.exit('Firefox not found. Set the FIREFOX environment variable to its path.')
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=GAME))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        browser = Firefox(path, profile)
        try:
            run(browser, f'http://127.0.0.1:{server.server_port}/')
        finally:
            browser.quit()
    server.shutdown()
    print(f'{len(failures)} failed' if failures else 'all passed')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()
