// Small helpers shared by every page. All text goes in as text nodes, never as HTML.

export const FEATURES = ["danceability", "energy", "loudness", "speechiness", "acousticness",
  "instrumentalness", "liveness", "valence", "tempo"];

export const MEANING = {
  danceability: "How well it suits dancing: steady beat and tempo",
  energy: "How intense and active it feels",
  loudness: "Average volume, in decibels",
  speechiness: "How much of it is spoken words",
  acousticness: "How likely it is to be acoustic",
  instrumentalness: "How likely it is to have no vocals",
  liveness: "How likely it was recorded with an audience",
  valence: "How happy (high) or sad (low) it sounds",
  tempo: "Speed, in beats per minute",
};

function put(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child !== null && child !== undefined && child !== false) node.append(child);
  }
  return node;
}

export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "style") node.style.cssText = value;
    else if (key === "value") node.value = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  return put(node, children);
}

export function s(tag, attrs = {}, ...children) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return put(node, children);
}

const cache = new Map();
export async function get(path) {
  if (!cache.has(path)) {
    const request = fetch(path).then((r) => {
      if (!r.ok) throw Object.assign(new Error(`${path} answered ${r.status}`), { status: r.status });
      return r.json();
    });
    request.catch(() => cache.delete(path));
    cache.set(path, request);
  }
  return cache.get(path);
}

export const pct = (v, digits = 0) => `${v.toFixed(digits)}%`;
// One decimal with a real minus sign, and never "−0.0".
export const decimal = (v) => { const t = Math.abs(v).toFixed(1); return v < 0 && t !== "0.0" ? `−${t}` : t; };
export const signed = (v) => (v > 0 && decimal(v) !== "0.0" ? "+" : "") + decimal(v);
export const count = (v) => v.toLocaleString("en-US");
export const capital = (t) => t[0].toUpperCase() + t.slice(1);
export function amount(feature, v) {
  if (feature === "tempo") return `${Math.round(v)} BPM`;
  if (feature === "loudness") return `${v.toFixed(1).replace("-", "−")} dB`;
  return v.toFixed(2);
}

const tip = document.getElementById("tip");
export function showTip(text, x, y) {
  tip.textContent = text;
  tip.hidden = false;
  const box = tip.getBoundingClientRect();
  const left = Math.min(Math.max(8, x + 14), innerWidth - box.width - 8);
  const top = y - box.height - 12 < 8 ? y + 18 : y - box.height - 12;
  tip.style.transform = `translate(${left}px, ${top}px)`;
}
export const hideTip = () => { tip.hidden = true; };
export function withTip(node, text) {
  node.addEventListener("pointermove", (e) => showTip(text, e.clientX, e.clientY));
  node.addEventListener("pointerleave", hideTip);
  node.addEventListener("focus", () => {
    const box = node.getBoundingClientRect();
    if (node.matches(":focus-visible")) showTip(text, box.left + box.width / 2, box.top);
  });
  node.addEventListener("blur", hideTip);
  return node;
}

// A slider whose filled part follows the handle. Call paint() after setting its value in code.
export function rangeInput(attrs) {
  const input = h("input", { type: "range", ...attrs });
  input.paint = () => input.style.setProperty("--at", `${((input.value - input.min) / (input.max - input.min)) * 100}%`);
  input.addEventListener("input", input.paint);
  return input;
}

export const head = (title, text) => h("div", { class: "head" }, h("h1", {}, title), text && h("p", {}, text));
export const card = (title, ...children) => h("section", { class: "card" }, title && h("h2", {}, title), children);
export const note = (...text) => h("p", { class: "note" }, text);
export const stats = (pairs) => h("dl", { class: "stats" },
  pairs.map(([label, value]) => h("div", {}, h("dt", {}, label), h("dd", {}, value))));
export const legend = (items) => h("div", { class: "legend" },
  items.map(([color, label]) => h("span", {}, h("i", { class: "sw", style: `background:${color}` }), label)));

export function table(columns, rows) {
  return h("div", { class: "scroll", tabindex: 0 }, h("table", {},
    h("thead", {}, h("tr", {}, columns.map((c) => h("th", { scope: "col" }, c)))),
    h("tbody", {}, rows.map((r) => h("tr", {}, r.map((v) => h("td", {}, String(v))))))));
}
export const asTable = (columns, rows) => h("details", {}, h("summary", {}, "Show as a table"), table(columns, rows));

export const songLink = (song) => `#/song/${song.id}`;
export function songList(songs) {
  return h("ul", { class: "songs" }, songs.map((song) => h("li", {},
    h("div", {}, h("a", { href: songLink(song) }, song.title), h("small", {}, song.artists)),
    h("span", { class: "num", "aria-label": `Popularity ${song.popularity}` }, song.popularity))));
}

let pickers = 0;
// Search box with a list of songs. onpick gets the song; onenter, if given, gets the typed text.
export function songPicker({ label, placeholder = "Search a song or artist", onpick, onenter, clear = true }) {
  const id = `pick${++pickers}`;
  let songs = [], active = -1, timer, asked = 0;
  const list = h("ul", { id, role: "listbox", hidden: true });
  const input = h("input", { type: "search", placeholder, role: "combobox", autocomplete: "off",
    "aria-label": label, "aria-expanded": "false", "aria-controls": id });
  const close = () => { list.hidden = true; active = -1; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); };
  const choose = (song) => { asked++; clearTimeout(timer); input.value = clear ? "" : song.title; close(); onpick(song); };
  const mark = (i) => {
    active = i;
    [...list.children].forEach((li, n) => li.setAttribute("aria-selected", n === i));
    list.children[i]?.scrollIntoView({ block: "nearest" });
    input.setAttribute("aria-activedescendant", `${id}-${i}`);
  };
  const fill = (items) => { list.replaceChildren(...items); list.hidden = false; input.setAttribute("aria-expanded", "true"); };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const mine = ++asked, q = input.value.trim();
    if (q.length < 2) return close();
    timer = setTimeout(async () => {
      try {
        const found = await get(`/api/songs/search?q=${encodeURIComponent(q)}`);
        if (mine !== asked) return;
        songs = found; active = -1;
        fill(songs.length ? songs.map((song, i) => h("li", { id: `${id}-${i}`, role: "option", "aria-selected": "false",
          onpointerdown: (e) => e.preventDefault(), onclick: () => choose(song), onpointermove: () => active !== i && mark(i) },
        song.title, h("small", {}, song.artists)))
          : [h("li", { class: "none" }, `No songs match “${q}”. The dataset holds only some of each artist's songs.`)]);
      } catch {
        if (mine === asked) fill([h("li", { class: "none" }, "Search isn't answering. Check that Basslyne is still running.")]);
      }
    }, 160);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
    else if (e.key === "Enter") {
      e.preventDefault();
      if (!list.hidden && songs[active]) choose(songs[active]);
      else if (onenter && input.value.trim()) { asked++; clearTimeout(timer); close(); onenter(input.value.trim()); }
      else if (!list.hidden && songs[0]) choose(songs[0]);
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !list.hidden && songs.length) {
      e.preventDefault();
      mark((active + (e.key === "ArrowDown" ? 1 : active < 0 ? 0 : -1) + songs.length) % songs.length);
    }
  });
  input.addEventListener("blur", close);
  return h("div", { class: "pick" }, input, list);
}

export function genreSelect(genres, value, onchange, first) {
  const select = h("select", { onchange: () => onchange(select.value) },
    first && h("option", { value: "" }, first), genres.map((g) => h("option", { value: g }, g)));
  select.value = value ?? "";
  return select;
}
