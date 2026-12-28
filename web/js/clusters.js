import { fingerprint } from "./charts.js";
import { FEATURES, card, count, get, h, head, hideTip, legend, note, pct, showTip, songList, songPicker } from "./lib.js";

const COLORS = ["#8b5cf6", "#0fa3bd", "#e0559a"];

export async function clusters(songId) {
  const [d, p, start] = await Promise.all([get("/api/clusters"), get("/api/clusters/points"), songId ? get(`/api/songs/${songId}`) : null]);
  // At most three groups are coloured at once: seven hues on overlapping dots can't be told apart.
  // A group keeps its colour until it is switched off.
  const slots = start ? [start.group, null, null] : [d.groups[0].group, "Quiet instrumentals", "Loud and intense"];
  const order = start ? [start.group] : [...slots];
  let pinned = start;

  const canvas = h("canvas", { role: "img", "aria-label": "Map of songs by sound. The cards below describe each group." });
  const ctx = canvas.getContext("2d");
  const key = h("div"), about = h("div", { "aria-live": "polite" }), cards = h("div", { class: "three" });
  const lowX = Math.min(...p.x), highX = Math.max(...p.x), lowY = Math.min(...p.y), highY = Math.max(...p.y);
  let W = 0, H = 0, zoom = 1, cx = (lowX + highX) / 2, cy = (lowY + highY) / 2, hovered = -1;
  const home = [cx, cy];
  const kx = () => ((W - 30) / (highX - lowX)) * zoom, ky = () => ((H - 30) / (highY - lowY)) * zoom;
  const px = (x) => W / 2 + (x - cx) * kx(), py = (y) => H / 2 - (y - cy) * ky();

  const dots = (color, radius, test) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < p.x.length; i++) {
      if (!test(i)) continue;
      const x = px(p.x[i]), y = py(p.y[i]);
      if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue;
      ctx.moveTo(x + radius, y); ctx.arc(x, y, radius, 0, 7);
    }
    ctx.fill();
  };
  const ring = (x, y, color) => {
    ctx.beginPath(); ctx.arc(px(x), py(y), 8, 0, 7);
    ctx.lineWidth = 5; ctx.strokeStyle = "#13131d"; ctx.stroke();
    ctx.lineWidth = 2.5; ctx.strokeStyle = color; ctx.stroke();
  };
  const words = (text, x, y) => {
    ctx.font = "600 14px Figtree, sans-serif"; ctx.textAlign = "center";
    const half = ctx.measureText(text).width / 2 + 6;
    x = Math.min(Math.max(x, half), W - half);
    ctx.lineWidth = 5; ctx.lineJoin = "round"; ctx.strokeStyle = "#09090f"; ctx.strokeText(text, x, y);
    ctx.fillStyle = "#f5f3ff"; ctx.fillText(text, x, y);
  };
  let queued = false;
  const paint = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (!W) return;
      ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const r = Math.min(4, 1.7 * Math.sqrt(zoom));
      dots("#3b3b50", r, (i) => !slots.includes(p.group[i]));
      slots.forEach((g, s) => g && dots(COLORS[s], r + .3, (i) => p.group[i] === g));
      if (!pinned) slots.forEach((name) => {
        const g = d.groups.find((v) => v.group === name);
        if (g) words(name, px(g.x), py(g.y));
      });
      if (hovered >= 0) ring(p.x[hovered], p.y[hovered], "#f5f3ff");
      if (pinned) { ring(pinned.x, pinned.y, "#22d3ee"); words(pinned.title, px(pinned.x), py(pinned.y) - 18); }
    });
  };
  new ResizeObserver(([e]) => {
    W = e.contentRect.width; H = e.contentRect.height;
    canvas.width = W * devicePixelRatio; canvas.height = H * devicePixelRatio;
    paint();
  }).observe(canvas);
  document.fonts?.ready.then(paint);

  const nearest = (e) => {
    const box = canvas.getBoundingClientRect(), mx = e.clientX - box.left, my = e.clientY - box.top;
    let best = -1, gap = 14 * 14;
    for (let i = 0; i < p.x.length; i++) {
      const g = (px(p.x[i]) - mx) ** 2 + (py(p.y[i]) - my) ** 2;
      if (g < gap) { gap = g; best = i; }
    }
    return best;
  };
  const keepInside = () => {
    cx = Math.min(highX, Math.max(lowX, cx)); cy = Math.min(highY, Math.max(lowY, cy));
    canvas.style.touchAction = zoom > 1 ? "none" : "pan-y";
  };
  const scale = (by) => {
    zoom = Math.min(16, Math.max(1, zoom * by));
    if (zoom === 1) [cx, cy] = home;
    keepInside(); paint();
  };
  let drag = null;
  canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, cx, cy, moved: false }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => {
    if (drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) drag.moved = true;
    if (drag?.moved) {
      if (zoom > 1) { cx = drag.cx - (e.clientX - drag.x) / kx(); cy = drag.cy + (e.clientY - drag.y) / ky(); keepInside(); }
      hovered = -1; hideTip(); paint();
      return;
    }
    const i = nearest(e);
    if (i !== hovered) { hovered = i; paint(); }
    if (i < 0) hideTip();
    else showTip(`${p.title[i]}\n${p.artists[i]}\n${p.group[i]} · popularity ${p.popularity[i]}`, e.clientX, e.clientY);
  });
  canvas.addEventListener("pointerup", (e) => {
    const click = drag && !drag.moved;
    drag = null;
    if (click && e.pointerType === "mouse" && hovered >= 0) location.hash = `#/song/${p.id[hovered]}`;
  });
  canvas.addEventListener("pointercancel", () => { drag = null; });
  canvas.addEventListener("pointerleave", () => { hovered = -1; hideTip(); paint(); });

  const toggle = (name) => {
    const at = slots.indexOf(name);
    if (at >= 0) { slots[at] = null; order.splice(order.indexOf(name), 1); }
    else {
      const free = slots.indexOf(null);
      slots[free >= 0 ? free : slots.indexOf(order.shift())] = name;
      order.push(name);
    }
    describe();
  };
  const describe = () => {
    key.replaceChildren(legend([...slots.flatMap((g, i) => (g ? [[COLORS[i], g]] : [])), ["#3b3b50", "Other groups"]]));
    cards.replaceChildren(...d.groups.map((g) => {
      const at = slots.indexOf(g.group);
      return h("section", { class: "card" },
        h("div", { class: "row spread" }, h("h2", {}, g.group),
          h("button", { class: "chip", "aria-pressed": String(at >= 0), "aria-label": `Show ${g.group} on the map`, onclick: (e) => {
            toggle(g.group);
            [...cards.children].find((c) => c.querySelector("h2").textContent === g.group)?.querySelector("button").focus({ preventScroll: true });
            e.preventDefault();
          } }, at >= 0 && h("i", { class: "sw", style: `background:${COLORS[at]}` }), at >= 0 ? "On the map" : "Show on map")),
        note(`${count(g.songs)} songs, ${pct(g.hit_rate, 1)} of them hits. Typical genres: ${g.typical_genres.slice(0, 4).join(", ")}.`),
        fingerprint(FEATURES.map((f) => ({ label: f, value: g.profile[f] })), { names: [g.group], limit: 3 }),
        h("details", {}, h("summary", {}, "Most popular songs"), songList(g.examples)));
    }));
    paint();
  };
  const pin = (song) => {
    pinned = song;
    if (!slots.includes(song.group)) toggle(song.group);
    cx = song.x; cy = song.y; zoom = Math.max(zoom, 2); keepInside();
    about.replaceChildren(note(h("strong", {}, song.title), ` by ${song.artists} is in “${song.group}”.`));
    paint();
  };
  describe();
  if (start) pin(start);

  return [
    head("Music Clusters", "Seven groups of songs, found from sound alone. The computer wasn't told genre or popularity."),
    h("section", { class: "card" },
      h("div", { class: "row spread" }, key, h("div", { style: "flex:0 1 300px" }, songPicker({ label: "Find a song on the map", placeholder: "Find a song on the map",
        onpick: async (song) => pin(await get(`/api/songs/${song.id}`)) }))),
      about,
      h("div", { class: "map" }, canvas, h("div", { class: "zoom" },
        h("button", { "aria-label": "Zoom in", onclick: () => scale(1.6) }, "+"),
        h("button", { "aria-label": "Zoom out", onclick: () => scale(1 / 1.6) }, "−"),
        h("button", { onclick: () => { pinned = null; about.replaceChildren(); zoom = 1; scale(1); } }, "Reset"))),
      h("div", { class: "axis" }, h("span", {}, "← Quieter, more acoustic"), h("span", {}, "Up: happier, more danceable"), h("span", {}, "Louder, more energetic →")),
      note(`Each dot is a song, from a random ${count(p.x.length)}. The map squeezes nine features into two directions and keeps ${pct((d.variance[0] + d.variance[1]) * 100)} of the variation, so groups overlap more here than they really do. Zoom in and drag to look closer.`)),
    cards,
  ];
}
