import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Critter } from "./Critter";
import { useOnScreen } from "./useOnScreen";

// One small looping scene per track. Decorative (aria-hidden). Loops pause off-screen and rest
// under reduced motion. No real coins, logos, tickers or numbers: only shapes.

function Coin({ x, y, i }: { x: number; y: number; i: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="pl-coin" style={{ ["--i" as string]: i }}>
        <ellipse cx="0" cy="5" rx="22" ry="8" fill="#B87500" />
        <rect x="-22" y="-1" width="44" height="6" fill="#E09400" />
        <ellipse cx="0" cy="-1" rx="22" ry="8" fill="#FFC93C" />
        <ellipse
          cx="0"
          cy="-1"
          rx="14"
          ry="4.6"
          fill="none"
          stroke="#E09400"
          strokeWidth="2.4"
        />
        <ellipse cx="-7" cy="-3" rx="5" ry="1.6" fill="#FFF0A6" opacity="0.9" />
      </g>
    </g>
  );
}

/** Crypto: balancing coins on a seesaw. Risk is a balance, not a bet. */
export function SeesawScene() {
  const ref = useRef<HTMLDivElement>(null);
  const on = useOnScreen(ref);
  return (
    <div
      ref={ref}
      className="pl-scene pl-scene--seesaw"
      data-paused={on ? undefined : ""}
      aria-hidden="true"
    >
      <svg className="pl-scene__base" viewBox="0 0 360 240">
        <ellipse
          cx="180"
          cy="214"
          rx="120"
          ry="12"
          fill="#17203A"
          opacity="0.08"
        />
        <path
          d="M180 150 L210 210 H150 Z"
          fill="#FF6B57"
          stroke="#D8432E"
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <circle
          cx="180"
          cy="152"
          r="8"
          fill="#FFF8EC"
          stroke="#D8432E"
          strokeWidth="4"
        />
      </svg>
      <div className="pl-plank">
        <svg viewBox="0 0 300 120" className="pl-plank__svg">
          <rect
            x="6"
            y="96"
            width="288"
            height="16"
            rx="8"
            fill="#FFB4A6"
            stroke="#D8432E"
            strokeWidth="4"
          />
          <Coin x={56} y={84} i={0} />
          <Coin x={56} y={70} i={1} />
          <Coin x={56} y={56} i={2} />
          <Coin x={98} y={84} i={3} />
        </svg>
        <div className="pl-plank__rider">
          <Critter kind="sunny" tone="coral" mood="balance" seed={5} />
        </div>
      </div>
    </div>
  );
}

/** Trading: reading a candle chart, one candle at a time. Learning to read, not signals. */
export function ChartScene() {
  const ref = useRef<HTMLDivElement>(null);
  const on = useOnScreen(ref);
  const reduced = useReducedMotion();
  const candles = [
    { h: 34, y: 118, up: true },
    { h: 26, y: 104, up: false },
    { h: 40, y: 96, up: true },
    { h: 22, y: 84, up: true },
    { h: 30, y: 92, up: false },
    { h: 44, y: 70, up: true },
    { h: 24, y: 66, up: false },
    { h: 36, y: 52, up: true },
  ];
  const [k, setK] = useState(0);
  useEffect(() => {
    if (reduced || !on) return;
    const id = window.setInterval(
      () => setK((v) => (v + 1) % (candles.length + 3)),
      700,
    );
    return () => window.clearInterval(id);
  }, [reduced, on, candles.length]);
  const seen = reduced ? candles.length : Math.min(k, candles.length);
  const lookX = -0.95 + (Math.max(0, seen - 1) / (candles.length - 1)) * 0.75;
  return (
    <div
      ref={ref}
      className="pl-scene pl-scene--chart"
      data-paused={on ? undefined : ""}
      aria-hidden="true"
    >
      <svg className="pl-scene__base" viewBox="0 0 360 240">
        <ellipse
          cx="160"
          cy="216"
          rx="140"
          ry="12"
          fill="#17203A"
          opacity="0.08"
        />
        <rect
          x="26"
          y="28"
          width="210"
          height="160"
          rx="22"
          fill="#fff"
          stroke="#17203A"
          strokeOpacity="0.1"
          strokeWidth="2"
        />
        <rect
          x="26"
          y="182"
          width="210"
          height="10"
          rx="5"
          fill="#2F7BFF"
          opacity="0.18"
        />
        <path
          d="M120 192 L110 214 M142 192 L152 214"
          stroke="#9CC2FF"
          strokeWidth="7"
          strokeLinecap="round"
        />
        {[70, 110, 150].map((y) => (
          <line
            key={y}
            x1="46"
            x2="216"
            y1={y}
            y2={y}
            stroke="#17203A"
            strokeOpacity="0.07"
            strokeWidth="2"
            strokeDasharray="2 8"
            strokeLinecap="round"
          />
        ))}
        {candles.map((c, i) => (
          <g key={i} transform={`translate(${54 + i * 21} 0)`}>
            <g className={`pl-candle${i < seen ? " is-on" : ""}`}>
              <line
                x1="0"
                x2="0"
                y1={c.y - 10}
                y2={c.y + c.h + 10}
                stroke={c.up ? "#0B7F43" : "#D8432E"}
                strokeWidth="3"
                strokeLinecap="round"
              />
              <rect
                x="-6"
                y={c.y}
                width="12"
                height={c.h}
                rx="4"
                fill={c.up ? "#1DB866" : "#FF6B57"}
              />
            </g>
          </g>
        ))}
      </svg>
      <div className="pl-scene__actor pl-scene__actor--chart">
        <Critter
          kind="tall"
          tone="blue"
          mood="think"
          look={{ x: lookX, y: -0.5 }}
          seed={6}
        />
      </div>
    </div>
  );
}

/** Investing: planting a tree and letting it grow. Long term. */
export function TreeScene() {
  const ref = useRef<HTMLDivElement>(null);
  const on = useOnScreen(ref);
  return (
    <div
      ref={ref}
      className="pl-scene pl-scene--tree"
      data-paused={on ? undefined : ""}
      aria-hidden="true"
    >
      <svg className="pl-scene__base" viewBox="0 0 360 240">
        <ellipse
          cx="180"
          cy="214"
          rx="130"
          ry="12"
          fill="#17203A"
          opacity="0.08"
        />
        <path
          d="M150 206 Q160 186 200 186 Q240 186 250 206 Z"
          fill="#B87500"
          opacity="0.55"
        />
        <g className="pl-tree">
          <path
            className="pl-tree__trunk"
            d="M200 200 C200 170 198 140 200 104 M200 150 C210 140 220 132 232 128 M200 132 C190 124 180 118 170 116"
            fill="none"
            stroke="#8A5A1E"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <circle
            className="pl-tree__leaf"
            style={{ ["--i" as string]: 0 }}
            cx="200"
            cy="92"
            r="34"
            fill="#1DB866"
          />
          <circle
            className="pl-tree__leaf"
            style={{ ["--i" as string]: 1 }}
            cx="232"
            cy="116"
            r="26"
            fill="#0B7F43"
          />
          <circle
            className="pl-tree__leaf"
            style={{ ["--i" as string]: 2 }}
            cx="170"
            cy="110"
            r="24"
            fill="#7BEAA8"
          />
          <circle
            className="pl-tree__leaf"
            style={{ ["--i" as string]: 3 }}
            cx="214"
            cy="70"
            r="20"
            fill="#7BEAA8"
          />
          <circle
            className="pl-tree__fruit"
            style={{ ["--i" as string]: 0 }}
            cx="188"
            cy="84"
            r="6"
            fill="#FFC93C"
          />
          <circle
            className="pl-tree__fruit"
            style={{ ["--i" as string]: 1 }}
            cx="226"
            cy="108"
            r="6"
            fill="#FF6B57"
          />
          <circle
            className="pl-tree__fruit"
            style={{ ["--i" as string]: 2 }}
            cx="208"
            cy="64"
            r="5"
            fill="#FFC93C"
          />
        </g>
        <g transform="translate(92 122)">
          <g className="pl-can">
            <path
              d="M8 8 h40 l-4 40 h-32 Z"
              fill="#2F7BFF"
              stroke="#1550CF"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <path
              d="M46 16 L72 2"
              stroke="#1550CF"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <path
              d="M14 8 q14 -16 28 0"
              fill="none"
              stroke="#1550CF"
              strokeWidth="4"
            />
            <circle
              className="pl-drop"
              style={{ ["--i" as string]: 0 }}
              cx="78"
              cy="8"
              r="3.5"
              fill="#2F7BFF"
            />
            <circle
              className="pl-drop"
              style={{ ["--i" as string]: 1 }}
              cx="82"
              cy="4"
              r="3"
              fill="#2F7BFF"
            />
            <circle
              className="pl-drop"
              style={{ ["--i" as string]: 2 }}
              cx="74"
              cy="6"
              r="3"
              fill="#2F7BFF"
            />
          </g>
        </g>
      </svg>
      <div className="pl-scene__actor pl-scene__actor--tree">
        <Critter
          kind="bloop"
          tone="green"
          mood="tap"
          look={{ x: 0.9, y: -0.2 }}
          seed={7}
        />
      </div>
    </div>
  );
}

export const TRACK_SCENES = {
  crypto: SeesawScene,
  trading: ChartScene,
  investing: TreeScene,
} as const;
