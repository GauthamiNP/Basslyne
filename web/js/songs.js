import { dumbbell } from "./charts.js";
import { FEATURES, amount, asTable, card, count, get, h, head, note, pct, songPicker, songLink, stats } from "./lib.js";

const length = (m) => { const t = Math.round(m * 60); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };

export async function songPage(id) {
  const d = await get(`/api/songs/${encodeURIComponent(id)}`);
  document.title = `${d.title} · Basslyne`;
  const far = [...FEATURES].sort((a, b) => Math.abs(d.percentiles[b] - 50) - Math.abs(d.percentiles[a] - 50))[0];
  const share = d.percentiles[far];
  return [
    head(d.title, `${d.artists} · ${d.album} · ${length(d.minutes)}`),
    h("div", { class: "row" },
      h("a", { class: "btn main", href: `#/predictor/${d.id}` }, "Change it in the predictor"),
      h("a", { class: "btn", href: `#/compare/${d.id}` }, "Compare"),
      h("a", { class: "btn", href: `#/clusters/${d.id}` }, "See on the map"),
      h("a", { class: "btn", href: `https://open.spotify.com/track/${d.id}`, target: "_blank", rel: "noopener" }, "Open in Spotify")),
    stats([["popularity", d.popularity], ["the model's estimate", Math.round(d.blind_estimate)], ["estimated chance of a hit", d.blind_chance < .01 ? "<1%" : pct(d.blind_chance * 100)]]),
    note("Both estimates come from models that had never heard any of its artists. They can seem to disagree: where songs either take off or go nowhere, the popularity estimate lands in between."),
    h("div", { class: "two" },
      card(`${share >= 50 ? "Higher" : "Lower"} ${far} than ${pct(Math.min(99, Math.floor(share >= 50 ? share : 100 - share)))} of songs`, profile([d]),
        note("Where the song sits among all songs in the dataset, from lowest to highest.")),
      card("Where it belongs", h("p", {}, `By sound, it's in “${d.group}”.`), h("p", {}, "Spotify genres in this dataset:"),
        h("div", { class: "row" }, d.genres.map((g) => h("a", { class: "btn", href: `#/genres/${encodeURIComponent(g)}` }, g))))),
  ];
}

function profile(songs) {
  const [a, b] = songs;
  return h("div", { class: "stack" },
    dumbbell(FEATURES.map((f) => ({ label: f, a: a.percentiles[f], b: b?.percentiles[f], text: b ? "" : amount(f, a.features[f]).replace(" BPM", "").replace(" dB", ""),
      tip: `${f}\n${songs.map((s) => `${s.title}: ${amount(f, s.features[f])}, higher than ${Math.floor(Math.min(99, s.percentiles[f]))}% of songs`).join("\n")}` })),
    { names: songs.map((s) => s.title), min: 0, max: 100, ends: ["← Lowest", "Highest →"] }),
    asTable(["Feature", ...songs.map((s) => s.title)], FEATURES.map((f) => [f, ...songs.map((s) => amount(f, s.features[f]))])));
}

export async function compare(first, second) {
  if (!first && !second) {
    const [x, y] = await Promise.all(["blinding lights weeknd", "glimpse of us joji"].map((q) => get(`/api/songs/search?q=${encodeURIComponent(q)}`)));
    [first, second] = [x[0]?.id, y[0]?.id];
  }
  const songs = await Promise.all([first, second].map((id) => (id ? get(`/api/songs/${encodeURIComponent(id)}`) : null)));
  const go = (a, b) => { location.hash = `#/compare/${[a, b].filter(Boolean).join("/")}`; };
  const slot = (song, i) => h("section", { class: "card" },
    song ? h("div", {}, h("h2", {}, h("a", { href: songLink(song), style: "color:inherit" }, song.title)), note(song.artists)) : h("h2", {}, "Pick a second song"),
    songPicker({ label: `Choose song ${i + 1}`, placeholder: song ? "Swap for another song" : "Search a song or artist",
      onpick: (s) => (i ? go(first, s.id) : go(s.id, second)) }));
  const both = songs[0] && songs[1];
  let title = "";
  if (both) {
    const gap = (f) => Math.abs(songs[0].percentiles[f] - songs[1].percentiles[f]);
    const order = [...FEATURES].sort((a, b) => gap(b) - gap(a));
    title = gap(order[0]) < 10 ? "These two sound very alike" : `They differ most in ${order[0]}, and least in ${order.at(-1)}`;
  }
  return [
    head("Song Comparison", "Put two songs side by side and see where their sound differs."),
    h("div", { class: "two" }, songs.map(slot)),
    both && card(title, profile(songs), note("Each dot shows where a song sits among all songs, from lowest to highest.")),
    both && card("The basics", h("div", { class: "scroll", tabindex: 0 }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, ""), songs.map((s) => h("th", { scope: "col" }, s.title)))),
      h("tbody", {}, [["Popularity", (s) => count(s.popularity)], ["Model's estimate", (s) => Math.round(s.blind_estimate)], ["Sound group", (s) => s.group],
        ["Length", (s) => length(s.minutes)], ["Explicit", (s) => (s.explicit ? "Yes" : "No")], ["Genres", (s) => s.genres.slice(0, 3).join(", ")]]
        .map(([label, value]) => h("tr", {}, h("td", {}, label), songs.map((s) => h("td", {}, String(value(s)))))))))),
  ];
}
