import { bars, fingerprint, heatmap, histogram } from "./charts.js";
import { FEATURES, MEANING, amount, card, get, h, head, note, pct } from "./lib.js";

const FIFTHS = ["Lowest fifth", "Second", "Middle", "Fourth", "Highest fifth"];

export async function features(name = "danceability") {
  const [all, d] = await Promise.all([get("/api/features"), get(`/api/features/${name}`)]);
  const best = d.fifths.indexOf(Math.max(...d.fifths));
  const explained = Object.entries(all.genre_explains).sort((a, b) => b[1] - a[1]);
  return [
    head("Audio Features", "Spotify scores every song on nine measures of sound. See how each one relates to hits."),
    h("div", { class: "row" }, FEATURES.map((f) => h("button", { "aria-pressed": String(f === name), onclick: () => { location.hash = `#/features/${f}`; } }, f))),
    note(`${MEANING[name]}. The typical hit scores ${amount(name, d.hit_median)}, against ${amount(name, d.median)} for all songs.`),
    h("div", { class: "two" },
      card("How hits compare with all songs", histogram(d, (v) => amount(name, v)), note("Height is the share of hits, or of all songs, at each level.")),
      card(`Hits are most common in the ${FIFTHS[best].toLowerCase()}${best > 0 && best < 4 ? " fifth" : ""} for ${name}`,
        bars(d.fifths.map((v, i) => ({ label: FIFTHS[i], value: v, text: pct(v, 1), tip: `${FIFTHS[i]} for ${name}\n${v.toFixed(1)}% are hits` }))),
        note("Songs are sorted by this feature and cut into five equal parts. Bars show the share of each part that are hits. Across all songs it's 3.7%."))),
    h("div", { class: "two" }, card(`Genres with the most and least ${name}`,
      fingerprint([...d.highest, ...[...d.lowest].reverse()].map((g) => ({ label: g.genre, value: g.z })), { names: [name] }),
      note("Distance from the average song, in standard deviations.")),
      card("How much of each feature comes down to genre",
        bars(explained.map(([f, v]) => ({ label: f, value: v, text: pct(v) })), { max: 100 }),
        note("Share of the differences between songs that genre accounts for. Tempo barely depends on it."))),
    card("Which features move together", heatmap(all.correlation.names, all.correlation.values),
        note("Pink pairs rise together. Blue pairs move in opposite directions. Popularity has no strong link to any single feature.")),
  ];
}
