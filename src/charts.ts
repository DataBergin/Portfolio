import arxiv from "./data/arxiv-search.json";
import backtest from "./data/backtest.json";
import betting from "./data/betting-agents.json";
import legal from "./data/legal-search.json";
import ufc from "./data/ufc-styles.json";
import { queryAll } from "./dom";

type Attributes = Readonly<Record<string, string | number>>;

type Point = (typeof backtest.series)[number];

interface Plot {
  readonly svg: SVGSVGElement;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

interface HoverTarget {
  readonly x: number;
  readonly text: string;
  readonly activate?: () => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";

const series = backtest.series;

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

const count = new Intl.NumberFormat("en-US");

const longDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

function add(parent: SVGElement, tag: string, attributes: Attributes, text = ""): SVGElement {
  const element = document.createElementNS(SVG_NS, tag);

  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));

  element.textContent = text;
  parent.append(element);

  return element;
}

function createPlot(host: HTMLElement, label: string, top: number, bottom: number): Plot {
  const svg = document.createElementNS(SVG_NS, "svg");
  const width = host.clientWidth;
  svg.setAttribute("viewBox", `0 0 ${width} ${host.clientHeight}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);
  svg.setAttribute("tabindex", "0");
  host.replaceChildren(svg);

  return { svg, left: 46, right: width - 2, top, bottom: host.clientHeight - bottom };
}

function scale(from: number, to: number, start: number, end: number): (value: number) => number {
  return (value) => start + ((value - from) / (to - from)) * (end - start);
}

function drawYAxis(plot: Plot, ticks: readonly number[], y: (value: number) => number, format: (value: number) => string): void {
  for (const tick of ticks) {
    add(plot.svg, "line", { class: tick === 0 ? "axis" : "grid", x1: plot.left, x2: plot.right, y1: y(tick), y2: y(tick) });
    add(plot.svg, "text", { x: plot.left - 8, y: y(tick) + 4, "text-anchor": "end" }, format(tick));
  }
}

function drawYears(plot: Plot, x: (time: number) => number): void {
  for (let year = 2014; year <= 2018; year++) {
    const position = x(Date.UTC(year, 0, 1));
    add(plot.svg, "line", { class: "axis", x1: position, x2: position, y1: plot.bottom, y2: plot.bottom + 5 });
    add(plot.svg, "text", { x: position, y: plot.bottom + 21, "text-anchor": year === 2018 ? "end" : "middle" }, String(year));
  }
}

/** Pointer and arrow-key readout. Snaps to the nearest target. */
function addReadout(host: HTMLElement, plot: Plot, targets: readonly HoverTarget[], showCursor: boolean): void {
  const cursor = add(plot.svg, "line", { class: "cursor", y1: plot.top, y2: plot.bottom });
  const tooltip = document.createElement("div");
  tooltip.className = "tooltip";
  tooltip.setAttribute("aria-live", "polite");
  host.append(tooltip);
  let current = -1;

  function show(index: number): void {
    const target = targets[index];

    if (target === undefined) return;

    current = index;
    cursor.setAttribute("x1", String(target.x));
    cursor.setAttribute("x2", String(target.x));
    cursor.style.visibility = showCursor ? "visible" : "hidden";
    tooltip.textContent = target.text;
    tooltip.style.visibility = "visible";
    const after = target.x + 12;
    const fits = after + tooltip.offsetWidth <= host.clientWidth;
    tooltip.style.transform = `translate(${fits ? after : Math.max(0, target.x - 12 - tooltip.offsetWidth)}px, ${plot.top}px)`;
    target.activate?.();
  }

  function hide(): void {
    cursor.style.visibility = "hidden";
    tooltip.style.visibility = "hidden";

    for (const bar of plot.svg.querySelectorAll(".bar.active")) bar.classList.remove("active");
  }

  function pointTo(event: PointerEvent): void {
    const position = event.clientX - plot.svg.getBoundingClientRect().left;
    let nearest = 0;

    targets.forEach((target, index) => {
      if (Math.abs(target.x - position) < Math.abs((targets[nearest]?.x ?? 0) - position)) nearest = index;
    });
    show(nearest);
  }

  plot.svg.addEventListener("pointermove", pointTo);
  plot.svg.addEventListener("pointerdown", pointTo);
  plot.svg.addEventListener("pointerleave", hide);
  plot.svg.addEventListener("blur", hide);
  plot.svg.addEventListener("keydown", (event) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;

    if (step === 0) return;

    event.preventDefault();
    show(Math.min(targets.length - 1, Math.max(0, current + step)));
  });
}

function timeScale(plot: Plot): (point: Point) => number {
  const x = scale(Date.parse(series[0]?.date ?? ""), Date.parse(series.at(-1)?.date ?? ""), plot.left, plot.right);
  drawYears(plot, x);

  return (point) => x(Date.parse(point.date));
}

const thousands = (value: number): string => (value === 0 ? "$0" : `$${value / 1000}k`);

const path = (points: readonly string[]): string => `M${points.join("L")}`;

/** The backtest's account split into idle cash and its single position. */
function drawComposition(host: HTMLElement): void {
  const plot = createPlot(host, "Stacked area chart. The account holds about $90,000 in cash throughout. One NVIDIA position bought in April 2015 grows from $10,000 to $100,500.", 12, 30);
  const y = scale(0, 200_000, plot.bottom, plot.top);
  const x = timeScale(plot);
  const cash = series.map((point) => `${x(point)},${y(point.cash)}`);
  const total = series.map((point) => `${x(point)},${y(point.strategy)}`);
  drawYAxis(plot, [50_000, 100_000, 150_000, 200_000], y, thousands);
  add(plot.svg, "path", { class: "area-data", d: `${path([...total, ...cash.toReversed()])}Z` });
  add(plot.svg, "path", { class: "area-context", d: `${path([...cash, `${plot.right},${plot.bottom}`, `${plot.left},${plot.bottom}`])}Z` });
  drawYAxis(plot, [0], y, thousands);

  const bought = x({ date: backtest.trade.date, strategy: 0, hold: 0, cash: 0 });
  add(plot.svg, "line", { class: "marker", x1: bought, x2: bought, y1: y(150_000), y2: y(100_000) });
  add(plot.svg, "text", { class: "label", x: bought + 2, y: y(150_000) - 8, "text-anchor": "middle" }, "The only trade");
  add(plot.svg, "text", { class: "label on-fill", x: plot.left + 14, y: y(45_000) }, "Cash, never invested");
  add(plot.svg, "text", { class: "label", x: plot.left + (plot.right - plot.left) * 0.8, y: y(182_000), "text-anchor": "end" }, "NVIDIA shares");

  addReadout(host, plot, series.map((point) => ({
    x: x(point),
    text: `${longDate.format(Date.parse(point.date))}\nNVIDIA  ${dollars.format(point.strategy - point.cash)}\nCash    ${dollars.format(point.cash)}`,
  })), true);
}

function drawComparison(host: HTMLElement): void {
  const plot = createPlot(host, "Line chart. $100,000 grows to $602,437 when all six stocks are held and to $190,517 in the backtest.", 14, 30);
  const y = scale(0, 650_000, plot.bottom, plot.top);
  const x = timeScale(plot);
  drawYAxis(plot, [0, 200_000, 400_000, 600_000], y, thousands);
  add(plot.svg, "path", { class: "line line-context", d: path(series.map((point) => `${x(point)},${y(point.hold)}`)) });
  add(plot.svg, "path", { class: "line line-data", d: path(series.map((point) => `${x(point)},${y(point.strategy)}`)) });
  add(plot.svg, "text", { class: "label", x: plot.right - 78, y: y(530_000), "text-anchor": "end" }, "Buy all six and hold");
  add(plot.svg, "text", { class: "label", x: plot.right, y: y(55_000), "text-anchor": "end" }, "The backtest");

  addReadout(host, plot, series.map((point) => ({
    x: x(point),
    text: `${longDate.format(Date.parse(point.date))}\nHold all six  ${dollars.format(point.hold)}\nBacktest      ${dollars.format(point.strategy)}`,
  })), true);
}

function drawHistogram(host: HTMLElement): void {
  const plot = createPlot(host, "Histogram of combined scores. Nearly all fall between -0.3 and 0.3, inside the cutoff.", 26, 46);
  const y = scale(0, 1000, plot.bottom, plot.top);
  const x = scale(-0.5, 0.5, plot.left, plot.right);
  drawYAxis(plot, [0, 250, 500, 750, 1000], y, (value) => count.format(value));

  const targets = backtest.histogram.map((bin) => {
    const outside = bin.from < -0.3 || bin.from >= 0.3;

    const bar = add(plot.svg, "rect", {
      class: `bar ${outside ? "bar-out" : "bar-in"}`,
      x: x(bin.from) + 1,
      y: y(bin.count),
      width: x(0.05) - x(0) - 2,
      height: plot.bottom - y(bin.count),
    });

    return {
      x: x(bin.from + 0.025),
      text: `Score ${bin.from.toFixed(2)} to ${(bin.from + 0.05).toFixed(2)}\n${count.format(bin.count)} decisions`,
      activate: (): void => {
        for (const other of plot.svg.querySelectorAll(".bar.active")) other.classList.remove("active");

        bar.classList.add("active");
      },
    };
  });

  for (const cutoff of [-0.3, 0.3]) {
    add(plot.svg, "line", { class: "marker", x1: x(cutoff), x2: x(cutoff), y1: plot.top, y2: plot.bottom });
    add(plot.svg, "text", { class: "label", x: x(cutoff), y: plot.top - 10, "text-anchor": "middle" }, cutoff < 0 ? "Sell cutoff" : "Buy cutoff");
  }

  for (const tick of [-0.3, 0, 0.3]) {
    add(plot.svg, "text", { x: x(tick), y: plot.bottom + 19, "text-anchor": "middle" }, tick.toFixed(1));
  }

  add(plot.svg, "text", { x: (plot.left + plot.right) / 2, y: plot.bottom + 40, "text-anchor": "middle" }, "Combined score");
  addReadout(host, plot, targets, false);
}

/** Error added by the model over the betting odds, by the size of the edge it claimed. */
function drawEdgeBands(host: HTMLElement): void {
  const bands = betting.edgeBands;
  const plot = createPlot(host, "Dot chart with 95% ranges. The model's extra error over the betting odds rises from 0.001 for claimed edges of 2 to 5 points to 0.082 for edges of 20 points or more.", 12, 46);
  const y = scale(-0.01, 0.14, plot.bottom, plot.top);
  const x = scale(0, bands.length, plot.left, plot.right);
  drawYAxis(plot, [0, 0.05, 0.1], y, (value) => (value === 0 ? "0" : `+${value.toFixed(2)}`));

  const targets = bands.map((band, index) => {
    const center = x(index + 0.5);
    add(plot.svg, "line", { class: "range", x1: center, x2: center, y1: y(band.low), y2: y(band.high) });
    add(plot.svg, "circle", { class: "dot", cx: center, cy: y(band.gap), r: 6 });
    add(plot.svg, "text", { x: center, y: plot.bottom + 19, "text-anchor": "middle" }, band.label);

    return {
      x: center,
      text: `Claimed edge ${band.label} points\nExtra error  ${band.gap.toFixed(4)}\n95% range    ${band.low.toFixed(4)} to ${band.high.toFixed(4)}\n${count.format(band.picks)} picks`,
    };
  });

  add(plot.svg, "text", { x: (plot.left + plot.right) / 2, y: plot.bottom + 40, "text-anchor": "middle" }, "Edge the model claimed, in percentage points");
  addReadout(host, plot, targets, false);
}

interface Bar {
  readonly name: string;
  readonly value: number;
  readonly highlight: boolean;
}

/** Every value is printed on the chart, so it needs no readout. */
function drawBars(host: HTMLElement, summary: string, bars: readonly Bar[], longest: number, format: (value: number) => string): void {
  const plot = createPlot(host, `${summary} ${bars.map((bar) => `${bar.name}: ${format(bar.value)}`).join(". ")}.`, 0, 0);
  plot.svg.removeAttribute("tabindex");
  const width = scale(0, longest, 0, plot.right - 46);
  const row = plot.bottom / bars.length;

  bars.forEach((bar, index) => {
    const top = index * row;
    add(plot.svg, "text", { class: bar.highlight ? "label" : "", x: 0, y: top + 14 }, bar.name);
    add(plot.svg, "rect", { class: bar.highlight ? "bar-out" : "bar-in", x: 0, y: top + 21, width: width(bar.value), height: 15 });
    add(plot.svg, "text", { class: "label", x: width(bar.value) + 8, y: top + 33 }, format(bar.value));
  });
}

function drawSystems(host: HTMLElement): void {
  const bars = legal.systems.map((system) => ({ name: system.name, value: system.f1, highlight: system.ours }));
  drawBars(host, "Bar chart of F1 scores.", bars, 0.5, (value) => value.toFixed(2));
}

function drawSearch(host: HTMLElement): void {
  const bars = arxiv.systems.map((system) => ({ name: system.name, value: system.score, highlight: system.best }));
  drawBars(host, "Bar chart of nDCG@5 scores.", bars, 0.65, (value) => value.toFixed(2));
}

function drawStriking(host: HTMLElement): void {
  const bars = ufc.models.map((model) => ({ name: model.name, value: model.correct, highlight: model.best }));
  drawBars(host, "Bar chart of the share of fights where the model picked the winner.", bars, 100, (value) => `${Math.round(value)}%`);
}

/** Win rate of the row style against the column style. Blue is above 50%, grey is below. */
function drawMatchups(host: HTMLElement): void {
  const plot = createPlot(host, "Grid of win rates between four fighting styles. Ground control beat all three others, winning 59% to 67% of fights.", 58, 0);
  plot.svg.removeAttribute("tabindex");
  const cell = plot.right / ufc.styles.length;
  const row = (plot.bottom - plot.top) / ufc.styles.length;
  add(plot.svg, "text", { x: 0, y: 13 }, "Against");

  ufc.styles.forEach((style, column) => {
    style.split(" ").forEach((word, line) => {
      add(plot.svg, "text", { class: "label", x: cell * (column + 0.5), y: 32 + line * 16, "text-anchor": "middle" }, word);
    });
  });

  ufc.styles.forEach((style, index) => {
    const top = plot.top + index * row;
    add(plot.svg, "text", { class: "label", x: 0, y: top + 20 }, style);

    ufc.winRates[index]?.forEach((rate, column) => {
      const center = cell * (column + 0.5);
      const middle = top + 28 + (row - 28) / 2;

      add(plot.svg, "rect", {
        class: rate !== null && rate > 50 ? "cell-above" : "cell-below",
        "fill-opacity": rate === null ? 0 : Math.min(1, 0.08 + Math.abs(rate - 50) / 22),
        x: cell * column + 1,
        y: top + 28,
        width: cell - 2,
        height: row - 28,
      });

      if (rate === null) {
        add(plot.svg, "text", { x: center, y: middle + 4, "text-anchor": "middle" }, "–");

        return;
      }

      add(plot.svg, "text", { class: "cell-value", x: center, y: middle - 1, "text-anchor": "middle" }, `${rate}%`);
      add(plot.svg, "text", { class: "cell-note", x: center, y: middle + 15, "text-anchor": "middle" }, `${count.format(ufc.fights[index]?.[column] ?? 0)} fights`);
    });
  });
}

const charts = new Map([
  ["composition", drawComposition],
  ["comparison", drawComparison],
  ["histogram", drawHistogram],
  ["edge-bands", drawEdgeBands],
  ["systems", drawSystems],
  ["search", drawSearch],
  ["striking", drawStriking],
  ["matchups", drawMatchups],
]);

/** Draws each [data-chart] at its real width, so text stays the same size on a phone. */
export function initCharts(): void {
  for (const host of queryAll("[data-chart]", HTMLElement)) {
    const draw = charts.get(host.dataset.chart ?? "");

    if (draw === undefined) continue;

    let drawnWidth = 0;
    new ResizeObserver(() => {
      if (host.clientWidth === drawnWidth) return;

      drawnWidth = host.clientWidth;
      draw(host);
    }).observe(host);
  }
}
