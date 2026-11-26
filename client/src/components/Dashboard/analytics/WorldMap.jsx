import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { Flag, countryName, num, visits } from './shared';

// ../../../assets/world-map.json holds one SVG path per country (ISO code -> { d, c? }) on a 960 x 470
// canvas, with a Natural Earth projection. It is made from Natural Earth's India point of view, 1:10m
// (ne_10m_admin_0_countries_ind v5.1.2, public domain), so India has the borders of its official map;
// do not swap it for the default dataset. `c` is the centre of a country drawn as a dot instead of a
// shape: one too small to see, or one this point of view draws inside another (Kosovo, Western Sahara).
// Codes starting with "_" are areas without an ISO code.
const W = 960;
const H = 470;
const MAX_ZOOM = 12;

const NO_DATA = '#e4eae6';
/** One hue, light to dark: fewer to more visits. */
const RAMP = ['#86bf92', '#68aa77', '#488d58', '#316f3d', '#1b4a26'];

/** Visit counts are usually very uneven, so the steps follow their logarithm. */
function shade(sessions, max) {
  if (max <= 1) return RAMP.at(-1);
  return RAMP[Math.round((Math.log(sessions) / Math.log(max)) * (RAMP.length - 1))];
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** The part of the map on screen, kept inside its edges. */
function viewAt(zoom, cx, cy) {
  const w = W / zoom;
  const h = H / zoom;
  return { zoom, x: clamp(cx - w / 2, 0, W - w), y: clamp(cy - h / 2, 0, H - h) };
}
const WHOLE_WORLD = { zoom: 1, x: 0, y: 0 };

/** Where readers are. The list next to the map carries the same numbers for anyone who cannot use it. */
export default function WorldMap({ countries }) {
  const [shapes, setShapes] = useState(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState(WHOLE_WORLD);
  const [hover, setHover] = useState(null); // { code, x, y } in pixels inside the map
  const boxRef = useRef(null);
  const dragRef = useRef(null);

  useEffect(() => {
    let live = true;
    import('../../../assets/world-map.json')
      .then(m => live && setShapes(m.default))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  const sessionsOf = useMemo(() => new Map(countries.map(c => [c.country, c.sessions])), [countries]);
  const counts = countries.map(c => c.sessions);
  const max = Math.max(0, ...counts);
  const min = Math.min(max, ...counts);

  const zoomBy = factor =>
    setView(v => viewAt(clamp(v.zoom * factor, 1, MAX_ZOOM), v.x + W / v.zoom / 2, v.y + H / v.zoom / 2));

  const onPointerDown = e => {
    if (view.zoom === 1) return; // nothing to drag to, and a touch should scroll the page
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { px: e.clientX, py: e.clientY, view };
    setHover(null);
  };
  const onPointerMove = e => {
    const box = boxRef.current.getBoundingClientRect();
    const drag = dragRef.current;
    if (drag) {
      const perPixel = W / drag.view.zoom / box.width;
      setView(
        viewAt(
          drag.view.zoom,
          drag.view.x + W / drag.view.zoom / 2 - (e.clientX - drag.px) * perPixel,
          drag.view.y + H / drag.view.zoom / 2 - (e.clientY - drag.py) * perPixel
        )
      );
      return;
    }
    const code = e.target.dataset?.code;
    setHover(code && !code.startsWith('_') ? { code, x: e.clientX - box.left, y: e.clientY - box.top } : null);
  };
  const endDrag = () => {
    dragRef.current = null;
  };

  // Countries with readers are drawn last, so a neighbour's border never covers theirs.
  const ordered = useMemo(
    () =>
      shapes ? Object.entries(shapes).sort(([a], [b]) => Number(sessionsOf.has(a)) - Number(sessionsOf.has(b))) : [],
    [shapes, sessionsOf]
  );

  const hoverSessions = hover ? sessionsOf.get(hover.code) || 0 : 0;

  return (
    <div className="relative" ref={boxRef}>
      <svg
        viewBox={`${view.x} ${view.y} ${W / view.zoom} ${H / view.zoom}`}
        role="img"
        aria-label={
          countries.length
            ? `World map of visits. Most are from ${countries
                .slice(0, 3)
                .map(c => `${countryName(c.country)} (${visits(c.sessions)})`)
                .join(', ')}.`
            : 'World map. No visits with a known country.'
        }
        className={`block w-full h-auto ${view.zoom > 1 ? 'cursor-grab active:cursor-grabbing touch-none' : ''}`}
        style={{ aspectRatio: `${W} / ${H}` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => setHover(null)}
      >
        {ordered.map(([code, { d }]) => {
          if (!d) return null;
          const sessions = sessionsOf.get(code);
          return (
            <path
              key={code}
              data-code={code}
              d={d}
              fill={sessions ? shade(sessions, max) : NO_DATA}
              stroke="#ffffff"
              strokeWidth={hover?.code === code ? 1.5 : 0.6}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              opacity={hover && hover.code === code ? 0.85 : 1}
            />
          );
        })}
        {/* Countries without a visible shape: a dot, shown only when someone there is reading. */}
        {ordered.map(([code, { c }]) => {
          const sessions = sessionsOf.get(code);
          if (!c || !sessions) return null;
          return (
            <circle
              key={code}
              data-code={code}
              cx={c[0]}
              cy={c[1]}
              r={5 / Math.sqrt(view.zoom)}
              fill={shade(sessions, max)}
              stroke="#ffffff"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </svg>

      {!shapes && (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-muted">
          {failed ? 'The map could not be loaded. The list has the same numbers.' : 'Loading map…'}
        </div>
      )}

      <div className="absolute top-0 left-0 flex flex-col rounded-lg border border-line-strong bg-panel overflow-hidden shadow-sm">
        <MapButton label="Zoom in" onClick={() => zoomBy(1.8)} disabled={view.zoom >= MAX_ZOOM} icon={Plus} />
        <MapButton label="Zoom out" onClick={() => zoomBy(1 / 1.8)} disabled={view.zoom <= 1} icon={Minus} />
        {view.zoom > 1 && (
          <MapButton label="Show the whole world" onClick={() => setView(WHOLE_WORLD)} icon={RotateCcw} />
        )}
      </div>

      {max > 0 && min !== max && (
        <div className="absolute bottom-0 left-0 flex items-center gap-1.5 text-[10px] text-body bg-panel/90 rounded px-1.5 py-1">
          <span className="tabular-nums">{num(min)}</span>
          <span className="flex gap-0.5" aria-hidden="true">
            {RAMP.map(color => (
              <span key={color} className="w-4 h-2 rounded-sm" style={{ backgroundColor: color }} />
            ))}
          </span>
          <span className="tabular-nums">{visits(max)}</span>
        </div>
      )}

      {hover && (
        <div
          className="pointer-events-none absolute z-10 rounded-lg border border-line bg-panel shadow-md px-2.5 py-1.5 text-xs whitespace-nowrap"
          style={{
            left: hover.x,
            top: hover.y,
            transform: `translate(${hover.x > (boxRef.current?.clientWidth || 0) / 2 ? 'calc(-100% - 12px)' : '12px'}, -50%)`
          }}
        >
          <div className="flex items-center gap-2 font-medium text-ink">
            <Flag code={hover.code} />
            {countryName(hover.code)}
          </div>
          <div className="text-body tabular-nums">{hoverSessions ? visits(hoverSessions) : 'No visits'}</div>
        </div>
      )}
    </div>
  );
}

function MapButton({ label, onClick, disabled = false, icon: Icon }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="w-8 h-8 flex items-center justify-center text-ink hover:bg-panel-hover disabled:text-chalice disabled:hover:bg-panel border-b border-line last:border-b-0"
    >
      <Icon className="w-4 h-4" />
    </button>
  );
}
