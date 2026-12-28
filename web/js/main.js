import { get, h, head, hideTip, songList, songPicker, songLink } from "./lib.js";
import { overview } from "./overview.js";
import { genres } from "./genres.js";
import { features } from "./features.js";
import { clusters } from "./clusters.js";
import { predictor } from "./predictor.js";
import { compare, songPage } from "./songs.js";
import { insights, roadmap } from "./insights.js";

const PAGES = [
  ["", "Overview", overview],
  ["genres", "Genre Explorer", genres],
  ["features", "Audio Features", features],
  ["clusters", "Music Clusters", clusters],
  ["predictor", "Popularity Predictor", predictor],
  ["compare", "Song Comparison", compare],
  ["insights", "Model Insights", insights],
  ["roadmap", "Roadmap", roadmap],
];

async function searchPage(query) {
  const songs = await get(`/api/songs/search?limit=50&q=${encodeURIComponent(query)}`);
  document.title = `${query} · Basslyne`;
  return [
    head(`Results for “${query}”`, songs.length === 50 ? "The 50 most popular matches. The number is popularity, from 0 to 100."
      : songs.length ? "The number is popularity, from 0 to 100."
        : "No matches. The dataset holds only some of each artist's songs, so try another title or artist."),
    songs.length > 0 && h("section", { class: "card" }, songList(songs)),
  ];
}

const nav = document.getElementById("nav");
const main = document.getElementById("main");
nav.append(...PAGES.map(([path, name]) => h("a", { href: `#/${path}` }, name)));
document.getElementById("top").append(songPicker({
  label: "Search songs and artists",
  onpick: (song) => { location.hash = songLink(song); },
  onenter: (text) => { location.hash = `#/search/${encodeURIComponent(text)}`; },
}));

let turn = 0, shown;
async function render() {
  const mine = ++turn;
  const [path = "", ...rest] = location.hash.replace(/^#\/?/, "").split("/");
  let args = rest;
  try { args = rest.map(decodeURIComponent); } catch { /* a malformed link: use it as typed */ }
  const page = PAGES.find(([p]) => p === path);
  hideTip();
  for (const link of nav.children) {
    if (link.getAttribute("href") === `#/${path}`) {
      link.setAttribute("aria-current", "page");
      if (nav.scrollWidth > nav.clientWidth) nav.scrollLeft = link.offsetLeft - 60;
    } else link.removeAttribute("aria-current");
  }
  if (shown !== path) main.replaceChildren(h("p", { class: "wait" }, "Loading…"));
  document.title = page && path ? `${page[1]} · Basslyne` : "Basslyne";
  let content;
  try {
    if (path === "song") content = await songPage(args[0]);
    else if (path === "search") content = await searchPage(args[0] ?? "");
    else if (page) content = await page[2](...args);
    else content = [head("That page doesn't exist", "Pick one from the menu.")];
  } catch (error) {
    console.error(error);
    content = [error.status === 404
      ? head("Nothing here by that name", "The link may be from an older version of the data. Try the search box.")
      : head("Basslyne isn't answering", "Check that the terminal window running it is still open, then reload this page.")];
  }
  if (mine !== turn) return;
  main.replaceChildren(...content.flat(Infinity).filter(Boolean));
  if (shown !== undefined) { scrollTo(0, 0); main.focus({ preventScroll: true }); }
  shown = path;
}
addEventListener("hashchange", render);
render();
