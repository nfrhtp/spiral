'use strict';
(() => {
  const STORAGE = 'spacetime-spiral-v1';
  const ROOT_LABELS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  // Light palettes first, then the dark ones (T cycles in this order).
  const THEMES = [
    { id: 'paper',       name: 'Paper',        dark: false },
    { id: 'studio',      name: 'Studio',       dark: false },
    { id: 'okabe',       name: 'Okabe–Ito',    dark: false },
    { id: 'autumn',      name: 'Autumn',       dark: false },
    { id: 'pop',         name: 'Pop',          dark: false },
    { id: 'stage',       name: 'Stage',        dark: true  },
    { id: 'neon',        name: 'Neon',         dark: true  },
    { id: 'pastelnight', name: 'Pastel Night', dark: true  },
    { id: 'jewel',       name: 'Jewel',        dark: true  },
  ];
  const themeById = id => THEMES.find(t => t.id === id) || THEMES[1];

  const DEFAULTS = {
    root: 0, mode: 'ionian',               // C Ionian (modes are saved by id, see theory.js)
    view: 'six',                           // 'six' | 'spiral'
    spiralStyle: 'neck',                   // 'neck' | 'grid' — how the 12-string Spiral view is drawn
    orientation: 'standard',               // 'mirror' (low string on top) | 'standard' (high string on top)
    chroma: true, luma: false,
    chromaLabel: 'none',                   // 'none' | 'name' | 'degree' — what chroma dots show (key N)
    lumaLabel: 'none',                     // 'none' | 'greek' | 'degree' (distance from the mode root)
    dots: 'all',                           // 'all' | 'played' (only the notes being played)
    dotSize: 100,                          // 100 | 75 | 50 — dot diameter, % of the original
    clean: false,                          // true hides the key badge, MIDI pill and fret numbers (key I)
    cleanKeepOpen: false,                  // with clean: keep the open-string names showing (key U)
    midiPill: true,                        // false hides just the MIDI status pill (key M)
    pattern: 'off', patternFret: 8,        // 'off' | 'chroma' | 'luma'
    openLow: 40,                           // E2 for newcomers (Kevin plays D2) — lowest open string (MIDI note)
    tuning: 'fourths',                     // 'fourths' (all fourths) | 'standard' (major third between strings 4 and 5)
    frets: 18,
    theme: 'stage',                        // first-visit palette (Kevin, 2026-11-12)
    midiDevice: 'all', midiInputs: null, minVel: 0, stringMap: 'ch1high', transpose: 0, pcChannel: 'any',
    presets: [{ name: '', root: 0, mode: 'ionian' }],
  };

  const $ = s => document.querySelector(s);
  const svg = $('#board');
  let firstVisit = false;   // nothing saved yet: a newcomer
  try { firstVisit = !localStorage.getItem(STORAGE); } catch (e) { /* storage blocked: treat as returning */ }
  let state = load();
  let board = null;
  const held = new Map();      // "ch:note" -> keys lit for that note
  let pointerKey = null;

  // A mode as saved or typed: an id ('dorian'), or an old list number from before 2026-11-12.
  // (A function declaration, so it is ready when load() runs at the top of the file.)
  function modeId(v) {
    const OLD_MODE_NUMBERS = ['ionian', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'aeolian', 'locrian',
                              'major-pent', 'egyptian', 'man-gong', 'ritsu', 'minor-pent'];
    const RENAMED = { 'minor-pentatonic': 'minor-pent', 'major-pentatonic': 'major-pent' };   // ids used briefly on 2026-11-12
    if (RENAMED[v]) return RENAMED[v];
    if (typeof v === 'number' || /^\d+$/.test(String(v))) return OLD_MODE_NUMBERS[+v] || 'ionian';
    return Theory.MODES.some(m => m.id === v) ? v : 'ionian';
  }
  function load() {
    let s;
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(STORAGE) || '{}'); } catch (e) { raw = {}; }
    s = Object.assign({}, DEFAULTS, raw);
    // Modes used to be saved by their number in the list; they are saved by id since 2026-11-12.
    s.mode = modeId(s.mode);
    for (const p of s.presets || []) p.mode = modeId(p.mode);
    delete s.modeSet;
    if (raw.chromaLabel === undefined && raw.names) s.chromaLabel = 'name';   // the old on/off note-names setting
    delete s.names;
    s.panelOpen = /[?&]panel=1/.test(location.search); // board in full view unless ?panel=1
    if (s.theme === 'light') s.theme = 'studio';   // names from before the palette system
    if (s.theme === 'dark') s.theme = 'stage';
    if (s.presets && s.presets.length === 1 && s.presets[0].name === 'Example song') s.presets = [{ name: '', root: 0, mode: 'ionian' }];
    if (s.greek !== undefined) { if (s.greek) s.lumaLabel = 'greek'; delete s.greek; }  // pre-label-option setting
    // Overrides in the web address, e.g. index.html?view=spiral&theme=dark&key=2&mode=dorian
    // (key = half steps above C, 0–11; the older name root= still works)
    const q = new URLSearchParams(location.search);
    for (const k of ['view', 'spiralStyle', 'orientation', 'dots', 'theme', 'pattern', 'stringMap', 'lumaLabel', 'tuning', 'chromaLabel']) if (q.has(k)) s[k] = q.get(k);
    for (const k of ['root', 'patternFret', 'frets', 'openLow', 'transpose', 'dotSize']) if (q.has(k)) s[k] = +q.get(k);
    if (q.has('key')) s.root = Theory.mod(+q.get('key') || 0, 12);
    if (q.has('mode')) s.mode = modeId(q.get('mode'));
    for (const k of ['chroma', 'luma', 'clean', 'midiPill']) if (q.has(k)) s[k] = q.get(k) !== '0' && q.get(k) !== 'false';
    if (q.has('names')) s.chromaLabel = (q.get('names') !== '0' && q.get('names') !== 'false') ? 'name' : 'none';
    if (q.has('greek')) s.lumaLabel = (q.get('greek') !== '0' && q.get('greek') !== 'false') ? 'greek' : 'none';
    return s;
  }
  function save() {
    const copy = Object.assign({}, state);
    delete copy.panelOpen;
    localStorage.setItem(STORAGE, JSON.stringify(copy));
  }
  // M while Hide info (I) is on shows the MIDI status for a look; M or I hides it again. Not saved.
  let midiPeek = false;
  const isPenta = mode => !!Theory.modeById(mode).penta;
  // Anonymous usage counts (Rybbit). A choice is reported once it has stayed put for 3 seconds,
  // so stepping through modes with the arrow keys sends only where the player lands.
  function track(name, props) {
    try { if (window.rybbit && window.rybbit.event) window.rybbit.event(name, props); } catch (e) {}
  }
  const TRACKED = { mode: 'Mode chosen', root: 'Key chosen', view: 'View chosen', theme: 'Palette chosen' };
  const trackTimers = {}, trackSent = {};
  function trackChoice(k) {
    clearTimeout(trackTimers[k]);
    trackTimers[k] = setTimeout(() => {
      const v = k === 'root' ? Theory.NAMES_FLAT[state.root] : String(state[k]);
      if (trackSent[k] === v) return;
      trackSent[k] = v;
      track(TRACKED[k], { value: v });
    }, 3000);
  }
  // Scale pattern kept on for a full minute without being turned off (once per stretch).
  let patternTimer = null;
  function trackPattern() {
    if (state.pattern === 'off') { clearTimeout(patternTimer); patternTimer = null; return; }
    if (patternTimer) return;
    patternTimer = setTimeout(() => {
      if (state.pattern !== 'off') track('Scale pattern used 1 min', { pattern: state.pattern, mode: state.mode });
    }, 60000);
  }
  function set(patch) {
    const wasPenta = isPenta(state.mode);
    for (const k in TRACKED) if (k in patch && patch[k] !== state[k]) trackChoice(k);
    Object.assign(state, patch);
    const nowPenta = isPenta(state.mode);
    if (state.tuning === 'standard') state.view = 'six';   // the 12-row Spiral only makes sense in all fourths
    // Scale pattern follows the mode family: chroma (3 per string) in diatonic modes, luma (2 per
    // string) in pentatonic ones. Crossing families switches a running pattern to the other kind.
    if (isPenta(state.mode) && state.pattern === 'chroma') state.pattern = 'luma';
    if (!isPenta(state.mode) && state.pattern === 'luma') state.pattern = 'chroma';
    // Entering a pentatonic mode hides the colored chroma dots so only the pentatonic shows;
    // leaving it restores whatever the chroma setting was before.
    // it also turns the luma dots on (they are the whole picture there). Moving between pentatonic
    // modes changes nothing; leaving them restores both settings.
    if (nowPenta && !wasPenta) {
      state.chromaBeforePenta = state.chroma; state.chroma = false;
      state.lumaBeforePenta = state.luma; state.luma = true;
    }
    else if (wasPenta && !nowPenta) {
      state.chroma = state.chromaBeforePenta !== false;
      if (state.lumaBeforePenta !== undefined) state.luma = state.lumaBeforePenta;
    }
    render();
  }

  // What the mode's root looks like on the board: its color in the church modes
  // (the COSTAR degree colors), its Greek letter in the pentatonic modes.
  const DEGREE_COLORS = { 1: 'white/black', 2: 'green', 3: 'yellow', 4: 'orange', 5: 'red', 6: 'blue', 7: 'purple' };
  function rootLabel(mode) {
    const m = Theory.modeById(mode);
    if (m.penta) return Theory.LUMA[m.offset];
    return DEGREE_COLORS[Theory.MAJOR.indexOf(m.offset) + 1];
  }

  // Dark or light text on each colored diatonic mode button.
  // Kevin's choices per palette: the degrees whose buttons get white text (the rest dark).
  // Palettes not listed pick by contrast.
  const WHITE_TEXT = { jewel: [2, 4, 5, 6, 7], paper: [4, 5], studio: [2, 4, 5, 6, 7],
                       okabe: [2, 4, 5, 6, 7], autumn: [2, 4, 5, 6, 7], pop: [5, 6, 7] };
  function contrastModeButtons() {
    const chosen = WHITE_TEXT[state.theme];
    document.querySelectorAll('#modes button[data-degree]').forEach(b => {
      if (b.dataset.degree === '1') { b.style.color = ''; return; }
      if (chosen) { b.style.color = chosen.includes(+b.dataset.degree) ? '#ffffff' : '#111111'; return; }
      const m = getComputedStyle(b).backgroundColor.match(/\d+(\.\d+)?/g);
      if (!m) return;
      const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      const L = 0.2126 * lin(+m[0]) + 0.7152 * lin(+m[1]) + 0.0722 * lin(+m[2]);
      b.style.color = (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#111111' : '#ffffff';
    });
  }

  // ---------- rendering ----------
  function render() {
    const t = themeById(state.theme);
    document.body.className = 'theme-' + t.id + (t.dark ? ' dark' : ' light') + (state.clean ? ' clean' : '') + (state.clean && state.cleanKeepOpen ? ' keep-open' : '') + ((state.clean ? midiPeek : state.midiPill !== false) ? '' : ' no-midi-pill');
    board = Render.build(svg, state);
    trackPattern();
    Live.reset(board, state);
    held.clear();
    $('#badge').textContent = `${Theory.describe(state.root, state.mode)}  ·  root = ${rootLabel(state.mode)}`;
    syncPanel();
    contrastModeButtons();
    save();
  }

  // ---------- mapping played notes onto the board ----------
  function stringFromChannel(ch) {
    if (state.stringMap === 'pitch' || ch < 1 || ch > 6) return null;
    return state.stringMap === 'ch1high' ? 6 - ch : ch - 1; // 0 = lowest string
  }
  function keysForNote(string, pitch) {
    const g = board.geometry;
    if (string != null) {
      const row = string + g.anchorRow;
      let f = pitch - Render.openOfRow(state, row);
      // A hard attack often makes the GR-20 report the note an octave low. The string is
      // right, the octave isn't — so lift it into range rather than lighting every position.
      while (f < 0) f += 12;
      if (f >= 0 && f <= state.frets) return [row + ':' + f];
    }
    const keys = [];
    for (let r = 0; r < g.rows; r++) {
      const f = pitch - Render.openOfRow(state, r);
      if (f >= 0 && f <= state.frets) keys.push(r + ':' + f);
    }
    return keys;
  }

  // ---------- MIDI ----------
  const HOLD_LIMIT_MS = 20000;   // safety net: no note stays lit longer than this without a fresh note-on
  const holdTimers = new Map();
  function releaseHeld(k) {
    clearTimeout(holdTimers.get(k));
    holdTimers.delete(k);
    const keys = held.get(k);
    if (keys) { Live.off(keys); held.delete(k); }
  }
  function releaseChannel(ch, exceptKey) {
    for (const k of [...held.keys()]) if (k.startsWith(ch + ':') && k !== exceptKey) releaseHeld(k);
  }
  function allNotesOff() {
    for (const k of [...held.keys()]) releaseHeld(k);
    Live.allOff();
  }
  const ignoredOn = new Set();   // "channel:note" of notes ignored for being below the minimum loudness
  let firstNoteSent = false;
  Midi.on('noteon', m => {
    if (!firstNoteSent) { firstNoteSent = true; track('MIDI note played'); }
    const pitch = m.note + state.transpose;
    const string = stringFromChannel(m.ch);
    const k = m.ch + ':' + m.note;
    // Notes softer than the Minimum loudness setting are ignored (light touches, slides).
    const last = $('#midi-last');   // "Last note received:" under the MIDI status (shows ignored notes too)
    if (last) last.textContent = `ch ${m.ch} · note ${m.note} = ${Theory.midiName(pitch, board.parent)} · vel ${m.vel}`;
    if (m.vel < state.minVel) { ignoredOn.add(k); return; }
    ignoredOn.delete(k);
    // One string sounds one note at a time: a new note on a per-string channel ends the previous one.
    if (string != null) releaseChannel(m.ch, k);
    const keys = keysForNote(string, pitch);
    held.set(k, keys);
    clearTimeout(holdTimers.get(k));
    holdTimers.set(k, setTimeout(() => releaseHeld(k), HOLD_LIMIT_MS));
    Live.on(keys);
  });
  Midi.on('noteoff', m => {
    const k = m.ch + ':' + m.note;
    if (ignoredOn.delete(k)) return;   // the end of a note that was ignored for being too soft
    releaseHeld(k);
  });
  Midi.on('cc', m => {
    // 120 = All Sound Off, 123 = All Notes Off — guitar synths send these when strings are muted.
    if (m.cc === 120 || m.cc === 123) releaseChannel(m.ch);
  });
  // Program Changes 80–128 (Logic Pro numbers them 79–127) set the display, so a recording can
  // drive it while both hands play. Each number sets ONE option (not a toggle), so a Program Change
  // that arrives twice — Logic's Chase, or a take started mid-song — gives the same result.
  // Same rules and notices as the keys. Song presets keep PC 1–79. Key, Mode and Relative modes are
  // left out (song presets set those); full screen too (Chrome allows it only from a key or a click).
  // Order agreed with Kevin 2026-11-22; the User Guide's table lists the same numbers.
  const PC_ACTIONS = [
    // Logic 79 came later (2026-11-22) and sits below the rest so their numbers don't move.
    ['Hide info, keep open-string names', () => { midiPeek = false; set({ clean: true, cleanKeepOpen: true }); }],
    ['Shortcuts shown',          () => toggleHelp(true)],
    ['Shortcuts hidden',         () => toggleHelp(false)],
    ['Hide info on',             () => { midiPeek = false; set({ clean: true, cleanKeepOpen: false }); }],
    ['Hide info off',            () => { midiPeek = false; set({ clean: false }); }],
    ['MIDI status shown',        () => pcMidiStatus(true)],
    ['MIDI status hidden',       () => pcMidiStatus(false)],
    ['Tuning All Fourths',       () => pcTuning('fourths')],
    ['Tuning Standard',          () => pcTuning('standard')],
    ['Chroma sequence on',       () => isPenta(state.mode) ? notice('Chroma sequence dots with diatonic modes only') : set({ chroma: true })],
    ['Chroma sequence off',      () => set({ chroma: false })],
    ['Chroma labels: none',      () => pcChromaLabel('none')],
    ['Chroma labels: names',     () => pcChromaLabel('name')],
    ['Chroma labels: degrees',   () => pcChromaLabel('degree')],
    ['Luma sequence on',         () => set({ luma: true })],
    ['Luma sequence off',        () => set({ luma: false })],
    ['Luma labels: none',        () => pcLumaLabel('none')],
    ['Luma labels: Greek',       () => pcLumaLabel('greek')],
    ['Luma labels: names',       () => pcLumaLabel('name')],
    ['Luma labels: degrees',     () => pcLumaLabel('degree')],
    ...THEMES.map(t => ['Palette ' + t.name, () => { set({ theme: t.id }); notice('Palette: ' + t.name); }]),
    ['Previous palette',         () => stepPalette(-1)],
    ['Next palette',             () => stepPalette(1)],
    ['Scale pattern on',         () => set({ pattern: isPenta(state.mode) ? 'luma' : 'chroma' })],
    ['Scale pattern off',        () => set({ pattern: 'off' })],
    ['Base fret down',           () => stepPattern(-1)],
    ['Base fret up',             () => stepPattern(1)],
    ['Settings open',            () => togglePanel(true)],
    ['Settings closed',          () => togglePanel(false)],
    ['Dots: all',                () => set({ dots: 'all' })],
    ['Dots: only when played',   () => set({ dots: 'played' })],
    ['Dot size 100%',            () => pcDotSize(100)],
    ['Dot size 75%',             () => pcDotSize(75)],
    ['Dot size 50%',             () => pcDotSize(50)],
    ['Six strings',              () => set({ view: 'six' })],
    ['Twelve strings',           () => state.tuning === 'standard' ? notice('Twelve strings with All Fourths tuning only') : set({ view: 'spiral' })],
    ['Guitar neck',              () => set({ spiralStyle: 'neck' })],
    ['Abstract grid',            () => state.view === 'six' ? notice('Abstract grid with Twelve strings only') : set({ spiralStyle: 'grid' })],
    ['Orientation Standard',     () => set({ orientation: 'standard' })],
    ['Orientation Mirror',       () => set({ orientation: 'mirror' })],
    ['Clear notes (Esc)',        () => runShortcut('escape')],
  ];
  const PC_ACTION_FIRST = 79;   // MIDI program 79 (0-based, as Logic counts) = the app's PC 80
  function pcMidiStatus(show) {
    if (state.clean) { midiPeek = show; render(); } else set({ midiPill: show });
    notice('MIDI status ' + (show ? 'shown' : 'hidden'));
  }
  function pcTuning(t) {
    const wasTwelve = state.view !== 'six';
    set({ tuning: t });
    notice('Tuning: ' + (t === 'standard' ? 'Standard' + (wasTwelve ? ' · Six strings shown (Twelve strings with All Fourths only)' : '') : 'All Fourths'));
  }
  function pcChromaLabel(v) {
    if (isPenta(state.mode)) { notice('Chroma dot labels with diatonic modes only'); return; }
    set({ chromaLabel: v });
    notice('Chroma dots: ' + { none: 'no labels', name: 'note names', degree: 'scale degrees' }[v]);
  }
  function pcLumaLabel(v) {
    set({ lumaLabel: v });
    notice('Luma dots: ' + { none: 'no labels', greek: 'Greek letters', name: 'note names', degree: 'scale degrees' }[v]);
  }
  function pcDotSize(v) { set({ dotSize: v }); notice('Dot size: ' + v + '%'); }
  Midi.on('program', m => {
    if (state.pcChannel !== 'any' && m.ch !== +state.pcChannel) return;
    const a = PC_ACTIONS[m.program - PC_ACTION_FIRST];
    if (a) { a[1](); return; }
    const p = state.presets[m.program];
    if (p) {
      set({ root: p.root, mode: p.mode });
      notice(`PC ${m.program + 1}: ${p.name ? p.name + ' — ' : ''}${Theory.describe(p.root, p.mode)}`);
    } else {
      notice(`PC ${m.program + 1}: no preset`);
    }
  });
  let midiReady = false;
  function midiStatus(text, cls) {
    $('#midi-status').textContent = 'Status: ' + text;
    const pill = $('#midi-pill');
    pill.textContent = 'MIDI: ' + text;
    pill.className = cls;
  }
  let midiConnectSent = false;
  Midi.on('devices', list => {
    midiReady = true;
    if (!midiConnectSent) { midiConnectSent = true; track('MIDI connected', { inputs: list.length }); }
    // Before 2026-12-20 one input was chosen from a list (saved as an id). Carry that choice over once.
    if (state.midiInputs === null && state.midiDevice !== 'all') {
      const old = list.find(i => i.id === state.midiDevice);
      if (old) { state.midiInputs = [old.name]; save(); }
    }
    renderMidiInputs(list);
  });
  // Tick boxes, one per input the computer has. midiInputs null = all ticked (the default).
  function renderMidiInputs(list) {
    const box = $('#midiInputs');
    box.innerHTML = '';
    const names = [...new Set(list.map(i => i.name))];
    const ticked = n => state.midiInputs === null || state.midiInputs.includes(n);
    for (const n of names) {
      const lab = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = ticked(n);
      cb.onchange = () => {
        const now = names.filter(x => x === n ? cb.checked : ticked(x));
        // keep ticks for saved devices that are unplugged right now
        const away = (state.midiInputs || []).filter(x => !names.includes(x));
        state.midiInputs = now.length === names.length && !away.length ? null : [...now, ...away];
        save();
        applyMidiInputs(list);
      };
      lab.append(cb, ' ' + n);
      box.append(lab);
    }
    applyMidiInputs(list);
  }
  function applyMidiInputs(list) {
    Midi.select(state.midiInputs);
    const all = [...new Set(list.map(i => i.name))];
    const heard = all.filter(n => state.midiInputs === null || state.midiInputs.includes(n));
    $('#midiInputsTitle').textContent = `Listen to these inputs (${heard.length} of ${all.length} ticked)`;
    if (!list.length) midiStatus('ready, but no MIDI inputs found. Is the interface plugged in?', 'waiting');
    else if (!heard.length) midiStatus('ready, but no input is ticked. Tick one under Settings > MIDI.', 'waiting');
    else midiStatus('ready — ' + heard.join(', '), 'ready');
  }
  Midi.on('error', e => {
    // Embedded preview windows (Granular's preview, Electron apps) look like Chrome but can't grant MIDI access.
    const ua = navigator.userAgent;
    const embedded = /Electron/i.test(ua) || !/Chrome\//.test(ua);
    if (embedded) midiStatus('not available in this preview window — use the Google Chrome window instead', 'waiting');
    else midiStatus('blocked by Chrome. Click the icon at the left of the address bar, allow MIDI devices, then reload.', 'error');
  });
  function connectMidi() {
    if (!Midi.supported()) { midiStatus('not available in this browser. Use Google Chrome.', 'error'); return; }
    if (midiReady) return;
    midiStatus('waiting for Chrome’s permission — look for an "Allow" bubble under the address bar', 'waiting');
    Midi.init();
  }

  // ---------- pointer testing (click a position to "play" it) ----------
  function svgPoint(e) {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }
  function nearest(pt) {
    let best = null, bestD = Infinity;
    for (const pos of board.positions.values()) {
      const d = Math.hypot(pos.x - pt.x, pos.y - pt.y);
      if (d < bestD) { bestD = d; best = pos; }
    }
    return best && bestD <= best.hitR * 1.3 ? best : null;   // full-size target even when dots are small
  }
  svg.addEventListener('pointerdown', e => {
    const pos = nearest(svgPoint(e));
    if (!pos) return;
    if (e.shiftKey && pos.row === board.geometry.anchorRow) { set({ patternFret: pos.fret }); return; }
    pointerKey = pos.key;
    Live.on([pointerKey]);
    svg.setPointerCapture(e.pointerId);
  });
  const pointerRelease = () => { if (pointerKey) { Live.off([pointerKey]); pointerKey = null; } };
  svg.addEventListener('pointerup', pointerRelease);
  svg.addEventListener('pointercancel', pointerRelease);

  // ---------- panel ----------
  function buttonGroup(container, items, field) {
    container.innerHTML = '';
    items.forEach((label, i) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.dataset.value = i;
      b.onclick = () => set({ [field]: i });
      container.appendChild(b);
    });
  }
  function buildPanel() {
    buttonGroup($('#roots'), ROOT_LABELS, 'root');
    // Church modes in one row, pentatonic modes in the row below, in MODES order; each button's value is the mode id.
    for (const [box, penta] of [[$('#modes'), false], [$('#pentas'), true]]) {
      box.innerHTML = '';
      Theory.MODES.forEach(m => {
        if (!!m.penta !== penta) return;
        const b = document.createElement('button');
        // Each button leads with what its root is in the system: the chroma degree (1-Ionian … 7-Locrian)
        // or the luma letter (α-Ritsu … ε-Man Gong). Kevin is trying this out (2026-11-12).
        const tag = m.penta ? Theory.LUMA[m.offset] : Theory.MAJOR.indexOf(m.offset) + 1;
        b.textContent = `${tag}-${m.short || m.name}`;
        b.title = m.name;
        b.dataset.value = m.id;
        if (!m.penta) b.dataset.degree = tag;   // colors the button with its root's chroma color (style.css)
        // Shift-click: Relative modes — jump to this mode keeping the same notes (the root moves).
        b.onclick = e => {
          const cur = Theory.modeById(state.mode);
          if (e.shiftKey && !!cur.penta === !!m.penta) {
            set({ mode: m.id, root: Theory.mod(Theory.parentRoot(state.root, cur.id) + m.offset, 12) });
            notice('Relative mode: ' + Theory.describe(state.root, state.mode));
          } else set({ mode: m.id });
        };
        box.appendChild(b);
      });
    }
    const tc = $('#themes');
    for (const t of THEMES) {
      // Each row carries its palette's class, so its dots and background show that palette's real colors.
      const b = document.createElement('button');
      b.className = 'theme-row theme-' + t.id + (t.dark ? ' dark' : ' light');
      b.dataset.value = t.id;
      b.innerHTML = `<span class="tname">${t.name}</span><span class="tdots">` +
        `<span class="half"></span><span class="d2"></span><span class="d3"></span><span class="d4"></span>` +
        `<span class="d5"></span><span class="d6"></span><span class="d7"></span><span class="dl"></span></span>`;
      b.onclick = () => set({ theme: t.id });
      tc.appendChild(b);
    }

    document.querySelectorAll('.btn-row[data-field]').forEach(row => {
      row.querySelectorAll('button').forEach(b => {
        b.onclick = () => {
          const v = b.dataset.value;
          set({ [row.dataset.field]: row.dataset.field === 'dotSize' ? +v : v });
        };
      });
    });
    for (const id of ['chroma', 'luma', 'clean', 'midiPill']) {
      $('#' + id).onchange = e => { if (id === 'clean') midiPeek = false; set({ [id]: e.target.checked }); };
    }
    // "…but keep open-string names": ticking it also hides the info; unticking keeps the info hidden.
    $('#cleanKeepOpen').onchange = e => { midiPeek = false; set(e.target.checked ? { clean: true, cleanKeepOpen: true } : { cleanKeepOpen: false }); };
    $('#patternFret').onchange = e => set({ patternFret: clamp(+e.target.value, 0, state.frets) });
    $('#frets').onchange = e => set({ frets: clamp(+e.target.value, 12, 24) });
    $('#transpose').onchange = e => set({ transpose: clamp(+e.target.value, -24, 24) });
    $('#minVel').onchange = e => set({ minVel: clamp(Math.round(+e.target.value) || 0, 0, 127) });

    const ol = $('#openLow');
    for (let m = 33; m <= 47; m++) {
      let label = Theory.midiName(m, 0);
      if (m === 40) label += ' (standard)';
      ol.add(new Option(label, m));
    }
    ol.onchange = e => set({ openLow: +e.target.value });
    $('#stringMap').onchange = e => set({ stringMap: e.target.value });
    const pcc = $('#pcChannel');
    pcc.add(new Option('Any channel', 'any'));
    for (let c = 1; c <= 16; c++) pcc.add(new Option('Channel ' + c, c));
    pcc.onchange = e => set({ pcChannel: e.target.value });

    $('#preset-add').onclick = () => {
      state.presets.push({ name: 'New song', root: state.root, mode: state.mode });
      buildPresets(); save();
    };
    $('#panel-toggle').onclick = () => togglePanel();
    // A clicked button keeps the keyboard focus, and once a shortcut is pressed Chrome draws a focus
    // outline round it, which then looks like a second selection. Let go of the focus after each click.
    $('#panel').addEventListener('click', e => { const b = e.target.closest('button'); if (b) b.blur(); });
    $('#panel-close').onclick = () => togglePanel(false);
    $('#help-chip').onclick = () => toggleHelp();
    $('#settings-chip').onclick = () => togglePanel(false);
    $('#fullscreen').onclick = () => toggleFullscreen();
    $('#midi-connect').onclick = () => connectMidi();
    buildPresets();
  }
  function buildPresets() {
    const box = $('#presets');
    box.innerHTML = '';
    state.presets.forEach((p, i) => {
      const row = document.createElement('div');
      row.className = 'preset';
      row.innerHTML = `<span class="pc">PC ${i + 1}</span><input class="pname" placeholder="Song name"><select class="proot"></select><select class="pmode"></select><button class="pload" title="Load this preset">▶</button><button class="pdel" title="Remove">×</button>`;
      const name = row.querySelector('.pname'), rs = row.querySelector('.proot'), ms = row.querySelector('.pmode');
      name.value = p.name;
      ROOT_LABELS.forEach((l, j) => rs.add(new Option(l, j)));
      Theory.MODES.forEach(md => ms.add(new Option(md.name, md.id)));
      rs.value = p.root; ms.value = p.mode;
      name.onchange = e => { p.name = e.target.value; save(); };
      rs.onchange = e => { p.root = +e.target.value; save(); };
      ms.onchange = e => { p.mode = e.target.value; save(); };
      row.querySelector('.pload').onclick = () => set({ root: p.root, mode: p.mode });
      row.querySelector('.pdel').onclick = () => { state.presets.splice(i, 1); buildPresets(); save(); };
      box.appendChild(row);
    });
  }
  function syncPanel() {
    const mark = (container, value) => container.querySelectorAll('button').forEach(b =>
      b.classList.toggle('active', String(b.dataset.value) === String(value)));
    mark($('#roots'), state.root);
    mark($('#modes'), state.mode);
    mark($('#pentas'), state.mode);
    mark($('#themes'), themeById(state.theme).id);
    document.querySelectorAll('.btn-row[data-field]').forEach(row => mark(row, state[row.dataset.field]));
    const spiralBtn = document.querySelector('.btn-row[data-field="view"] button[data-value="spiral"]');
    spiralBtn.disabled = state.tuning === 'standard';
    spiralBtn.title = spiralBtn.disabled ? 'Twelve strings needs All Fourths tuning' : '';
    // The six-string view is always drawn as a guitar neck, so there the grid style is unavailable and
    // "Guitar neck" shows as chosen. The saved choice is kept for when Twelve strings comes back.
    const styleRow = document.querySelector('.btn-row[data-field="spiralStyle"]');
    if (state.view === 'six') mark(styleRow, 'neck');
    styleRow.querySelector('button[data-value="grid"]').disabled = state.view === 'six';
    for (const id of ['chroma', 'luma', 'clean', 'midiPill']) $('#' + id).checked = state[id] !== false;
    $('#cleanKeepOpen').checked = state.clean && state.cleanKeepOpen;
    $('#chroma').disabled = isPenta(state.mode);   // no chroma dots in pentatonic modes
    const patRow = document.querySelector('.btn-row[data-field="pattern"]');
    patRow.querySelector('[data-value="chroma"]').disabled = isPenta(state.mode);
    patRow.querySelector('[data-value="luma"]').disabled = !isPenta(state.mode);
    if (isPenta(state.mode)) $('#chroma').checked = false;
    $('#patternFret').value = state.patternFret;
    $('#frets').value = state.frets;
    $('#transpose').value = state.transpose;
    $('#minVel').value = state.minVel;
    $('#openLow').value = state.openLow;
    $('#stringMap').value = state.stringMap;
    $('#pcChannel').value = state.pcChannel;
    const parent = Theory.parentRoot(state.root, state.mode);
    const pn = Theory.noteName(parent, parent);
    const rn = Theory.noteName(state.root, parent);
    const m = Theory.modeById(state.mode);
    // Wording is Kevin's (2026-11-11). Pentatonic modes show no chroma dots, so no colors are mentioned.
    let hint;
    if (isPenta(state.mode)) hint = `The ${rn} root (scale degree 1) is the luma sequence ${Theory.LUMA[m.offset]} note.`;
    else if (m.offset === 0) hint = `The ${rn} root is white/black: it is the "1" of its chroma sequence.`;
    else hint = `The ${rn} root is ${rootLabel(state.mode)}. Its relative major ("1" of its chroma sequence) is ${pn}.`;
    $('#key-hint').textContent = hint;
    $('#panel').classList.toggle('hidden', !state.panelOpen);
  }
  function togglePanel(force) {
    state.panelOpen = force === undefined ? !state.panelOpen : force;
    $('#panel').classList.toggle('hidden', !state.panelOpen);
    save();
  }
  // The shortcut bubble floats over the bottom of the page; the board stays where it is.
  function toggleHelp(force) {
    const h = $('#help');
    h.classList.toggle('hidden', force === undefined ? !h.classList.contains('hidden') : !force);
  }
  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen();
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, isNaN(v) ? lo : v)); }

  // A notice at the top centre: why a shortcut did nothing (a rule blocked it), or what a
  // multi-choice shortcut just switched to (palette, dot size, dot labels, song presets).
  let noticeTimer = null;
  function notice(msg) {
    const n = $('#notice');
    n.textContent = msg;
    n.classList.add('show');
    clearTimeout(noticeTimer);
    // Longer sentences (with a second part after " · ") stay up for 5 seconds, short ones 3.5.
    noticeTimer = setTimeout(() => n.classList.remove('show'), msg.length > 50 ? 5000 : 3500);
  }

  // Move the pattern start to the previous/next scale note on the low string.
  function stepPattern(dir) {
    // With the pattern off, [ ] turns it on first (the kind that fits the mode, as P does) and then moves
    // it — Kevin chose this over refusing, 2026-11-22.
    if (state.pattern === 'off') { set({ pattern: isPenta(state.mode) ? 'luma' : 'chroma' }); notice('Scale pattern on'); }
    const kind = state.pattern;
    const parent = Theory.parentRoot(state.root, state.mode);
    const inSet = f => Theory.classify(Theory.mod(state.openLow + f, 12), parent).kind === kind;
    let f = state.patternFret;
    while (f <= state.frets && !inSet(f)) f++;
    let g = f + dir;
    while (g >= 0 && g <= state.frets && !inSet(g)) g += dir;
    if (g >= 0 && g <= state.frets) set({ patternFret: g });
    else notice('No further scale note on the low string that way');
  }

  function stepPalette(dir) {
    const i = THEMES.indexOf(themeById(state.theme));
    const next = THEMES[(i + dir + THEMES.length) % THEMES.length];
    set({ theme: next.id });
    notice('Palette: ' + next.name);
  }

  // Relative modes (Shift+↑ ↓): keep the same notes and move the root to the previous/next mode
  // that shares them: C Ionian → D Dorian → E Phrygian …, or Ritsu → Minor → Major … in pentatonic.
  function stepRelative(dir) {
    const cur = Theory.modeById(state.mode);
    const family = Theory.MODES.filter(m => !!m.penta === !!cur.penta);
    const next = family[Theory.mod(family.indexOf(cur) + dir, family.length)];
    const parent = Theory.parentRoot(state.root, cur.id);
    set({ mode: next.id, root: Theory.mod(parent + next.offset, 12) });
    notice('Relative mode: ' + Theory.describe(state.root, state.mode));
  }

  // ---------- keyboard ----------
  const SHORTCUT_KEYS = 'hkfvodclgnistpmau[],.<>';
  // While the Userback suggestion form or its screen markup is open, keys belong to it.
  const userbackOpen = () => [...document.querySelectorAll('.userback-controls, .userback-overlay, .userback-toolbar-tool')]
    .some(el => el.getClientRects().length);
  document.addEventListener('keydown', e => {
    if (userbackOpen()) return;
    const t = e.target;
    // A ticked checkbox keeps the focus but takes no typing, so shortcuts carry on there.
    const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName) && t.type !== 'checkbox';
    if (typing) {
      // A shortcut letter in a number box or a list leaves it and runs the shortcut (Kevin, 2026-11-22;
      // it used to pause with a notice). Leaving commits a typed number, and taking the key stops a
      // list from jumping to an item starting with that letter. In a text box (a song name) letters
      // are being typed on purpose, so they stay there.
      const shortcutLetter = (t.type === 'number' || t.tagName === 'SELECT') && !e.metaKey && !e.ctrlKey && !e.altKey
          && e.key.length === 1 && SHORTCUT_KEYS.includes(e.key.toLowerCase());
      if (!shortcutLetter) return;
      t.blur();
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (runShortcut(e.key.toLowerCase(), e.shiftKey)) e.preventDefault();
  });

  // One shortcut, by its key name in lower case. Returns false for a key that isn't a shortcut.
  function runShortcut(key, shift) {
    switch (key) {
      case 'h': togglePanel(); break;
      case 'k': toggleHelp(); break;
      case 'f': toggleFullscreen(); break;
      case 'v':
        if (state.tuning === 'standard') { notice('Twelve strings with All Fourths tuning only'); break; }
        set({ view: state.view === 'six' ? 'spiral' : 'six' });
        break;
      case 't': {   // T = Tuning (palettes are < >)
        const toStandard = state.tuning !== 'standard', wasTwelve = state.view !== 'six';
        set({ tuning: toStandard ? 'standard' : 'fourths' });
        notice('Tuning: ' + (toStandard ? 'Standard' + (wasTwelve ? ' · Six strings shown (Twelve strings with All Fourths only)' : '') : 'All Fourths'));
        break;
      }
      case 'a':
        if (state.view === 'six') { notice('Abstract grid with Twelve strings only · Type V for twelve strings'); break; }
        set({ spiralStyle: state.spiralStyle === 'grid' ? 'neck' : 'grid' });
        notice('Fretboard style: ' + (state.spiralStyle === 'grid' ? 'Abstract grid' : 'Guitar neck'));
        break;
      case 'o': set({ orientation: state.orientation === 'mirror' ? 'standard' : 'mirror' }); break;
      case 'd': set({ dots: state.dots === 'all' ? 'played' : 'all' }); break;
      case 'c':
        if (isPenta(state.mode)) { notice('Chroma sequence dots with diatonic modes only'); break; }
        set({ chroma: !state.chroma });
        break;
      case 'l': set({ luma: !state.luma }); break;
      case 'g': {
        const order = ['none', 'greek', 'name', 'degree'];
        const next = order[(order.indexOf(state.lumaLabel) + 1) % order.length];
        set({ lumaLabel: next });
        // G did its job, so the message only names the choice (no pointer to N).
        notice('Luma dots: ' + { none: 'no labels', greek: 'Greek letters', name: 'note names', degree: 'scale degrees' }[next]);
        break;
      }
      case 'n': {
        if (isPenta(state.mode)) { notice('Chroma dot labels with diatonic modes only · Type G for luma sequence labels'); break; }
        const order = ['none', 'name', 'degree'];
        const next = order[(order.indexOf(state.chromaLabel) + 1) % order.length];
        set({ chromaLabel: next });
        notice('Chroma dots: ' + { none: 'no labels', name: 'note names', degree: 'scale degrees' }[next]);
        break;
      }
      case 'i':   // hide info (open-string names too); from the U kind of hiding, I switches to this one
      case 'u': { // hide info but keep the open-string names
        const keep = key === 'u';
        if (state.clean && midiPeek) { midiPeek = false; render(); notice('MIDI status hidden'); break; }
        midiPeek = false;
        set(state.clean && !!state.cleanKeepOpen === keep ? { clean: false } : { clean: true, cleanKeepOpen: keep });
        break;
      }
      case 'm':
        if (state.clean) { midiPeek = !midiPeek; render(); }
        else set({ midiPill: state.midiPill === false });
        notice('MIDI status ' + ((state.clean ? midiPeek : state.midiPill) ? 'shown' : 'hidden'));
        break;
      case 's': {
        const sizes = [100, 75, 50];
        const next = sizes[(sizes.indexOf(+state.dotSize) + 1) % sizes.length];
        set({ dotSize: next });
        notice('Dot size: ' + next + '%');
        break;
      }
      // Palettes: > (the . key) forward, < (the , key) back.
      case '.': case '>': stepPalette(1); break;
      case ',': case '<': stepPalette(-1); break;
      case 'p': {
        // Off ↔ the pattern kind that fits the mode: chroma in diatonic modes, luma in pentatonic ones.
        const kind = isPenta(state.mode) ? 'luma' : 'chroma';
        set({ pattern: state.pattern === 'off' ? kind : 'off' });
        break;
      }
      case '[': stepPattern(-1); break;
      case ']': stepPattern(1); break;
      case 'arrowleft': set({ root: Theory.mod(state.root - 1, 12) }); break;
      case 'arrowright': set({ root: Theory.mod(state.root + 1, 12) }); break;
      case 'arrowup':
      case 'arrowdown': {
        if (shift) { stepRelative(key === 'arrowup' ? -1 : 1); break; }
        const k = Theory.MODES.findIndex(m => m.id === state.mode) + (key === 'arrowup' ? -1 : 1);
        set({ mode: Theory.MODES[Theory.mod(k, Theory.MODES.length)].id });
        break;
      }
      case 'escape': toggleHelp(false); togglePanel(false); allNotesOff(); break;
      default: return false;
    }
    return true;
  }

  // ---------- start ----------
  buildPanel();
  render();
  if (firstVisit) toggleHelp(true);   // a newcomer sees the keyboard shortcuts once; K or Esc closes them
  connectMidi();
  // index.html?panel=1#palette opens the settings scrolled to that section.
  if (location.hash) { const target = document.querySelector(location.hash); if (target) target.scrollIntoView(); }
  // Chrome may only show its permission bubble in response to a click, so try again on the first click.
  document.addEventListener('pointerdown', () => { if (!midiReady) connectMidi(); }, { capture: true });
})();
