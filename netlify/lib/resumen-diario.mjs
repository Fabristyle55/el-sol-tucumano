// Resumen diario para el gerente (lo usa la automatización de n8n).
// Lee los datos del día y arma el resumen: ventas, cierre de caja, mermas,
// pedidos de mañana, insumos para comprar y deuda vencida.
import { db, FieldValue, registrar } from './servidor.mjs';
import { fechaAR, sumarDias, proyeccion, armarResumen, textoResumen, textoComando, normalizarComando, COMANDOS_BOT } from '../../shared/negocio.js';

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

/** Lo pide n8n cuando alguien le escribe un comando al bot de Telegram. */
export async function respuestaBot(comando) {
  const cmd = normalizarComando(comando);
  const { resumen } = await calcularResumen();
  const texto = textoComando(resumen, cmd);
  if (cmd !== '/ayuda') {
    const base = db();
    await base.runTransaction(async (t) => {
      t.set(base.collection('resumenes').doc(), { dia: resumen.dia, comando: cmd, texto, pedidoPor: 'n8n', fecha: FieldValue.serverTimestamp() });
      registrar(t, { nombre: 'n8n (bot de Telegram)', rol: null }, `Respondió el comando ${cmd} (${COMANDOS_BOT[cmd].toLowerCase()}) por Telegram`);
    });
  }
  return { dia: resumen.dia, comando: cmd, texto };
}
