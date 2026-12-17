import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Cargando, Pill } from '../ui';
import { MESES, dLarga } from '../util';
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
  ciclo: ['/pedidos?f=entregado&t=mayorista', 'Ver pedidos entregados'],
  aTiempo: ['/pedidos?f=entregado&t=mayorista', 'Ver pedidos entregados'],
  cobranza: ['/cuentas?f=vencida', 'Ver cuentas vencidas'],
  paradas: ['/compras', 'Ver compras de insumos'],
  merma: ['/despacho?t=stock', 'Ver mermas del despacho'],
  cierres: ['/despacho?t=caja', 'Ver caja del despacho'],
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
            <p className="muted small" style={{ margin: '2px 0 0' }}>Seis indicadores para cerrar el ciclo de BPM: miden cada proceso contra su meta con los datos que el sistema ya registra. Tocá una tarjeta para ver de dónde sale el número.</p>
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
              <Link className="ind" key={ind.id} to={DETALLE[ind.id][0]}>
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
                <span className="ind-ir">{DETALLE[ind.id][1]} →</span>
              </Link>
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
