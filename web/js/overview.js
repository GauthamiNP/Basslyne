import { bars, dumbbell } from "./charts.js";
import { asTable, capital, card, count, get, h, note, pct, signed, stats, withTip } from "./lib.js";

export async function overview() {
  const d = await get("/api/overview");
  const top = Math.max(...d.genres.map((g) => g.popularity));
  const hits = [...d.genres].sort((a, b) => b.hit_rate - a.hit_rate);
  const traits = [...d.traits].sort((a, b) => b.all_songs - a.all_songs);
  const reach = Math.max(...traits.flatMap((t) => [Math.abs(t.all_songs), Math.abs(t.same_genre)])) * 1.1;
  return [
    h("section", { class: "hero" },
      h("h1", {}, "Discover the science behind the sound"),
      h("p", {}, `What do popular songs have in common? Basslyne looks for answers in ${count(d.songs)} Spotify songs.`),
      h("div", { class: "eq" }, d.genres.map((g, i) => withTip(
        h("a", { href: `#/genres/${encodeURIComponent(g.genre)}`, "aria-label": `${g.genre}, average popularity ${Math.round(g.popularity)}` },
          h("i", { style: `height:${(g.popularity / top) * 100}%;animation-delay:${i * 5}ms` })),
        `${g.genre}\nAverage popularity ${Math.round(g.popularity)}`))),
      note("Each bar is one of the 114 genres, from A to Z. Taller means more popular on average. Pick one to explore it.")),
    stats([["songs", count(d.songs)], ["genres", d.genres.length],
      [`hits (popularity ${d.hit_threshold}+)`, count(d.hits)], ["of songs are hits", pct(d.hit_rate, 1)]]),
    h("div", { class: "two" },
      card(`${capital(hits[0].genre)} and ${hits[1].genre} have the highest share of hits`,
        bars(hits.slice(0, 12).map((g) => ({ label: g.genre, value: g.hit_rate, text: pct(g.hit_rate),
          href: `#/genres/${encodeURIComponent(g.genre)}`, tip: `${g.genre}\n${g.hit_rate.toFixed(1)}% of ${count(g.songs)} songs are hits` }))),
        note("Share of each genre's songs that are hits.")),
      card("Hits are more danceable, louder and less instrumental",
        dumbbell(traits.map((t) => ({ label: t.trait === "minutes" ? "length" : t.trait, a: t.all_songs, b: t.same_genre, text: signed(t.all_songs),
          tip: `${t.trait === "minutes" ? "length" : t.trait}\nAgainst all songs: ${signed(t.all_songs)}\nWithin the same genre: ${signed(t.same_genre)}` })),
        { names: ["Against all songs", "Within the same genre"], min: -reach, max: reach, ends: ["← Less", "More →"], zero: true }),
        note("How hits differ from other songs, in standard deviations. Most gaps shrink within a genre, so much of the pattern comes from which genres hits belong to."),
        asTable(["Trait", "All songs", "Same genre"], traits.map((t) => [t.trait, t.all_songs.toFixed(2), t.same_genre.toFixed(2)])))),
    h("div", { class: "three" },
      card("Genre says more than sound", note(`Sound alone explains ${pct(d.audio_r2 * 100)} of the differences in popularity. Adding genre raises that to ${pct(d.both_r2 * 100)}.`), h("a", { href: "#/insights" }, "See how the models did")),
      card("Songs fall into seven sounds", note(`“${d.groups[0].group}” has the highest share of hits, at ${pct(d.groups[0].hit_rate, 1)}. “${d.groups.at(-1).group}” has the lowest, at ${pct(d.groups.at(-1).hit_rate, 1)}.`), h("a", { href: "#/clusters" }, "Open the map")),
      card("Build a song of your own", note("Pick a genre, move the sliders and watch the popularity estimate change."), h("a", { href: "#/predictor" }, "Try the predictor"))),
  ];
}
