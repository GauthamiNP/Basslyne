import { bars, fingerprint } from "./charts.js";
import { FEATURES, amount, capital, card, count, decimal, genreSelect, get, h, head, note, pct, songList, stats } from "./lib.js";

export async function genres(name = "pop", other = "") {
  const [all, d, rival] = await Promise.all([get("/api/genres"), get(`/api/genres/${encodeURIComponent(name)}`),
    other ? get(`/api/genres/${encodeURIComponent(other)}`) : null]);
  const names = all.map((g) => g.genre);
  const go = (a, b) => { location.hash = `#/genres/${encodeURIComponent(a)}${b ? `/${encodeURIComponent(b)}` : ""}`; };
  const strongest = [...FEATURES].sort((a, b) => Math.abs(d.fingerprint[b]) - Math.abs(d.fingerprint[a]))[0];
  const groups = Object.entries(d.groups).sort((a, b) => b[1] - a[1]);
  return [
    head("Genre Explorer", "See what sets a genre's sound apart, and put two side by side."),
    h("div", { class: "row" },
      h("label", { class: "field", style: "flex:1 1 200px;max-width:280px" }, "Genre", genreSelect(names, name, (v) => go(v, other))),
      h("label", { class: "field", style: "flex:1 1 200px;max-width:280px" }, "Compare with", genreSelect(names.filter((n) => n !== name), other, (v) => go(name, v), "No comparison"))),
    stats([["average popularity", d.popularity.toFixed(0)], ["of songs are hits", pct(d.hit_rate, 1)],
      [`of ${names.length} genres for hits`, `#${d.hit_rank}`], ["songs", count(d.songs)]]),
    h("div", { class: "two" },
      card(`${capital(name)} stands out most for ${d.fingerprint[strongest] > 0 ? "high" : "low"} ${strongest}`,
        fingerprint(FEATURES.map((f) => ({ label: f, value: d.fingerprint[f], other: rival?.fingerprint[f],
          tip: `Typical ${name} song: ${amount(f, d.typical[f])}` })), { names: [name, other] }),
        note("Distance from the average song, in standard deviations. The longer the bar, the more unusual the genre.")),
      card(`Most popular ${name} songs`, songList(d.top_songs))),
    h("div", { class: "two" },
      card("Where its songs land on the sound map",
        bars(groups.map(([g, v]) => ({ label: g, value: v, text: pct(v) })), { max: 100 })),
      card("Closest genres by sound", h("div", { class: "row" }, d.sounds_like.map((g) =>
        h("a", { class: "btn", href: `#/genres/${encodeURIComponent(g)}` }, g))),
      note("These have the most similar averages across all nine audio features."))),
    genreTable(all),
  ];
}

function genreTable(all) {
  const columns = ["genre", "popularity", "hit_rate", ...FEATURES];
  const titles = { hit_rate: "hits" };
  let by = "hit_rate", down = true;
  const headRow = h("tr"), body = h("tbody");
  const draw = () => {
    headRow.replaceChildren(...columns.map((c) => h("th", { scope: "col", "aria-sort": c === by ? (down ? "descending" : "ascending") : null },
      h("button", { onclick: () => { down = c === by ? !down : c !== "genre"; by = c; draw(); } }, titles[c] ?? c))));
    const rows = [...all].sort((a, b) => (typeof a[by] === "string" ? a[by].localeCompare(b[by]) : a[by] - b[by]) * (down ? -1 : 1));
    body.replaceChildren(...rows.map((g) => h("tr", {}, columns.map((c) => h("td", {},
      c === "genre" ? h("a", { href: `#/genres/${encodeURIComponent(g.genre)}` }, g.genre)
        : c === "hit_rate" ? pct(g[c], 1) : c === "popularity" ? g[c].toFixed(0) : decimal(g[c]))))));
  };
  draw();
  return card("All genres", note("Press a heading to sort. Audio features show the distance from the average song, in standard deviations."),
    h("div", { class: "scroll", tabindex: 0 }, h("table", {}, h("thead", {}, headRow), body)));
}
