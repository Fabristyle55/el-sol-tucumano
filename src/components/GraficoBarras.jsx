// Gráfico de barras simple en SVG (sin librerías), para los indicadores.
// puntos: [{ clave, etiqueta, valor, titulo }]; valor null = sin dato ese día o mes.
// meta: { op: '>=' | '<=', valor } o null; con meta, cada barra se pinta según cumpla o no.
// firmado: barras hacia arriba y hacia abajo de cero (diferencias de caja).

function escala(max) {
  if (!(max > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  for (const f of [1, 2, 2.5, 5, 10]) if (f * p >= max) return f * p;
  return 10 * p;
}

const cumple = (meta, v) => (!meta || v == null ? null : meta.op === '>=' ? v >= meta.valor : v <= meta.valor);

/** Rectángulo con las esquinas redondeadas solo del lado del dato (no de la base). */
function barra(x, y0, y1, w, r = 3) {
  const arriba = y1 < y0; const h = Math.abs(y1 - y0); const rr = Math.min(r, h, w / 2);
  if (h < 0.5) return '';
  return arriba
    ? `M${x},${y0}V${y1 + rr}Q${x},${y1} ${x + rr},${y1}H${x + w - rr}Q${x + w},${y1} ${x + w},${y1 + rr}V${y0}Z`
    : `M${x},${y0}V${y1 - rr}Q${x},${y1} ${x + rr},${y1}H${x + w - rr}Q${x + w},${y1} ${x + w},${y1 - rr}V${y0}Z`;
}

export default function GraficoBarras({ puntos, meta = null, formato = (v) => String(v), firmado = false, tope = null, alto = 210, etiqueta = 'Gráfico' }) {
  const W = 640; const H = alto; const L = 52; const R = 12; const T = 18; const B = 28;
  const vals = puntos.map((p) => p.valor).filter((v) => v != null);
  const maxAbs = Math.max(0, ...vals.map(Math.abs), meta && meta.valor > 0 ? meta.valor : 0);
  let top = escala(maxAbs * 1.08);
  if (tope != null && top > tope && maxAbs <= tope) top = tope;
  const bajo = firmado ? -top : 0;
  const y = (v) => T + ((top - v) / (top - bajo)) * (H - T - B);
  const slot = (W - L - R) / Math.max(1, puntos.length);
  const bw = Math.max(3, Math.min(30, slot * 0.62));
  const cada = puntos.length > 16 ? Math.ceil(puntos.length / 8) : 1;
  const conEtiquetas = puntos.length <= 12;
  const ticks = firmado ? [-top, -top / 2, 0, top / 2, top] : [0, top / 4, top / 2, (3 * top) / 4, top];
  const metaY = meta && meta.valor > 0 && meta.valor <= top ? y(meta.valor) : null;
  const hayMal = puntos.some((p) => cumple(meta, p.valor) === false || (firmado && p.valor));
  const hayBien = puntos.some((p) => cumple(meta, p.valor) === true || (firmado && p.valor === 0));

  return (
    <figure className="graf">
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={etiqueta}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={v === 0 ? 1.4 : 1} />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className="graf-eje">{formato(Math.round(v * 10) / 10)}</text>
          </g>
        ))}
        {puntos.map((p, i) => {
          const x = L + i * slot + (slot - bw) / 2;
          const c = cumple(meta, p.valor);
          const color = firmado ? (p.valor ? 'var(--rojo)' : 'var(--verde)') : c === false ? 'var(--rojo)' : c ? 'var(--verde)' : 'var(--sol-deep)';
          const titulo = `${p.titulo || p.etiqueta}: ${p.valor == null ? 'sin dato' : formato(p.valor)}`;
          return (
            <g key={p.clave}>
              <title>{titulo}</title>
              <rect x={L + i * slot} y={T} width={slot} height={H - T - B} fill="transparent" />
              {p.valor != null && (p.valor === 0
                ? <circle cx={x + bw / 2} cy={y(0)} r="3" fill={color} />
                : <path className="bar" style={{ animationDelay: `${Math.min(i, 30) * 0.02}s` }} d={barra(x, y(0), y(p.valor), bw)} fill={color} />)}
              {conEtiquetas && p.valor != null && (
                <text x={x + bw / 2} y={p.valor < 0 ? y(p.valor) + 14 : y(p.valor) - 6} textAnchor="middle" className="graf-val">{formato(p.valor)}</text>
              )}
              {(i % cada === 0 || i === puntos.length - 1) && <text x={x + bw / 2} y={H - 8} textAnchor="middle" className="graf-eje">{p.etiqueta}</text>}
            </g>
          );
        })}
        {metaY != null && (
          <g>
            <line x1={L} x2={W - R} y1={metaY} y2={metaY} stroke="var(--ink-2)" strokeWidth="1.4" strokeDasharray="5 4" />
            <text x={L + 6} y={metaY - 6} textAnchor="start" className="graf-meta">Meta {meta.op === '>=' ? '≥' : '≤'} {formato(meta.valor)}</text>
          </g>
        )}
      </svg>
      {(meta || firmado) && (
        <figcaption className="legend">
          {firmado ? <>{hayBien && <span style={{ '--c': 'var(--verde)' }}>Sin diferencia</span>}{hayMal && <span style={{ '--c': 'var(--rojo)' }}>Con diferencia (arriba sobra, abajo falta)</span>}</>
            : <>{hayBien && <span style={{ '--c': 'var(--verde)' }}>Cumple la meta</span>}{hayMal && <span style={{ '--c': 'var(--rojo)' }}>No la cumple</span>}</>}
        </figcaption>
      )}
    </figure>
  );
}
