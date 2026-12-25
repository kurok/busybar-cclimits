import { device } from "@shared/device";
import { render, stack, type Node } from "@busy-app/busy-lib";
import manifest from "./appmeta/manifest.json";
import { configFromSettings, decodeUsage, demoUsage, rowValues, type Usage } from "./usage.ts";

const APP = manifest.id;
const WHITE = "#F2F4FFFF";
const MUTED = "#9BAABEFF";
const TRACK = "#212C3DFF";
const BLUE = "#7CABFFFF";
const GREEN = "#48E2B9FF";
const AMBER = "#FFC567FF";
const RED = "#FF8278FF";
const POLL_MS = 60_000;
const REDRAW_MS = 5_000;
const BAR_WIDTH = 18;

type Status = "Connecting" | "Offline" | "Set up app" | "No usage";
type Screen = { status: Status } | { usage: Usage; demo: boolean };

function text(id: string, value: string, x: number, y: number, color: string): Node {
  return { type: "text", id, text: value, font: "small", dx: x, dy: y, color };
}

function bar(id: string, width: number, y: number, color: string): Node {
  return {
    type: "rectangle", id, dx: 14, dy: y + 1, width, height: 4,
    fill: "solid", fill_colors: [color], border_width: 0,
  };
}

function usageRow(
  label: string, y: number, values: ReturnType<typeof rowValues>, tone: string, reset: string,
): Node[] {
  const fill = values.used >= 90 ? RED : values.used >= 75 ? AMBER : tone;
  const width = Math.round(BAR_WIDTH * values.used / 100);
  const nodes = [
    text(`${label}_label`, label, 1, y, MUTED),
    bar(`${label}_track`, BAR_WIDTH, y, TRACK),
    text(`${label}_used`, values.percent, 34, y, WHITE),
    text(`${label}_reset`, reset, reset === "DEMO" ? 50 : 53, y, reset === "DEMO" ? AMBER : BLUE),
  ];
  if (width > 0) nodes.push(bar(`${label}_fill`, width, y, fill));
  return nodes;
}

function frame(screen: Screen): ReturnType<typeof render> {
  if ("status" in screen) {
    const details: Record<Status, string> = {
      "Connecting": "Connecting to host",
      "Offline": "Check companion",
      "Set up app": "Check URL and token",
      "No usage": "Open Claude Code",
    };
    return render(stack({ justify: "center" }, [
      { type: "text", id: "status", text: screen.status, font: "small", dy: 2, color: WHITE },
      { type: "text", id: "detail", text: details[screen.status], font: "small", dy: 10, color: MUTED },
    ]));
  }
  const now = Math.floor(Date.now() / 1000);
  const five = rowValues(screen.usage.fiveHour, now);
  const week = rowValues(screen.usage.sevenDay, now);
  return render(stack({}, [
    ...usageRow("5H", 2, five, GREEN, five.reset),
    ...usageRow("WK", 10, week, BLUE, screen.demo ? "DEMO" : week.reset),
  ]));
}

function main(): void {
  let screen: Screen = { status: "Connecting" };
  let stopped = false;
  let drawing = false;
  let refreshing = false;
  let interval: ReturnType<typeof setInterval> | undefined;
  let poll: ReturnType<typeof setTimeout> | undefined;
  let previous: Record<string, string> = {};

  async function draw(): Promise<void> {
    if (stopped || drawing) return;
    drawing = true;
    try {
      const elements = frame(screen);
      const next: Record<string, string> = {};
      const changed = elements.filter((element) => {
        const serialized = JSON.stringify(element);
        next[element.id] = serialized;
        return previous[element.id] !== serialized;
      });
      const obsolete = Object.keys(previous).filter((id) => !(id in next));
      if (changed.length) await device.DisplayDraw({ application_name: APP, priority: 50, elements: changed });
      if (!stopped && obsolete.length) await device.DisplayClear({ application_name: APP, element_ids: obsolete });
      previous = next;
    } catch {
      console.error(`${APP}: display unavailable`);
    } finally {
      drawing = false;
    }
  }

  async function refresh(endpoint: string, token: string, delay: number): Promise<void> {
    if (stopped || refreshing) return;
    refreshing = true;
    let nextDelay = POLL_MS;
    try {
      const response = await fetch(endpoint, {
        headers: { "X-Busy-Token": token },
        redirect: "error",
      });
      if (!response.ok) throw new Error("Companion unavailable");
      const usage = decodeUsage(await response.json());
      if (!usage) throw new Error("Invalid companion response");
      screen = usage.fiveHour || usage.sevenDay ? { usage, demo: false } : { status: "No usage" };
    } catch {
      screen = { status: "Offline" };
      nextDelay = Math.min(delay * 2, POLL_MS * 4);
    } finally {
      refreshing = false;
      if (!stopped) {
        void draw();
        poll = setTimeout(() => void refresh(endpoint, token, nextDelay), nextDelay);
      }
    }
  }

  async function start(): Promise<void> {
    try {
      const settings = await device.AppsSettingsGet({ app_id: APP });
      if (stopped) return;
      const config = configFromSettings(settings.version === 1 ? settings.values : {});
      if (config.mode === "demo") screen = { usage: demoUsage(Math.floor(Date.now() / 1000)), demo: true };
      if (config.mode === "setup") screen = { status: "Set up app" };
      if (config.mode === "live") void refresh(config.endpoint, config.token, POLL_MS / 2);
    } catch {
      if (stopped) return;
      screen = { status: "Set up app" };
    }
    void draw();
    interval = setInterval(() => void draw(), REDRAW_MS);
  }

  const unbind = listen("input", (event) => {
    if (stopped || event.key !== "back" || event.action !== "short") return;
    stopped = true;
    if (interval !== undefined) clearInterval(interval);
    if (poll !== undefined) clearTimeout(poll);
    setTimeout(unbind, 0);
  });

  void start();
}

main();
