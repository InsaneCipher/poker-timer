"use strict";

// Change these to set what new visitors start with.
const DEFAULTS = { start: 10, multiplier: 2, minutes: 5 };

const FELTS = 6; // number of colour schemes in style.css
const MAX_BLIND = 1e9;
const STORAGE_KEY = "poker-timer";

const $ = (id) => document.getElementById(id);

/* ---------- Saved data ---------- */

function load() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings, game, soundOn, savedAt: Date.now() }));
  } catch {
    // Private browsing can block storage. The timer still works without it.
  }
}

const saved = load();
let settings = { ...DEFAULTS, ...saved.settings };
let soundOn = saved.soundOn !== false;
let game = saved.game || newGame();

// A quick refresh carries on. After a longer gap, come back paused where it was.
if (game.running && Date.now() - saved.savedAt > 15000) {
  game.remaining = Math.max(1000, game.endsAt - saved.savedAt);
  game.running = false;
}

function newGame() {
  const duration = settings.minutes * 60000;
  return { level: 0, running: false, started: false, duration, remaining: duration, endsAt: 0 };
}

/* ---------- Blinds ---------- */

// Multipliers such as 1.5 give awkward amounts (22.5), so those are rounded to
// amounts you can make with chips. Exact amounts are left alone. Works in pence.
function smallBlinds({ start, multiplier }, count) {
  const first = Math.round(start * 100);
  const units = first % 100 === 0 ? [2500, 500, 100] : [5, 1];
  const unit = units.find((u) => first % u === 0 && u <= first / 2) || units[units.length - 1];
  const blinds = [first];
  while (blinds.length < count) {
    const previous = blinds[blinds.length - 1];
    const exact = first * Math.pow(multiplier, blinds.length);
    let value = Math.round(exact / unit + 1e-9) * unit;
    if (value <= previous) value = previous + unit;
    blinds.push(Math.min(value, MAX_BLIND * 100));
  }
  return blinds.map((b) => b / 100);
}

function format(n) {
  if (n >= 1e6) return n.toLocaleString("en-GB", { notation: "compact", maximumFractionDigits: 2 });
  const digits = Number.isInteger(n) ? 0 : 2;
  return n.toLocaleString("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

const pair = (small) => `${format(small)} / ${format(small * 2)}`;

/* ---------- Drawing ---------- */

function timeLeft() {
  return game.running ? Math.max(0, game.endsAt - Date.now()) : game.remaining;
}

function clock(ms) {
  const total = Math.ceil(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function drawTime() {
  const left = timeLeft();
  const text = clock(left);
  if ($("time").textContent !== text) {
    $("time").textContent = text;
    $("time").classList.toggle("long", text.length > 5);
    document.title = game.started ? `${text} – Poker timer` : "Poker timer";
  }
  $("sweep").style.strokeDasharray = left >= game.duration ? "none" : ""; // no seam when full
  $("sweep").style.strokeDashoffset = 100 * (1 - Math.min(1, left / game.duration));
}

function drawLevel() {
  const blinds = smallBlinds(settings, game.level + 2);
  const now = blinds[game.level];
  document.documentElement.dataset.felt = game.level % FELTS;
  document.querySelector('meta[name="theme-color"]').content =
    getComputedStyle(document.documentElement).getPropertyValue("--felt").trim();
  $("level").textContent = `Level ${game.level + 1}`;
  $("small").textContent = format(now);
  $("big").textContent = format(now * 2);
  $("current").style.setProperty("--chars", Math.max(7, pair(now).length));
  $("next").textContent = `Next: ${pair(blinds[game.level + 1])}`;
  $("prev").disabled = game.level === 0;
  $("toggle").textContent = game.running ? "Pause" : game.started ? "Resume" : "Start";
  $("status").textContent = game.running ? "until blinds go up" : game.started ? "Paused" : "Ready to start";
  $("sound").textContent = soundOn ? "Sound on" : "Sound off";
}

function draw() {
  drawLevel();
  drawTime();
}

/* ---------- Playing ---------- */

function toggle() {
  wakeAudio();
  if (game.running) {
    game.remaining = timeLeft();
    game.running = false;
  } else {
    game.endsAt = Date.now() + game.remaining;
    game.running = true;
    game.started = true;
  }
  keepScreenOn();
  save();
  draw();
}

function goToLevel(level) {
  game.level = Math.max(0, level);
  game.duration = settings.minutes * 60000;
  game.remaining = game.duration;
  game.endsAt = Date.now() + game.duration;
  lastBeep = 0;
  save();
  draw();
}

function restart() {
  game = newGame();
  keepScreenOn();
  save();
  draw();
}

let lastBeep = 0;
let lastSave = 0;
let lastTick = Date.now();

function tick() {
  const now = Date.now();
  const previousTick = lastTick;
  lastTick = now;
  if (!game.running) return;

  // The computer was asleep past the end of the level: pause where it left off.
  if (now - game.endsAt > 70000) {
    game.remaining = Math.min(game.duration, Math.max(1000, game.endsAt - previousTick));
    game.running = false;
    keepScreenOn();
    save();
    draw();
    return;
  }

  if (now >= game.endsAt) {
    // Loop in case a slow tick skipped a very short level.
    while (now >= game.endsAt) {
      game.level += 1;
      game.duration = settings.minutes * 60000;
      game.endsAt += game.duration;
    }
    lastBeep = 0;
    playLevelUp();
    $("announce").textContent = `Blinds are now ${pair(smallBlinds(settings, game.level + 1)[game.level])}`;
    save();
    draw();
    return;
  }

  const seconds = Math.ceil((game.endsAt - now) / 1000);
  if (seconds <= 3 && seconds !== lastBeep) {
    lastBeep = seconds;
    note(660, 0, 0.12, 0.25);
  }
  if (now - lastSave > 2000) {
    lastSave = now;
    save();
  }
  drawTime();
}

// Browsers slow page timers in background tabs but not worker timers.
try {
  const source = "setInterval(() => postMessage(0), 100)";
  const worker = new Worker(URL.createObjectURL(new Blob([source], { type: "text/javascript" })));
  worker.onmessage = tick;
  worker.onerror = () => setInterval(tick, 100);
} catch {
  setInterval(tick, 100);
}

/* ---------- Sound ---------- */

let audio;

// Browsers only allow sound after a click or key press.
function wakeAudio() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!audio && Context) audio = new Context();
  if (audio && audio.state !== "running") audio.resume().catch(() => {});
}

function note(frequency, delay, length, volume) {
  if (!soundOn || !audio || audio.state !== "running") return;
  const at = audio.currentTime + delay;
  const tone = audio.createOscillator();
  const gain = audio.createGain();
  tone.type = "triangle";
  tone.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  tone.connect(gain).connect(audio.destination);
  tone.start(at);
  tone.stop(at + length + 0.05);
}

function playLevelUp() {
  [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.14, i === 3 ? 1.4 : 0.5, 0.5));
}

/* ---------- Keep the screen on while running ---------- */

let wakeLock;

async function keepScreenOn() {
  try {
    if (game.running && document.visibilityState === "visible") {
      if (!wakeLock || wakeLock.released) wakeLock = await navigator.wakeLock.request("screen");
    } else if (!game.running && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    // Not supported, or refused on low battery.
  }
}

document.addEventListener("visibilitychange", keepScreenOn);

/* ---------- Settings ---------- */

const dialog = $("settings");
const fields = ["start", "multiplier", "minutes"];

function fillForm(values) {
  fields.forEach((f) => { $(f).value = values[f]; });
  drawPreview();
}

function readForm() {
  return Object.fromEntries(fields.map((f) => [f, Number($(f).value)]));
}

function drawPreview() {
  if (!$("start").checkValidity() || !$("multiplier").checkValidity()) return;
  $("preview").replaceChildren(...smallBlinds(readForm(), 6).map((small) => {
    const item = document.createElement("li");
    item.textContent = pair(small);
    return item;
  }));
}

$("open-settings").addEventListener("click", () => {
  fillForm(settings);
  $("midgame").hidden = !game.started;
  $("restart").hidden = !game.started && game.level === 0;
  dialog.showModal();
});

$("form").addEventListener("input", drawPreview);

$("form").addEventListener("submit", () => {
  settings = readForm();
  if (!game.started) {
    game.duration = game.remaining = settings.minutes * 60000;
  }
  save();
  draw();
});

$("cancel").addEventListener("click", () => dialog.close());
$("defaults").addEventListener("click", () => fillForm(DEFAULTS));
$("restart").addEventListener("click", () => {
  restart();
  dialog.close();
});

/* ---------- Buttons and keys ---------- */

$("toggle").addEventListener("click", toggle);
$("prev").addEventListener("click", () => goToLevel(game.level - 1));
$("skip").addEventListener("click", () => goToLevel(game.level + 1));

$("sound").addEventListener("click", () => {
  soundOn = !soundOn;
  wakeAudio();
  save();
  drawLevel();
});

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}

if (!document.fullscreenEnabled) $("fullscreen").hidden = true; // iPhones
$("fullscreen").addEventListener("click", toggleFullscreen);
document.addEventListener("fullscreenchange", () => {
  $("fullscreen").textContent = document.fullscreenElement ? "Exit full screen" : "Full screen";
});

document.addEventListener("keydown", (e) => {
  if (dialog.open || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.key === " " && e.target.tagName !== "BUTTON") {
    e.preventDefault();
    toggle();
  } else if (e.key === "ArrowRight") {
    goToLevel(game.level + 1);
  } else if (e.key === "ArrowLeft" && game.level > 0) {
    goToLevel(game.level - 1);
  } else if (e.key.toLowerCase() === "f" && document.fullscreenEnabled) {
    toggleFullscreen();
  }
});

// After a refresh mid-game, sound comes back with the first click or key press.
["pointerdown", "keydown"].forEach((type) => document.addEventListener(type, wakeAudio));

keepScreenOn();
draw();
