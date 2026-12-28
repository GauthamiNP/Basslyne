import { FEATURES, MEANING, amount, capital, card, genreSelect, get, h, head, note, pct, rangeInput, songPicker } from "./lib.js";

const SPAN = { loudness: [-40, 0, .5], tempo: [50, 220, 1], minutes: [.5, 10, .1] };
const HELD = { explicit: false, key: 0, mode: 1, time_signature: 4 };
const show = (name, v) => (name === "minutes" ? `${Math.floor(v + 1e-6)}:${String(Math.round((v % 1) * 60) % 60).padStart(2, "0")}` : amount(name, v));

const caution = () => note("This is a rough guide. The model explains about 41% of the differences in popularity, and it knows nothing about marketing, playlists or how famous the artist is. It shows what tends to go together, not what causes a hit.");

export async function predictor(songId) {
  const [all, loaded] = await Promise.all([get("/api/genres"), songId ? get(`/api/songs/${songId}`) : null]);
  const names = all.map((g) => g.genre);
  const song = { genres: ["pop"], ...HELD };
  if (loaded) {
    Object.assign(song, loaded.features, { genres: [...loaded.genres].slice(0, 10), minutes: loaded.minutes, explicit: loaded.explicit,
      key: loaded.key, mode: loaded.mode, time_signature: loaded.time_signature });
  } else Object.assign(song, (await get("/api/genres/pop")).typical);

  const estimate = h("output", { class: "big" }), band = h("i", { class: "band" }), mark = h("i", { class: "mark" });
  const between = h("p"), chance = h("p"), sound = h("p", { class: "note" });
  let timer, running;
  const update = (wait = 90) => { clearTimeout(timer); timer = setTimeout(ask, wait); };
  async function ask() {
    running?.abort();
    const mine = running = new AbortController();
    try {
      const body = { ...song, loudness: Math.max(-60, Math.min(5, song.loudness)), tempo: Math.min(250, Math.max(30, song.tempo)) };
      const answer = await fetch("/api/predict", { method: "POST", signal: mine.signal,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!answer.ok) throw new Error(`The predictor answered ${answer.status}`);
      const r = await answer.json();
      estimate.value = Math.round(r.estimate);
      band.style.left = `${r.low}%`; band.style.width = `${r.high - r.low}%`; mark.style.left = `${r.estimate}%`;
      between.textContent = `Most songs with this estimate score between ${Math.round(r.low)} and ${Math.round(r.high)}.`;
      const times = r.hit_chance / r.average_hit_chance;
      chance.textContent = `Chance of being a hit: ${r.hit_chance < .01 ? "under 1%" : `about ${pct(r.hit_chance * 100)}`}. ${
        times >= 1.5 ? `That's ${times >= 10 ? Math.round(times) : times.toFixed(1)} times the average song.` : times <= .67 ? "That's below the average song, at 4%." : "That's close to the average song."}`;
      sound.textContent = `By sound, it belongs with “${r.group}”.`;
    } catch (error) {
      if (error.name === "AbortError") return;
      console.error(error);
      estimate.value = "–";
      between.textContent = "The predictor isn't answering. Check that Basslyne is still running.";
      chance.textContent = sound.textContent = "";
    }
  }

  const controls = {};
  const slider = (name) => {
    const [min, max, step] = SPAN[name] ?? [0, 1, .01];
    const value = h("output"), input = rangeInput({ min, max, step });
    controls[name] = () => { input.value = song[name]; input.paint(); value.value = show(name, song[name]); };
    input.addEventListener("input", () => { song[name] = Number(input.value); value.value = show(name, song[name]); update(); });
    controls[name]();
    return h("label", { class: "slider" }, h("span", {}, name === "minutes" ? "Length" : capital(name), value), input,
      MEANING[name] && h("small", {}, MEANING[name]));
  };
  const chips = h("div", { class: "row" });
  const typical = h("button", { onclick: async () => {
    Object.assign(song, (await get(`/api/genres/${encodeURIComponent(song.genres[0])}`)).typical);
    Object.values(controls).forEach((redraw) => redraw());
    update(0);
  } });
  const drawGenres = () => {
    const add = genreSelect(names.filter((g) => !song.genres.includes(g)), "", (g) => { song.genres.push(g); drawGenres(); update(0); },
      song.genres.length ? "Add another genre" : "Pick a genre");
    add.setAttribute("aria-label", "Add a genre"); add.style.maxWidth = "210px"; add.disabled = song.genres.length >= 10;
    chips.replaceChildren(...song.genres.map((g) => h("button", { class: "chip", "aria-label": `Remove ${g}`, disabled: song.genres.length === 1,
      onclick: () => { song.genres = song.genres.filter((x) => x !== g); drawGenres(); update(0); } }, g, song.genres.length > 1 && " ×")), add);
    typical.textContent = `Use a typical ${song.genres[0]} sound`;
  };
  drawGenres();
  const explicit = h("input", { type: "checkbox", style: "width:20px;height:20px;accent-color:var(--m1)", onchange: () => { song.explicit = explicit.checked; update(0); } });
  explicit.checked = song.explicit;
  ask();

  return [
    head("Popularity Predictor", "Design a song and get a rough popularity estimate, or load a real one and change it."),
    h("div", { class: "predict" },
      h("div", { class: "stack", style: "gap:20px" },
        card("Start from a real song", songPicker({ label: "Load a song", onpick: (s) => { location.hash = `#/predictor/${s.id}`; } }),
          loaded && note(h("strong", {}, loaded.title), ` by ${loaded.artists} really scores ${loaded.popularity}. A model that had never heard any of its artists estimated ${Math.round(loaded.blind_estimate)}.`)),
        card("Genre", chips, h("div", { class: "row" }, typical), note("Genre moves the estimate far more than any slider.")),
        card("Sound", h("div", { class: "sliders" }, FEATURES.map(slider), slider("minutes")),
          h("label", { class: "row" }, explicit, "Explicit lyrics"))),
      h("div", { class: "result" }, h("section", { class: "card", "aria-live": "polite" },
        h("h2", {}, "Estimated popularity"), h("div", { class: "row", style: "align-items:baseline" }, estimate, h("span", { style: "color:var(--soft)" }, "out of 100")),
        h("div", {}, h("div", { class: "range" }, band, mark), h("div", { class: "scale" }, h("span", {}, "0"), h("span", {}, "50"), h("span", {}, "100"))),
        between, chance, sound), h("div", { class: "fine" }, caution())),
      h("div", { class: "fine small-only" }, caution())),
  ];
}
