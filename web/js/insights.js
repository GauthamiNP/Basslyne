import { bars, precisionRecall } from "./charts.js";
import { card, count, get, h, head, note, pct, rangeInput, stats, table } from "./lib.js";

export async function insights() {
  const d = await get("/api/model");
  const base = d.hits / d.songs, best = d.scores.at(-1), sound = d.scores[0];
  const curve = [...d.precision_recall["Audio + genre"]].sort((a, b) => a.threshold - b.threshold);
  const plot = precisionRecall(d.precision_recall, base);
  const reading = h("p", { "aria-live": "polite" });
  const strict = rangeInput({ min: 0, max: curve.length - 1, step: 1 });
  const read = () => {
    const p = curve[strict.value];
    plot.mark(p);
    strict.setAttribute("aria-valuetext", `${pct(p.recall * 100)} of hits found`);
    reading.textContent = `It picks ${count(p.flagged)} songs. ${count(Math.round(p.flagged * p.precision))} of them are hits (${pct(p.precision * 100)}), and it finds ${pct(p.recall * 100)} of all ${count(d.hits)} hits.`;
  };
  strict.value = curve.reduce((b, p, i) => (Math.abs(p.recall - .5) < Math.abs(curve[b].recall - .5) ? i : b), 0);
  strict.addEventListener("input", read);
  strict.paint();
  read();
  const label = (n) => ({ duration_ms: "length", time_signature: "time signature", mode: "major or minor" })[n] ?? n;
  return [
    head("Model Insights", "How good are the predictions? Every score here is for artists the model had never heard, featured artists included."),
    stats([["of popularity differences explained", pct(best.r2 * 100)], ["points off, on average", best.mae.toFixed(1)],
      ["average precision for hits", best.average_precision.toFixed(2)], ["average precision by guessing", base.toFixed(2)]]),
    card("Finding rare hits means accepting wrong picks", plot.node, note("Left to right: the share of all hits it finds (recall). Bottom to top: the share of its picks that are hits (precision)."),
      h("label", { class: "slider", style: "max-width:520px" }, h("span", {}, "How picky should the audio + genre model be?"), strict,
        h("span", { style: "color:var(--faint);font-size:.85rem" }, h("span", {}, "Picks more songs"), h("span", {}, "Picks only sure bets"))),
      reading,
      note(`Only ${pct(base * 100, 1)} of songs are hits, so a model could be ${pct((1 - base) * 100)} accurate by never picking one. Precision and recall show whether it really finds them.`)),
    h("div", { class: "two" },
      card(`Genre explains more than sound: ${pct(d.scores[1].r2 * 100)} against ${pct(sound.r2 * 100)}`,
        bars(d.scores.map((s) => ({ label: s.model, value: s.r2 * 100, text: pct(s.r2 * 100) })), { max: 100 }),
        table(["Model", "Hit ranking (AUC)", "Average precision", "Error"], d.scores.map((s) => [s.model, s.hit_auc.toFixed(2), s.average_precision.toFixed(2), s.mae.toFixed(1)])),
        note("Bars show the share of popularity differences explained (R²). Songs were picked at about 1,000 per genre, so genre also reflects how each list was made.")),
      card("What the model relies on",
        bars(d.importance.map((i) => ({ label: label(i.input), value: Math.max(0, i.drop), text: i.drop < .001 ? "0.00" : i.drop.toFixed(2) }))),
        note("How far the score (R²) falls when one input is scrambled. A long bar means the model needs it. Once genre is known, the rest add little."))),
    card("Can you trust its percentages?",
      table(["Model said", "Songs", "Average it gave", "Were hits"], d.calibration.map((c) =>
        [`${pct(c.from * 100)} to ${pct(c.to * 100)}`, count(c.songs), pct(c.predicted * 100, 1), pct(c.actual * 100, 1)])),
      note("If the last two columns match, the percentages mean what they say. The model is too sure of itself in the top row, so read its highest percentages with care.")),
  ];
}

const DONE = [["Interactive analytics website", "Eight pages, on a laptop or a phone"], ["Song and artist search", "The box at the top of every page"],
  ["Popularity prediction simulator", "With an honest range, not just one number"], ["Interactive PCA cluster map", "Zoom in, hover, and find any song"],
  ["Precision-recall evaluation", "On the Model Insights page"], ["Saved models, API and tests", "GitHub Actions is set up to check every change"]];
const NEXT = [["Music recommendation engine", "Suggest songs that sound like one you love"], ["Spotify API integration", "Look up songs that aren't in the dataset"],
  ["Historical popularity tracking", "Save scores over time, to show real trends"], ["Personalized music discovery", "Suggestions shaped by your own listening"]];

export async function roadmap() {
  const list = (items) => h("ul", { class: "songs" }, items.map(([a, b]) => h("li", {}, h("div", {}, h("strong", {}, a), h("small", {}, b)))));
  return [
    head("Roadmap", "What Basslyne does today, and where it could go next."),
    h("div", { class: "two" }, card("Working now", list(DONE)), card("Ideas for later", list(NEXT),
      note("The dataset is one snapshot from 2022. Tracking and lookups need live data from Spotify, and what its API offers new apps has changed over time, so check that first."))),
  ];
}
