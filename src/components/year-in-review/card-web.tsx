import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BIBLE_SECTIONS,
  BOOK_STATS,
  NT_START,
} from "@/lib/year-in-review/books";
import { topPartners } from "@/lib/year-in-review/links";
import { fmt, plural, stop, useStage, type CardProps } from "./stage-api";
import { Foot, Two } from "./stage";

/**
 * Act 2: the cross-reference web. A port of the mock's canvas ring: books
 * sit on a tilted ring sized by verse count, links rise as arcs between
 * them. Drag to turn, scroll or +/− to zoom, hover or click a book, and
 * hover or pin a section.
 */

const sectionOf = (book: number) =>
  Math.max(
    0,
    BIBLE_SECTIONS.findIndex((s) => book >= s.first && book <= s.last),
  );

const CUM: number[] = [];
let TOT = 0;
for (const b of BOOK_STATS) {
  CUM.push(TOT);
  TOT += b.verses;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function joinAnd(names: string[]) {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function WebCard({ model }: CardProps) {
  const { graph } = model;
  const { reducedMotion } = useStage();
  const figRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [focus, setFocus] = useState(-1);
  const [pinned, setPinned] = useState(-1);
  const [top, setTop] = useState(false);
  const ctl = useRef({
    cat: -1,
    pinned: -1,
    zoomBy: (k: number) => void k,
    view: (toTop: boolean) => void toTop,
  });

  useEffect(() => {
    const cv = canvasRef.current;
    const fig = figRef.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !fig || !ctx) return;
    let W = 0;
    let H = 0;
    const size = () => {
      const d = window.devicePixelRatio || 1;
      W = fig.clientWidth;
      H = fig.clientHeight;
      cv.width = W * d;
      cv.height = H * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(fig);

    const st = {
      yaw: -0.5,
      pitch: 1.0,
      pitchT: 1.0,
      zoom: 1,
      zoomT: 1,
      hover: -1,
      sel: -1,
      last: -1e9,
      drag: null as null | {
        x: number;
        y: number;
        yaw: number;
        pitch: number;
        moved: number;
      },
      t0: performance.now(),
    };
    const G = 0.006;
    const SPAN = 2 * Math.PI - 66 * G;
    const th = (bi: number, f: number) =>
      -Math.PI / 2 +
      bi * G +
      (((CUM[bi] ?? 0) + f * (BOOK_STATS[bi]?.verses ?? 0)) / TOT) * SPAN;
    const N = 30;
    type V3 = [number, number, number];
    const arcs = graph.links.map((l) => {
      const a = th(l.a, l.fa);
      const b = th(l.b, l.fb);
      const P0: V3 = [Math.cos(a), Math.sin(a), 0];
      const P3: V3 = [Math.cos(b), Math.sin(b), 0];
      const ch = Math.hypot(P3[0] - P0[0], P3[1] - P0[1]);
      const h = 0.06 + 0.36 * ch;
      const k = 0.4;
      const P1: V3 = [P0[0] * k, P0[1] * k, h];
      const P2: V3 = [P3[0] * k, P3[1] * k, h];
      const pts: V3[] = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const u = 1 - t;
        const w0 = u * u * u;
        const w1 = 3 * u * u * t;
        const w2 = 3 * u * t * t;
        const w3 = t * t * t;
        pts.push([
          w0 * P0[0] + w1 * P1[0] + w2 * P2[0] + w3 * P3[0],
          w0 * P0[1] + w1 * P1[1] + w2 * P2[1] + w3 * P3[1],
          w0 * P0[2] + w1 * P1[2] + w2 * P2[2] + w3 * P3[2],
        ]);
      }
      return {
        l,
        pts,
        ca: BIBLE_SECTIONS[sectionOf(l.a)]?.color ?? "#fff",
        cb: BIBLE_SECTIONS[sectionOf(l.b)]?.color ?? "#fff",
      };
    });
    const bookTh = BOOK_STATS.map((_, i) => {
      const o: number[] = [];
      for (let k = 0; k <= 8; k++) o.push(th(i, k / 8));
      return o;
    });
    const hub = graph.hub;
    const hubTh = hub ? th(hub.book, hub.f) : 0;
    let base = 1;
    let cyv = 0;
    const D = 4;
    const proj = (x: number, y: number, z: number): V3 => {
      const cy = Math.cos(st.yaw);
      const sy = Math.sin(st.yaw);
      const x1 = x * cy - y * sy;
      const y1 = x * sy + y * cy;
      const cp = Math.cos(st.pitch);
      const sp = Math.sin(st.pitch);
      const v = y1 * cp + z * sp;
      const dz = -y1 * sp + z * cp;
      const S = (base * D) / (D - dz);
      return [W / 2 + x1 * S, cyv - v * S, dz];
    };
    const touches = (a: (typeof arcs)[number], i: number) =>
      a.l.a === i || a.l.b === i;
    const focusBook = () => (st.sel >= 0 ? st.sel : st.hover);
    const label = (
      t: number,
      r: number,
      text: string,
      col: string,
      bold: boolean,
    ) => {
      const p = proj(Math.cos(t) * r, Math.sin(t) * r, 0);
      ctx.font = `${bold ? 600 : 500} 13px Inter,sans-serif`;
      const tw = ctx.measureText(text).width;
      let x =
        Math.abs(p[0] - W / 2) < 20
          ? p[0] - tw / 2
          : p[0] < W / 2
            ? p[0] - tw
            : p[0];
      x = clamp(x, 4, W - tw - 4);
      const y = clamp(p[1], 10, H - 10);
      ctx.textAlign = "left";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#11162e";
      ctx.strokeText(text, x, y);
      ctx.fillStyle = col;
      ctx.fillText(text, x, y);
    };
    const draw = (now: number) => {
      base = Math.min(W * 0.36, H * 0.42) * st.zoom;
      cyv = H * (0.5 + 0.1 * Math.sin(st.pitch));
      ctx.clearRect(0, 0, W, H);
      const pr = reducedMotion ? 1 : Math.min(1, (now - st.t0) / 2800);
      const fb = focusBook();
      const fc = ctl.current.cat;
      const focused = fb >= 0 || fc >= 0;
      const PP = arcs
        .map((a, i) => {
          const q = a.pts.map((p) => proj(p[0], p[1], p[2]));
          return { a, i, q, z: q.reduce((s, v) => s + v[2], 0) / q.length };
        })
        .sort((x, y) => x.z - y.z);
      ctx.lineCap = "round";
      for (const { a, i, q, z } of PP) {
        const local = clamp((pr - (i / arcs.length) * 0.65) / 0.35, 0, 1);
        if (local <= 0) continue;
        const n = Math.max(2, Math.round(local * N) + 1);
        const on =
          fb >= 0
            ? touches(a, fb)
            : fc >= 0
              ? sectionOf(a.l.a) === fc || sectionOf(a.l.b) === fc
              : true;
        const first = q[0];
        const end = q[N];
        if (!first || !end) continue;
        const g = ctx.createLinearGradient(first[0], first[1], end[0], end[1]);
        g.addColorStop(0, a.ca);
        g.addColorStop(1, a.cb);
        ctx.strokeStyle = g;
        ctx.globalAlpha =
          focused && !on
            ? 0.05
            : focused
              ? 0.95
              : clamp(0.4 + z * 0.35, 0.25, 0.85);
        ctx.lineWidth = (focused && on ? 2.4 : 1.3) * Math.sqrt(st.zoom);
        ctx.beginPath();
        ctx.moveTo(first[0], first[1]);
        for (let k = 1; k < n; k++) {
          const pt = q[k];
          if (pt) ctx.lineTo(pt[0], pt[1]);
        }
        ctx.stroke();
      }
      ctx.lineCap = "butt";
      BOOK_STATS.forEach((_, i) => {
        const pts = (bookTh[i] ?? []).map((t) =>
          proj(Math.cos(t), Math.sin(t), 0),
        );
        const hi = i === fb;
        const cat = sectionOf(i);
        ctx.strokeStyle = BIBLE_SECTIONS[cat]?.color ?? "#fff";
        ctx.globalAlpha =
          (fb >= 0 && !hi) || (fc >= 0 && cat !== fc) ? 0.35 : 1;
        ctx.lineWidth = (hi ? 12 : 7) * Math.sqrt(st.zoom);
        ctx.beginPath();
        pts.forEach((p, k) =>
          k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]),
        );
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
      ctx.textBaseline = "middle";
      const named =
        fb >= 0
          ? [fb]
          : graph.topBooks.filter(
              (i) => !(pr >= 1 && fc < 0 && hub && i === hub.book),
            );
      for (const i of named)
        label(
          th(i, 0.5),
          1.13,
          BOOK_STATS[i]?.name ?? "",
          i === fb ? "#ffffff" : "#c3cae6",
          i === fb,
        );
      if (hub && pr >= 1 && fb < 0 && fc < 0) {
        const hp = proj(Math.cos(hubTh), Math.sin(hubTh), 0);
        ctx.beginPath();
        ctx.arc(hp[0], hp[1], 7, 0, 7);
        ctx.fillStyle = "#fff";
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#f0c46c";
        ctx.stroke();
        label(
          hubTh,
          1.32,
          `${hub.label} · ${plural(hub.count, "link")}`,
          "#f0c46c",
          true,
        );
      }
    };
    const pickBook = (mx: number, my: number) => {
      let best = -1;
      let bd = 18;
      bookTh.forEach((ts, i) =>
        ts.forEach((t) => {
          const p = proj(Math.cos(t), Math.sin(t), 0);
          const d = Math.hypot(p[0] - mx, p[1] - my);
          if (d < bd) {
            bd = d;
            best = i;
          }
        }),
      );
      return best;
    };
    const rel = (e: PointerEvent): [number, number] => {
      const r = cv.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const onDown = (e: PointerEvent) => {
      e.stopPropagation();
      cv.setPointerCapture(e.pointerId);
      const [x, y] = rel(e);
      st.drag = { x, y, yaw: st.yaw, pitch: st.pitchT, moved: 0 };
      cv.classList.add("drag");
      st.last = performance.now();
    };
    const onMove = (e: PointerEvent) => {
      const [x, y] = rel(e);
      if (st.drag) {
        const dx = x - st.drag.x;
        const dy = y - st.drag.y;
        st.drag.moved = Math.max(st.drag.moved, Math.hypot(dx, dy));
        st.yaw = st.drag.yaw - dx * 0.008;
        st.pitchT = st.pitch = clamp(st.drag.pitch - dy * 0.006, 0, 1.35);
        st.last = performance.now();
        return;
      }
      const b = pickBook(x, y);
      if (b !== st.hover) {
        st.hover = b;
        if (st.sel < 0) setFocus(b);
      }
    };
    const onUp = (e: PointerEvent) => {
      e.stopPropagation();
      cv.classList.remove("drag");
      if (st.drag && st.drag.moved < 5) {
        const [x, y] = rel(e);
        const b = pickBook(x, y);
        st.sel = b === st.sel ? -1 : b;
        setFocus(st.sel);
      }
      st.drag = null;
    };
    const onLeave = () => {
      st.hover = -1;
      if (st.sel < 0) setFocus(-1);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      st.zoomT = clamp(st.zoomT * Math.exp(-e.deltaY * 0.0015), 0.7, 2.6);
      st.last = performance.now();
    };
    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerup", onUp);
    cv.addEventListener("pointerleave", onLeave);
    cv.addEventListener("wheel", onWheel, { passive: false });
    ctl.current.zoomBy = (k) => {
      st.zoomT = clamp(st.zoomT * (k > 0 ? 1.25 : 0.8), 0.7, 2.6);
    };
    ctl.current.view = (toTop) => {
      st.pitchT = toTop ? 0 : 1.0;
      st.last = performance.now();
    };

    let raf = 0;
    let prev = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      if (!st.drag) {
        st.pitch += (st.pitchT - st.pitch) * 0.12;
        if (!reducedMotion && now - st.last > 2500 && focusBook() < 0)
          st.yaw += dt * 0.07;
      }
      st.zoom += (st.zoomT - st.zoom) * 0.15;
      draw(now);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      cv.removeEventListener("pointerdown", onDown);
      cv.removeEventListener("pointermove", onMove);
      cv.removeEventListener("pointerup", onUp);
      cv.removeEventListener("pointerleave", onLeave);
      cv.removeEventListener("wheel", onWheel);
    };
  }, [graph, reducedMotion]);

  const crossing = graph.links.filter(
    (k) => k.a < NT_START !== k.b < NT_START,
  ).length;
  let caption: ReactNode;
  if (focus >= 0) {
    const count = graph.bookCounts[focus] ?? 0;
    const partners = topPartners(graph, focus, 3).map(
      (i) => BOOK_STATS[i]?.name ?? "",
    );
    caption = (
      <>
        <b>{BOOK_STATS[focus]?.name}</b>: {plural(count, "link")}
        {partners.length ? `, mostly to ${joinAnd(partners)}.` : "."}
      </>
    );
  } else if (graph.hub) {
    caption = (
      <>
        <b>{graph.hub.label}</b> was your most linked verse, tied to{" "}
        {plural(graph.hub.count, "other")}.
      </>
    );
  }

  return (
    <Two
      txt={
        <>
          <h2>You made {plural(graph.links.length, "link")} between verses</h2>
          {crossing > 0 ? (
            <p className="sub">
              {crossing === graph.links.length
                ? "Every one of them"
                : `${fmt(crossing)} of them`}{" "}
              {crossing === 1 ? "ties" : "tie"} the Old Testament to the New.
            </p>
          ) : null}
          <p className="webcap">{caption}</p>
          <div className="cats">
            {BIBLE_SECTIONS.map((s, i) => (
              <button
                key={s.name}
                type="button"
                aria-pressed={pinned === i}
                onMouseEnter={() => {
                  ctl.current.cat = i;
                }}
                onMouseLeave={() => {
                  ctl.current.cat = ctl.current.pinned;
                }}
                onClick={(e) => {
                  stop(e);
                  const next = pinned === i ? -1 : i;
                  setPinned(next);
                  ctl.current.pinned = next;
                  ctl.current.cat = next;
                }}
              >
                <i style={{ background: s.color }} />
                {s.name}
              </button>
            ))}
          </div>
          <Foot />
        </>
      }
      vis={
        <div className="fig" ref={figRef}>
          <canvas
            ref={canvasRef}
            aria-label={`3D ring of the books of the Bible with ${graph.links.length} links drawn as arcs`}
            onClick={stop}
          />
          <div className="ctrl">
            <button
              type="button"
              className="btn"
              onClick={(e) => {
                stop(e);
                const next = !top;
                setTop(next);
                ctl.current.view(next);
              }}
            >
              {top ? "Tilted view" : "Top view"}
            </button>
            <button
              type="button"
              className="btn"
              aria-label="Zoom in"
              onClick={(e) => {
                stop(e);
                ctl.current.zoomBy(1);
              }}
            >
              +
            </button>
            <button
              type="button"
              className="btn"
              aria-label="Zoom out"
              onClick={(e) => {
                stop(e);
                ctl.current.zoomBy(-1);
              }}
            >
              −
            </button>
          </div>
        </div>
      }
    />
  );
}
