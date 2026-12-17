// Indicadores (KPI) del monitoreo: los seis indicadores de los procesos,
// mes por mes, calculados con los datos que el sistema ya registra.
import { db, endpoint } from '../lib/servidor.mjs';
import { fechaAR, mesesHasta, indicadoresMes, indicadoresDias, cobranzaVencida } from '../../shared/negocio.js';

const datos = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : null);

export default endpoint(['gerente'], async () => {
  const hoy = fechaAR(0);
  const meses = mesesHasta(hoy.slice(0, 7), 6);
  const desde = `${meses[0]}-01`;
  const base = db();
  const [pedidos, mermas, ordenes, cierres, paradas, clientes] = await Promise.all([
    base.collection('pedidos').where('entregadoDia', '>=', desde).get().then(datos),
    base.collection('mermas').where('dia', '>=', desde).get().then(datos),
    base.collection('ordenes').where('fecha', '>=', desde).get().then(datos),
    base.collection('cierres').where('dia', '>=', desde).get().then(datos),
    base.collection('paradas').where('dia', '>=', desde).get().then(datos),
    base.collection('clientes').get().then(datos),
  ]);
  const ped = pedidos.map((p) => ({
    tipoCliente: p.tipoCliente, entrega: p.entrega, entregadoDia: p.entregadoDia, intentos: p.intentos || [],
    creadoMs: ms(p.creado), entregadoMs: ms(p.entregadoEn),
  }));
  const datosMes = { pedidos: ped, mermas, ordenes, cierres, paradas };
  return {
    hoy,
    meses: meses.map((m) => ({ ...indicadoresMes(m, datosMes), dias: indicadoresDias(m, datosMes, hoy) })),
    cobranza: cobranzaVencida(clientes, hoy),
    paradas: paradas
      .sort((a, b) => (a.dia < b.dia ? 1 : -1))
      .slice(0, 10)
      .map((p) => ({ dia: p.dia, fecha: p.fecha, faltantes: p.faltantes || [], usuario: p.usuario || '' })),
  };
});
