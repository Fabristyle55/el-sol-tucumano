import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Cargando, Modal, Pill } from '../ui';
import GraficoBarras from '../components/GraficoBarras';
import { MESES, dLarga, money } from '../util';
import { INDICADORES, cumpleMeta, textoHoras } from '../../shared/negocio.js';

// Monitoreo: los seis indicadores (KPI) de los procesos, con su meta y su evolución.
const LARGOS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const nombreMes = (mes, largo = true) => {
  const k = Number(mes.slice(5, 7)) - 1;
  return largo ? `${LARGOS[k]} ${mes.slice(0, 4)}` : MESES[k];
};

function formato(ind, valor) {
  if (valor == null) return '—';
  const n = valor.toLocaleString('es-AR', { maximumFractionDigits: 1 });
  return ind.unidad === '%' ? `${n} %` : ind.unidad === 'h' ? textoHoras(valor) : n;
}

// Al tocar una tarjeta se abre la pantalla donde está el detalle de ese indicador.
const DETALLE = {
  ciclo: ['/pedidos?f=entregado&t=mayorista', 'Ver los pedidos entregados'],
  aTiempo: ['/pedidos?f=entregado&t=mayorista', 'Ver los pedidos entregados'],
  cobranza: ['/cuentas?f=vencida', 'Ver las cuentas corrientes'],
  paradas: ['/compras', 'Ver las compras de insumos'],
  merma: ['/despacho?t=stock', 'Ver las mermas del despacho'],
  cierres: ['/despacho?t=caja', 'Ver la caja del despacho'],
};

const textoMeta = (ind) => (!ind.meta ? 'Meta a definir' : `Meta: ${ind.meta.op === '>=' ? '≥' : '≤'} ${ind.meta.valor}${ind.unidad === '%' ? ' %' : ''}`);

function estado(ind, valor) {
  if (valor == null) return ['Sin datos', 'info'];
  const c = cumpleMeta(ind, valor);
  return c == null ? ['Se mide', 'gold'] : c ? ['Cumple', 'ok'] : ['No cumple', 'bad'];
}

export default function Indicadores() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [mes, setMes] = useState(null);
  const [abierto, setAbierto] = useState(null);

  useEffect(() => {
    let vivo = true;
    api('indicadores')
      .then((d) => { if (vivo) { setDatos(d); setMes(d.meses[d.meses.length - 1].mes); } })
      .catch((e) => vivo && setError(e.message));
    return () => { vivo = false; };
  }, []);

  if (error) return <div className="note bad">{error}</div>;
  if (!datos) return <section className="card"><Cargando /></section>;

  const actual = datos.meses.find((m) => m.mes === mes) || datos.meses[datos.meses.length - 1];
  const esHoy = actual.mes === datos.hoy.slice(0, 7);
  const valorDe = (ind, m) => (ind.id === 'cobranza' ? datos.cobranza : m[ind.id]);

  return (
    <>
      <section className="card">
        <div className="card-h">
          <div>
            <h2>{nombreMes(actual.mes)}{esHoy ? ' · en curso' : ''}</h2>
            <p className="muted small" style={{ margin: '2px 0 0' }}>Seis indicadores para cerrar el ciclo de BPM: miden cada proceso contra su meta con los datos que el sistema ya registra. Tocá una tarjeta para ver su gráfico y de dónde sale el número.</p>
          </div>
          <div className="tabs" role="group" aria-label="Mes">
            {datos.meses.map((m) => (
              <button key={m.mes} aria-pressed={m.mes === actual.mes} onClick={() => setMes(m.mes)}>{nombreMes(m.mes, false)}</button>
            ))}
          </div>
        </div>
        <div className="ind-grid">
          {INDICADORES.map((ind) => {
            const v = valorDe(ind, actual);
            return (
              <div className="ind" key={ind.id} role="button" tabIndex={0} aria-haspopup="dialog" onClick={() => setAbierto(ind)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAbierto(ind); } }}>
                <div className="ind-top"><span className="chip">{ind.proceso}</span><Pill e={estado(ind, v.valor)} /></div>
                <h3>{ind.nombre}</h3>
                <div className="ind-v num">{formato(ind, v.valor)}</div>
                <div className="ind-meta">{textoMeta(ind)}{ind.id === 'cobranza' ? ' · foto de hoy' : ''}</div>
                <p className="muted small">{v.detalle}</p>
                <div className="ind-f">
                  <span className="ind-lbl">Fórmula</span>
                  <span>{ind.formula}</span>
                  <span className="ind-lbl">Cálculo{ind.id === 'cobranza' ? '' : ' del mes'}</span>
                  <span className="num ind-c">{v.calculo || 'Sin datos para calcular en el mes'}</span>
                </div>
                <span className="ind-ir">Ver gráfico →</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card">
        <div className="card-h">
          <h2>Evolución de los últimos seis meses</h2>
          <span className="muted small">Tocá un mes para ver el detalle arriba.</span>
        </div>
        <div className="tbl-wrap"><table className="ind-tabla">
          <thead><tr>
            <th>Indicador</th><th>Meta</th>
            {datos.meses.map((m) => (
              <th key={m.mes} className="r"><button className={`ind-mes ${m.mes === actual.mes ? 'activo' : ''}`} onClick={() => setMes(m.mes)}>{nombreMes(m.mes, false)}</button></th>
            ))}
          </tr></thead>
          <tbody>{INDICADORES.map((ind) => (
            <tr key={ind.id}>
              <td style={{ fontWeight: 500 }}>{ind.nombre}</td>
              <td className="muted small">{textoMeta(ind).replace('Meta: ', '').replace('Meta a definir', 'a definir')}</td>
              {datos.meses.map((m, k) => {
                if (ind.id === 'cobranza' && k < datos.meses.length - 1) return <td key={m.mes} className="r muted">—</td>;
                const v = valorDe(ind, m).valor;
                const c = cumpleMeta(ind, v);
                return <td key={m.mes} className={`r num ${c === false ? 'ind-mal' : c ? 'ind-bien' : ''}`}>{formato(ind, v)}</td>;
              })}
            </tr>
          ))}</tbody>
        </table></div>
        <p className="muted small" style={{ margin: '10px 0 0' }}>La cobranza vencida es una foto del saldo actual, por eso solo tiene el valor de hoy. El tiempo de ciclo se mide en los pedidos que tienen registrada la hora de recepción y la de entrega.</p>
      </section>

      {abierto && <DetalleIndicador ind={abierto} datos={datos} actual={actual} valor={valorDe(abierto, actual)} onClose={() => setAbierto(null)} />}

      {datos.paradas.length > 0 && (
        <section className="card">
          <div className="card-h"><h2>Paradas registradas</h2><span className="muted small">Cuando no alcanzan los insumos, Planificación no puede generar la producción.</span></div>
          <ul className="ind-paradas">{datos.paradas.map((p, k) => (
            <li key={k}><b>{dLarga(p.dia)}</b> · producción del {dLarga(p.fecha)} · faltaron {p.faltantes.map((f) => f.nombre).join(', ')}<span className="muted"> · {p.usuario}</span></li>
          ))}</ul>
        </section>
      )}
    </>
  );
}

/** Gráfico de un indicador: día por día del mes elegido y mes por mes, con el botón al detalle. */
function DetalleIndicador({ ind, datos, actual, valor, onClose }) {
  const fmt = ind.unidad === '%' ? (v) => `${v.toLocaleString('es-AR', { maximumFractionDigits: 1 })} %` : ind.unidad === 'h' ? textoHoras : (v) => v.toLocaleString('es-AR');
  const tope = ind.unidad === '%' ? 100 : null;
  const dia = (d) => Number(d.slice(8));
  const esCierre = ind.id === 'cierres';
  const diario = actual.dias.map((d) => ({ clave: d.dia, etiqueta: String(dia(d.dia)), titulo: dLarga(d.dia), valor: (esCierre ? d.cierre : d[ind.id]) ?? null }));
  const hayDiario = diario.some((p) => p.valor != null);
  const mensual = datos.meses.map((m) => ({ clave: m.mes, etiqueta: nombreMes(m.mes, false), titulo: nombreMes(m.mes), valor: m[ind.id]?.valor ?? null }));
  const [ruta, texto] = DETALLE[ind.id];
  return (
    <Modal titulo={ind.nombre} onClose={onClose} ancho={780}>
      <div className="ind-modal-top">
        <span className="ind-v num">{formato(ind, valor.valor)}</span>
        <Pill e={estado(ind, valor.valor)} />
        <span className="muted small">{textoMeta(ind)} · {ind.id === 'cobranza' ? 'foto de hoy' : nombreMes(actual.mes)}</span>
      </div>
      {ind.id === 'cobranza' ? (
        <section className="graf-sec">
          <h3>Saldo a cobrar por comercio</h3>
          {valor.porCliente?.length ? (
            <>
              <div className="saldos">{valor.porCliente.slice(0, 8).map((c) => (
                <div className="saldo-fila" key={c.nombre}>
                  <span title={c.nombre} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.nombre}</span>
                  <span className="saldo-barra" style={{ width: `${Math.max(2, (c.saldo / valor.porCliente[0].saldo) * 100)}%`, background: c.vencida ? 'var(--rojo)' : 'var(--verde)' }} />
                  <span className="num" style={{ fontWeight: 600 }}>{money(c.saldo)}</span>
                </div>
              ))}</div>
              <div className="legend"><span style={{ '--c': 'var(--verde)' }}>En plazo</span><span style={{ '--c': 'var(--rojo)' }}>Vencida (más de su plazo)</span></div>
            </>
          ) : <div className="empty">Ningún comercio tiene saldo a cobrar.</div>}
        </section>
      ) : (
        <>
          <section className="graf-sec">
            <h3>{esCierre ? 'Diferencia de caja por día' : 'Día por día'} · {nombreMes(actual.mes)}</h3>
            {hayDiario
              ? <GraficoBarras puntos={diario} meta={esCierre ? null : ind.meta} formato={esCierre ? (v) => (v ? `${v > 0 ? '+' : '−'}${money(Math.abs(v))}` : '$0') : fmt} firmado={esCierre} tope={esCierre ? null : tope} etiqueta={`${ind.nombre} por día`} />
              : <div className="empty">No hay datos día por día en este mes.</div>}
          </section>
          <section className="graf-sec">
            <h3>Mes por mes · últimos seis meses</h3>
            <GraficoBarras puntos={mensual} meta={ind.meta} formato={fmt} tope={tope} alto={180} etiqueta={`${ind.nombre} por mes`} />
          </section>
        </>
      )}
      <div className="ind-f">
        <span className="ind-lbl">Fórmula</span><span>{ind.formula}</span>
        <span className="ind-lbl">Cálculo{ind.id === 'cobranza' ? '' : ` · ${nombreMes(actual.mes)}`}</span>
        <span className="num ind-c">{valor.calculo || 'Sin datos para calcular en el mes'}</span>
      </div>
      <div className="ind-modal-pie">
        <span className="muted small">El detalle muestra los registros de los que sale este número.</span>
        <div className="row"><button className="btn" onClick={onClose}>Cerrar</button><Link className="btn primary" to={ruta}>{texto} →</Link></div>
      </div>
    </Modal>
  );
}
