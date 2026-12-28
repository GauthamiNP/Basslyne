import { asTable, h, hideTip, legend, s, showTip, signed, withTip } from "./lib.js";

const row = (tag, attrs, label, track, value) =>
  h(tag, { class: "bar", ...attrs }, h("span", {}, label), h("span", { class: "track" }, track), h("output", {}, value));

// items: {label, value, text, tip, href}
export function bars(items, { max = Math.max(...items.map((d) => d.value)) } = {}) {
  return h("div", { class: "bars" }, items.map((d) => withTip(row(d.href ? "a" : "div", { href: d.href }, d.label,
    h("i", { class: "fill", style: `left:0;width:${Math.max(0, d.value / max) * 100}%` }), d.text), d.tip ?? `${d.label}: ${d.text}`)));
}

// Bars that grow left or right from an average. `other` adds a dot for a second series.
export function fingerprint(items, { names, limit }) {
  const values = items.flatMap((d) => [d.value, d.other ?? 0]).map(Math.abs);
  const max = limit ?? Math.max(1, ...values) * 1.05;
  const at = (v) => 50 + (Math.max(-max, Math.min(max, v)) / max) * 50;
  const two = items.some((d) => d.other !== undefined);
  return h("div", { class: "stack" },
    two && legend([["var(--m1)", names[0]], ["var(--m2)", names[1]]]),
    h("div", { class: "bars" }, items.map((d) => withTip(row("div", {}, d.label, [
      h("i", { class: `fill${d.value < 0 ? " neg" : ""}`, style: `left:${Math.min(50, at(d.value))}%;width:${Math.abs(at(d.value) - 50)}%` }),
      h("i", { class: "zero", style: "left:50%" }),
      two && h("i", { class: "dot", style: `left:${at(d.other)}%;background:var(--m2)` }),
    ], signed(d.value)), `${d.label}\n${names[0]}: ${signed(d.value)}${two ? `\n${names[1]}: ${signed(d.other)}` : ""}${d.tip ? `\n${d.tip}` : ""}`))),
    h("div", { class: "ends" }, h("span", {}, "← Lower"), h("span", {}, "Higher →")));
}

// Two dots per row on one scale. items: {label, a, b, tip, text}
export function dumbbell(items, { names, min, max, ends, zero = false }) {
  const at = (v) => ((v - min) / (max - min)) * 100;
  return h("div", { class: "stack" },
    names.length > 1 && legend(names.map((n, i) => [`var(--m${i + 1})`, n])),
    h("div", { class: "bars" }, items.map((d) => withTip(row("div", {}, d.label, [
      h("i", { class: "rail" }), zero && h("i", { class: "zero", style: `left:${at(0)}%` }),
      d.b !== undefined && h("i", { class: "stem", style: `left:${Math.min(at(d.a), at(d.b))}%;width:${Math.abs(at(d.a) - at(d.b))}%` }),
      h("i", { class: "dot", style: `left:${at(d.a)}%;background:var(--m1)` }),
      d.b !== undefined && h("i", { class: "dot", style: `left:${at(d.b)}%;background:var(--m2)` }),
    ], d.text ?? ""), d.tip))),
    h("div", { class: "ends" }, h("span", {}, ends[0]), h("span", {}, ends[1])));
}

// Draws an SVG at the real width of its box, and again when that changes.
function responsive(height, label, draw) {
  const svg = s("svg", { class: "chart", role: "img", "aria-label": label, height });
  let last = 0;
  new ResizeObserver(([entry]) => {
    const width = Math.round(entry.contentRect.width);
    if (!width || width === last) return;
    last = width;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.replaceChildren(...draw(width).flat(Infinity).filter(Boolean));
  }).observe(svg);
  return svg;
}

export function histogram(data, format) {
  const H = 250, left = 42, bottom = 28, top = 10;
  const peak = Math.max(...data.all, ...data.hits);
  const step = [1, 2, 5, 10, 20, 25, 50].find((v) => peak / v <= 5) ?? 50;
  const max = Math.ceil(peak / step) * step;
  const y = (v) => top + (H - top - bottom) * (1 - v / max);
  const chart = responsive(H, `Distribution of ${data.feature} for hits and all songs`, (W) => {
    const n = data.all.length, x = (i) => left + ((W - left) * i) / n;
    const path = (values) => values.map((v, i) => `${i ? "L" : "M"}${x(i)} ${y(v)}H${x(i + 1)}`).join("");
    const cursor = s("rect", { y: top, height: H - top - bottom, width: (W - left) / n, fill: "#ffffff14", visibility: "hidden" });
    const hover = s("rect", { x: left, y: 0, width: W - left, height: H, fill: "transparent" });
    hover.addEventListener("pointermove", (e) => {
      const i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - hover.getBoundingClientRect().left) / (W - left)) * n)));
      cursor.setAttribute("x", x(i)); cursor.setAttribute("visibility", "visible");
      showTip(`${format(data.edges[i])} to ${format(data.edges[i + 1])}\nHits: ${data.hits[i].toFixed(1)}%\nAll songs: ${data.all[i].toFixed(1)}%`, e.clientX, e.clientY);
    });
    hover.addEventListener("pointerleave", () => { cursor.setAttribute("visibility", "hidden"); hideTip(); });
    const ticks = W < 480 ? 3 : 5;
    return [
      Array.from({ length: max / step + 1 }, (_, i) => i * step).map((v) => [
        s("line", { class: "grid", x1: left, x2: W, y1: y(v), y2: y(v) }),
        s("text", { x: left - 8, y: y(v) + 4, "text-anchor": "end" }, `${v}%`)]),
      s("path", { d: `${path(data.all)}V${y(0)}H${left}Z`, fill: "var(--m1)", "fill-opacity": .3 }),
      s("path", { d: path(data.all), fill: "none", stroke: "var(--m1)", "stroke-width": 2 }),
      s("path", { d: path(data.hits), fill: "none", stroke: "var(--m2)", "stroke-width": 2 }),
      Array.from({ length: ticks }, (_, i) => (i / (ticks - 1)) * n).map((i, k) =>
        s("text", { x: x(i), y: H - bottom + 20, "text-anchor": k === 0 ? "start" : k === ticks - 1 ? "end" : "middle" },
          format(data.edges[0] + ((data.edges[n] - data.edges[0]) * i) / n))),
      cursor, hover,
    ];
  });
  return h("div", { class: "stack" }, legend([["var(--m2)", "Hits"], ["var(--m1)", "All songs"]]), chart,
    asTable(["Range", "Hits", "All songs"], data.all.map((v, i) =>
      [`${format(data.edges[i])} to ${format(data.edges[i + 1])}`, `${data.hits[i].toFixed(1)}%`, `${v.toFixed(1)}%`])));
}

// curves: {name: [{recall, precision, threshold, flagged}]}. Returns the node and mark(point).
export function precisionRecall(curves, base) {
  const H = 320, left = 46, bottom = 30, top = 12, right = 8;
  const names = Object.keys(curves).reverse();
  const color = (n) => `var(--m${names.indexOf(n) + 1})`;
  const y = (v) => top + (H - top - bottom) * (1 - v);
  let x, dot, current;
  const place = () => {
    if (!dot || !current) return;
    dot.setAttribute("cx", x(current.recall)); dot.setAttribute("cy", y(current.precision));
  };
  const chart = responsive(H, "Precision against recall for three models", (W) => {
    x = (v) => left + (W - left - right) * v;
    dot = s("circle", { r: 7, fill: "var(--text)", stroke: "var(--card)", "stroke-width": 2 });
    place();
    const rule = s("line", { y1: top, y2: H - bottom, stroke: "var(--faint)", visibility: "hidden" });
    const hover = s("rect", { x: left, y: 0, width: W - left - right, height: H, fill: "transparent" });
    hover.addEventListener("pointermove", (e) => {
      const r = Math.min(1, Math.max(0.01, (e.clientX - hover.getBoundingClientRect().left) / (W - left - right)));
      rule.setAttribute("x1", x(r)); rule.setAttribute("x2", x(r)); rule.setAttribute("visibility", "visible");
      const near = (c) => c.reduce((a, b) => (Math.abs(b.recall - r) < Math.abs(a.recall - r) ? b : a));
      showTip(`Finding ${Math.round(r * 100)}% of hits\n${names.map((n) => `${n}: ${Math.round(near(curves[n]).precision * 100)}% right`).join("\n")}`, e.clientX, e.clientY);
    });
    hover.addEventListener("pointerleave", () => { rule.setAttribute("visibility", "hidden"); hideTip(); });
    return [
      [0, .25, .5, .75, 1].map((v, i) => [
        s("line", { class: "grid", x1: left, x2: W - right, y1: y(v), y2: y(v) }),
        s("text", { x: left - 8, y: y(v) + 4, "text-anchor": "end" }, `${v * 100}%`),
        s("text", { x: x(v), y: H - bottom + 20, "text-anchor": ["start", "middle", "middle", "middle", "end"][i] }, `${v * 100}%`)]),
      s("line", { x1: left, x2: W - right, y1: y(base), y2: y(base), stroke: "var(--faint)", "stroke-width": 1.5 }),
      [...names].reverse().map((n) => s("path", { fill: "none", stroke: color(n), "stroke-width": 2, "stroke-linejoin": "round",
        d: [...curves[n]].sort((a, b) => a.recall - b.recall).map((p, i) => `${i ? "L" : "M"}${x(p.recall)} ${y(p.precision)}`).join("") })),
      rule, hover, dot,
    ];
  });
  return {
    node: h("div", { class: "stack" },
      legend([...names.map((n) => [color(n), n]), ["var(--faint)", `Random guessing (${(base * 100).toFixed(1)}%)`]]), chart),
    mark(point) { current = point; place(); },
  };
}

const two = (v) => { const t = Math.abs(v).toFixed(2); return v < 0 && t !== "0.00" ? `−${t}` : t; };
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
export function heatmap(names, values) {
  const zero = [38, 38, 52], up = [224, 85, 154], down = [15, 163, 189];
  const cells = [h("span")];
  names.forEach((n) => cells.push(h("span", { class: "col-name" }, n)));
  names.forEach((a, i) => {
    cells.push(h("span", { class: "side-name" }, a));
    names.forEach((b, j) => {
      const v = values[i][j];
      if (i === j) return cells.push(h("span"));
      const t = Math.min(1, Math.abs(v));
      cells.push(withTip(h("span", { style: `background:${mix(zero, v < 0 ? down : up, t)};color:${t > .62 ? "#09090f" : "#f5f3ff"}` },
        two(v)), `${a} and ${b}: ${two(v)}`));
    });
  });
  return h("div", { class: "scroll", style: "max-height:none", tabindex: 0 },
    h("div", { class: "heat", style: `grid-template-columns:118px repeat(${names.length},minmax(50px,1fr))` }, cells));
}
