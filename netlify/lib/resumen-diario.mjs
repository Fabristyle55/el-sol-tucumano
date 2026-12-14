// Resumen diario para el gerente (lo usa la automatización de n8n).
// Lee los datos del día y arma el resumen: ventas, cierre de caja, mermas,
// pedidos de mañana, insumos para comprar y deuda vencida.
import { db, FieldValue, registrar } from './servidor.mjs';
import { fechaAR, sumarDias, proyeccion, armarResumen, textoResumen } from '../../shared/negocio.js';

const datos = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));

export async function calcularResumen(dia = fechaAR(0)) {
  const base = db();
  const manana = sumarDias(dia, 1);
  const [ventas, entregados, paraManana, cierre, mermas, clientes, insumos, ordenes, confirmados, compras, productos, articulos] = await Promise.all([
    base.collection('ventas').where('dia', '==', dia).get().then(datos),
    base.collection('pedidos').where('entregadoDia', '==', dia).get().then(datos),
    base.collection('pedidos').where('entrega', '==', manana).get().then(datos),
    base.doc(`cierres/${dia}`).get().then((d) => (d.exists ? d.data() : null)),
    base.collection('mermas').where('dia', '==', dia).get().then(datos),
    base.collection('clientes').get().then(datos),
    base.collection('insumos').get().then(datos),
    base.collection('ordenes').where('estado', 'in', ['pendiente', 'en_curso']).get().then(datos),
    base.collection('pedidos').where('estado', '==', 'confirmado').get().then(datos),
    base.collection('compras').where('estado', '==', 'autorizada').get().then(datos),
    base.collection('productos').get().then(datos),
    base.collection('articulos').get().then(datos),
  ]);
  const productosPorId = Object.fromEntries(productos.map((p) => [p.id, p]));
  const proy = proyeccion({ insumos, ordenes, pedidos: confirmados, compras, productosPorId });
  const r = armarResumen({ dia, manana, ventas, entregados, paraManana, cierre, mermas, clientes, insumos: proy, articulos });
  return { resumen: r, texto: textoResumen(r) };
}

/** Lo pide n8n: además de devolverlo, guarda una copia y deja constancia en el historial. */
export async function resumenParaN8n() {
  const { resumen, texto } = await calcularResumen();
  const base = db();
  await base.runTransaction(async (t) => {
    t.set(base.doc(`resumenes/${resumen.dia}`), { ...resumen, texto, pedidoPor: 'n8n', fecha: FieldValue.serverTimestamp() });
    registrar(t, { nombre: 'n8n (automático)', rol: null }, 'Armó el resumen diario para enviárselo al gerente por Telegram');
  });
  return { dia: resumen.dia, texto, resumen };
}
