// Lógica de negocio compartida entre el frontend (React) y el backend (Netlify Functions).
// Todo lo que calcula insumos, reservas y alertas de compra vive acá para que
// ambos lados den exactamente el mismo resultado.

export const ROLES_STAFF = ['gerente', 'mostrador', 'panadero', 'deposito', 'repartidor'];
export const FORMAS_PAGO = ['Efectivo', 'Transferencia', 'Cuenta corriente'];
export const TIPOS_CLIENTE = ['mayorista', 'minorista'];
export const MODOS_ENTREGA = ['envio', 'retiro'];

/** Precio de un producto según el tipo de cliente. Si no hay precio minorista se usa el mayorista. */
export function precioPara(producto, tipo) {
  if (tipo === 'minorista' && Number(producto?.precioMinorista) > 0) return producto.precioMinorista;
  return producto?.precio || 0;
}
export const ZONA = 'America/Argentina/Buenos_Aires';

// ---------- Despacho (venta al público) ----------
export const CATEGORIAS_DESPACHO = ['Panificados', 'Lácteos', 'Bebidas', 'Fiambres', 'Almacén'];
export const PAGOS_DESPACHO = ['Efectivo', 'Transferencia', 'Débito', 'Crédito', 'Mercado Pago'];
/** Id del artículo del despacho que corresponde a un producto elaborado. */
export const idArticulo = (productoId) => `e-${productoId}`;
/** Precio de lista de un artículo del despacho: los elaborados usan el precio minorista del producto. */
export function precioBaseArticulo(articulo, productosPorId = {}) {
  if (articulo?.productoId) return precioPara(productosPorId[articulo.productoId] || {}, 'minorista') || articulo.precio || 0;
  return articulo?.precio || 0;
}
/** Precio de venta de un artículo del despacho, con el descuento de oferta si tiene. */
export function precioArticulo(articulo, productosPorId = {}) {
  const base = precioBaseArticulo(articulo, productosPorId);
  const oferta = Math.min(70, Math.max(0, Math.round(Number(articulo?.oferta) || 0)));
  return oferta ? Math.round((base * (100 - oferta)) / 100) : base;
}

// ---------- Vencimientos (reventa) ----------
export const DIAS_AVISO_VENCE = 3;
const utc = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
/** Días que van de la fecha a a la fecha b (negativo si b es anterior). */
export const diasEntre = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
/** Día de la semana de una fecha 'AAAA-MM-DD' (0 = domingo). */
export const diaSemana = (iso) => new Date(utc(iso)).getUTCDay();
export const DIAS_SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
/** Estado de vencimiento de un artículo con stock: null, 'ok', 'pronto' o 'vencido'. */
export function vencimiento(articulo, hoyISO) {
  if (!articulo?.vence || !esFecha(articulo.vence) || !((articulo.stock || 0) > 0)) return null;
  const dias = diasEntre(hoyISO, articulo.vence);
  return { dias, estado: dias < 0 ? 'vencido' : dias <= DIAS_AVISO_VENCE ? 'pronto' : 'ok' };
}

// ---------- Mermas ----------
export const MOTIVOS_MERMA = ['No se vendió', 'Vencido', 'Roto o dañado', 'Otro'];
/**
 * Sugerencia de "extra para el local" a partir de la última semana:
 * lo que se horneó de más menos lo que sobró, promediado por día de producción.
 */
export function extraSugerido(ordenes, mermas, productoId, hoyISO, dias = 7) {
  const desde = sumarDias(hoyISO, -dias);
  const ops = ordenes.filter((o) => o.productoId === productoId && o.fecha >= desde && o.fecha <= hoyISO && o.estado === 'terminada' && o.extra > 0);
  const producido = ops.reduce((a, o) => a + o.extra, 0);
  const sobro = r3(mermas.filter((m) => m.productoId === productoId && m.dia >= desde && m.dia <= hoyISO).reduce((a, m) => a + m.cantidad, 0));
  if (!producido && !sobro) return null;
  const nDias = Math.max(1, new Set(ops.map((o) => o.fecha)).size);
  return { producido, sobro, sugerido: Math.max(0, Math.round((producido - sobro) / nDias)) };
}

// ---------- Caja del despacho ----------
/** Totales por forma de pago de un día: ventas no anuladas + reservas retiradas. */
export function resumenCaja(ventas, reservas = []) {
  const porPago = {};
  for (const v of ventas) if (!v.anulada) porPago[v.pago] = (porPago[v.pago] || 0) + (v.total || 0);
  for (const p of reservas) porPago[p.pago] = (porPago[p.pago] || 0) + (p.total || 0);
  const total = Object.values(porPago).reduce((a, b) => a + b, 0);
  return { porPago, efectivo: porPago.Efectivo || 0, total };
}

// ---------- Reparto ----------
/** Lo que el repartidor tiene que cobrar al entregar (nada si va a cuenta corriente o ya se transfirió). */
export const aCobrarEnEntrega = (p) => (['Cuenta corriente', 'Transferencia'].includes(p?.pago) ? 0 : Math.round(p?.total || 0));
/**
 * Cobros de pedidos entregados que entran a la caja del despacho:
 * reservas minoristas retiradas y lo que el repartidor cobró en la calle.
 * Devuelve [{ pago, total }] para usar con resumenCaja.
 */
export function cobrosDelDia(pedidos) {
  const out = [];
  for (const p of pedidos) {
    if (p.estado !== 'entregado') continue;
    if (p.cobrado != null) { if (p.cobrado > 0) out.push({ pago: p.pagoCobrado || p.pago, total: Math.round(p.cobrado) }); }
    else if (p.tipoCliente === 'minorista') out.push({ pago: p.pago, total: p.total || 0 });
  }
  return out;
}

// ---------- WhatsApp ----------
/**
 * Número de teléfono argentino en formato internacional para WhatsApp (549 + área + número).
 * Acepta "381 15 4123456", "0381-4123456", "+54 9 381 4123456" o un número local de Tucumán.
 */
export function telefonoWa(tel, area = '381') {
  let d = String(tel || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('54')) d = d.slice(2);
  if (d.startsWith('9') && d.length === 11) d = d.slice(1);
  if (d.startsWith('0')) d = d.slice(1);
  if (d.length === 12) for (const k of [3, 2, 4]) if (d.slice(k, k + 2) === '15') { d = d.slice(0, k) + d.slice(k + 2); break; }
  if (d.length === 9 && d.startsWith('15')) d = area + d.slice(2);
  if (d.length === 7) d = area + d;
  return d.length === 10 ? `549${d}` : '';
}
export const linkWhatsApp = (tel, mensaje) => { const n = telefonoWa(tel); return n ? `https://wa.me/${n}?text=${encodeURIComponent(mensaje)}` : ''; };

// ---------- Promociones y cupones ----------
/** Una promoción o cupón está vigente para ese tipo de cliente y ese día. */
export const promoVigente = (pr, tipoCliente, hoyISO) => !!pr && pr.activo !== false
  && (!pr.para || pr.para === 'todos' || pr.para === tipoCliente) && (!pr.vence || !hoyISO || pr.vence >= hoyISO)
  && !(pr.usosMax > 0 && (pr.usos || 0) >= pr.usosMax);
/**
 * Aplica las promociones por cantidad (la mejor de cada línea) y después el cupón sobre lo que queda.
 * lineas: [{ productoId, cantidad, precio }] · promos: [{ tipo:'cantidad', productoId|null, minimo, pct }]
 * cupon: { codigo, pct, minimo (monto) } o null.
 */
export function aplicarPromos(lineas, promos = [], tipoCliente = 'mayorista', cupon = null, hoyISO = '') {
  const porCantidad = promos.filter((p) => p.tipo === 'cantidad' && promoVigente(p, tipoCliente, hoyISO));
  let subtotal = 0; let descLineas = 0;
  const out = lineas.map((l) => {
    const sub = Math.round(l.cantidad * l.precio);
    subtotal += sub;
    const mejor = porCantidad.filter((p) => (!p.productoId || p.productoId === l.productoId) && l.cantidad >= (p.minimo || 1))
      .sort((a, b) => b.pct - a.pct)[0];
    if (!mejor) return { ...l };
    const descuento = Math.round((sub * mejor.pct) / 100);
    descLineas += descuento;
    return { ...l, promo: mejor.nombre || `${mejor.pct}% desde ${mejor.minimo}`, descuento };
  });
  let descCupon = 0; let motivoCupon = '';
  if (cupon) {
    const base = subtotal - descLineas;
    if (!promoVigente(cupon, tipoCliente, hoyISO)) motivoCupon = 'El cupón no está vigente.';
    else if (base < (cupon.minimo || 0)) motivoCupon = `El cupón es para compras desde $${Math.round(cupon.minimo).toLocaleString('es-AR')}.`;
    else descCupon = Math.round((base * cupon.pct) / 100);
  }
  const descuento = descLineas + descCupon;
  return { lineas: out, subtotal, descLineas, descCupon, descuento, total: subtotal - descuento, cuponOk: !!cupon && !motivoCupon, motivoCupon };
}
/** Código de cupón normalizado: mayúsculas, solo letras y números. */
export const codigoCupon = (c) => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
/** Promos por cantidad vigentes para un producto, de menor a mayor cantidad mínima (para el catálogo). */
export const promosDe = (productoId, promos, tipoCliente, hoyISO) => promos
  .filter((p) => p.tipo === 'cantidad' && (!p.productoId || p.productoId === productoId) && promoVigente(p, tipoCliente, hoyISO))
  .sort((a, b) => a.minimo - b.minimo);

/** Días 'AAAA-MM-DD' desde hasta hasta, inclusive. */
export function rangoDias(desde, hasta) { const out = []; for (let d = desde; d <= hasta; d = sumarDias(d, 1)) out.push(d); return out; }

// ---------- Cuenta corriente (mayoristas) ----------
export const PLAZO_CC = 15;
/** Estado de la cuenta de un cliente: 'al-dia', 'debe' o 'vencida' (deuda más vieja que el plazo). */
export function estadoCuenta(cliente, hoyISO) {
  const saldo = Math.round(cliente?.saldo || 0);
  const plazo = cliente?.plazoDias || PLAZO_CC;
  if (saldo <= 0) return { saldo, dias: 0, plazo, estado: 'al-dia' };
  const dias = cliente.deudaDesde && esFecha(cliente.deudaDesde) ? diasEntre(cliente.deudaDesde, hoyISO) : 0;
  return { saldo, dias, plazo, estado: dias > plazo ? 'vencida' : 'debe' };
}

// ---------- Costos ----------
/** Costo de una unidad de producto según su receta y el costo de cada insumo. */
export function costoProducto(producto, insumosPorId) {
  let total = 0; let completo = true;
  for (const [iid, q] of Object.entries(producto?.receta || {})) {
    const c = Number(insumosPorId[iid]?.costo);
    if (c > 0) total += q * c; else completo = false;
  }
  return { costo: Math.round(total), completo };
}
export const margen = (precio, costo) => ({ monto: Math.round((precio || 0) - costo), pct: precio > 0 ? Math.round(((precio - costo) / precio) * 100) : 0 });
/** Cantidad válida según la unidad: enteros para "u", hasta 3 decimales para "kg". */
export function cantidadValida(n, unidad) {
  const x = Number(n);
  if (!(x > 0) || x > 10000) return 0;
  return unidad === 'kg' ? Math.round(x * 1000) / 1000 : Math.floor(x);
}
/** Los pedidos minoristas se arman con lo del despacho; no entran en la planificación. */
export const vaAProduccion = (pedido) => pedido.tipoCliente !== 'minorista';

export const r3 = (n) => Math.round(n * 1000) / 1000;

/** Fecha de hoy (más un desplazamiento en días) en Argentina, como 'AAAA-MM-DD'. */
export function fechaAR(offsetDias = 0) {
  const base = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  return offsetDias ? sumarDias(base, offsetDias) : base;
}

export function sumarDias(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export const esFecha = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Suma las cantidades pedidas por producto: { productoId: cantidad } */
export function totalesPorProducto(pedidos) {
  const t = {};
  for (const p of pedidos) for (const it of p.items || []) {
    t[it.productoId] = (t[it.productoId] || 0) + it.cantidad;
  }
  return t;
}

/**
 * "Explosión" de la lista de materiales: multiplica cada cantidad de producto
 * por su receta y devuelve { insumoId: cantidadNecesaria }.
 */
export function explotar(cantidades, productosPorId) {
  const nec = {};
  for (const [pid, q] of Object.entries(cantidades)) {
    if (!q) continue;
    const receta = productosPorId[pid]?.receta || {};
    for (const [iid, x] of Object.entries(receta)) nec[iid] = r3((nec[iid] || 0) + q * x);
  }
  return nec;
}

/** Insumos comprometidos por órdenes de producción que todavía no se terminaron. */
export function reservado(ordenes) {
  const r = {};
  for (const o of ordenes) {
    if (o.estado === 'terminada') continue;
    for (const [iid, q] of Object.entries(o.insumos || {})) r[iid] = r3((r[iid] || 0) + q);
  }
  return r;
}

/** Cantidad de cada insumo en compras autorizadas que todavía no llegaron. */
export function enCamino(compras) {
  const r = {};
  for (const c of compras) if (c.estado === 'autorizada') r[c.insumoId] = r3((r[c.insumoId] || 0) + c.cantidad);
  return r;
}

/**
 * Proyección de stock y alertas de compra.
 * proyectado = stock − reservado − (pedidos confirmados sin planificar) + compras en camino
 * Hay alerta cuando el proyectado queda por debajo del stock de seguridad.
 */
export function proyeccion({ insumos, ordenes, pedidos, compras, productosPorId }) {
  const res = reservado(ordenes);
  const pend = explotar(totalesPorProducto(pedidos.filter((p) => p.estado === 'confirmado' && vaAProduccion(p))), productosPorId);
  const cam = enCamino(compras);
  return insumos.map((i) => {
    const proyectado = r3(i.stock - (res[i.id] || 0) - (pend[i.id] || 0) + (cam[i.id] || 0));
    const pack = i.pack || 1;
    const sugerido = Math.max(pack, Math.ceil((i.seguridad * 1.5 - proyectado) / pack) * pack);
    return {
      ...i,
      reservado: res[i.id] || 0,
      disponible: r3(i.stock - (res[i.id] || 0)),
      pendiente: pend[i.id] || 0,
      enCamino: cam[i.id] || 0,
      proyectado,
      alerta: proyectado < i.seguridad,
      sugerido,
    };
  });
}

/** Compara lo necesario contra lo disponible y devuelve los faltantes. */
export function faltantes(necesario, insumosPorId, reservas) {
  const out = [];
  for (const [iid, q] of Object.entries(necesario)) {
    const i = insumosPorId[iid];
    const disp = r3((i?.stock || 0) - (reservas[iid] || 0));
    if (q > disp + 1e-9) out.push({ insumoId: iid, nombre: i?.nombre || iid, unidad: i?.unidad || '', falta: r3(q - disp) });
  }
  return out;
}

// ---------- Resumen diario automático (para el gerente) ----------
const $ = (n) => '$' + Math.round(n || 0).toLocaleString('es-AR');
const fechaLarga = (iso) => iso.split('-').reverse().join('/');

/**
 * Arma el resumen del día con los datos ya leídos de la base.
 * dia: 'AAAA-MM-DD'; manana: día siguiente.
 * ventas: ventas del despacho del día; entregados: pedidos con entregadoDia = dia;
 * paraManana: pedidos con entrega = manana; cierre: cierres/{dia} o null;
 * mermas: mermas del día; clientes: todos; insumos: resultado de proyeccion();
 * articulos: artículos del despacho.
 */
export function armarResumen({ dia, manana, ventas = [], entregados = [], paraManana = [], cierre = null, mermas = [], clientes = [], insumos = [], articulos = [] }) {
  const validas = ventas.filter((v) => !v.anulada);
  const caja = resumenCaja(validas, cobrosDelDia(entregados));
  const mayoristas = entregados.filter((p) => p.tipoCliente !== 'minorista');
  const activos = paraManana.filter((p) => !['cancelado'].includes(p.estado) && p.tipoCliente !== 'minorista');
  const sinConfirmar = activos.filter((p) => p.estado === 'pendiente').length;
  const vencidas = clientes
    .map((c) => ({ nombre: c.nombre, ...estadoCuenta(c, dia) }))
    .filter((c) => c.estado === 'vencida')
    .sort((a, b) => b.saldo - a.saldo);
  const comprar = insumos.filter((i) => i.alerta).map((i) => ({ nombre: i.nombre, unidad: i.unidad, proyectado: i.proyectado, seguridad: i.seguridad, sugerido: i.sugerido }));
  const despachoBajo = articulos.filter((a) => a.activo !== false && (a.minimo || 0) > 0 && (a.stock || 0) < a.minimo).map((a) => ({ nombre: a.nombre, stock: a.stock || 0, minimo: a.minimo }));
  return {
    dia,
    ventas: { cantidad: validas.length, total: caja.total, porPago: caja.porPago },
    entregas: { cantidad: mayoristas.length, total: mayoristas.reduce((s, p) => s + (p.total || 0), 0) },
    manana: { fecha: manana, cantidad: activos.length, total: activos.reduce((s, p) => s + (p.total || 0), 0), sinConfirmar },
    cierre: cierre ? { diferencia: cierre.diferencia || 0, cerradoPor: cierre.cerradoPor || '' } : null,
    mermas: { cantidad: mermas.length, valor: mermas.reduce((s, m) => s + (m.valor || 0), 0) },
    deudaVencida: { cantidad: vencidas.length, total: vencidas.reduce((s, c) => s + c.saldo, 0), clientes: vencidas.slice(0, 5) },
    comprar,
    despachoBajo,
  };
}

/** Texto del resumen para Telegram (HTML simple: <b>, <i>). */
export function textoResumen(r) { return textoComando(r, '/resumen'); }

export const COMANDOS_BOT = {
  '/resumen': 'Resumen completo del día',
  '/ventas': 'Ventas, cobros, cierre de caja y mermas de hoy',
  '/manana': 'Pedidos para mañana',
  '/comprar': 'Insumos que hay que comprar',
  '/deudas': 'Clientes con deuda vencida',
  '/ayuda': 'Lista de comandos',
};

/** Normaliza lo que escribió el usuario en Telegram ("/Mañana@ElSolBot" → "/manana"). */
export function normalizarComando(t) {
  const c = String(t || '').trim().split(/\s+/)[0].split('@')[0].toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (c === '/start') return '/ayuda';
  return COMANDOS_BOT[c] ? c : '/ayuda';
}

/** Arma la respuesta del bot para un comando con el resumen del día. */
export function textoComando(r, comando = '/resumen') {
  const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const cmd = normalizarComando(comando);
  if (cmd === '/ayuda') {
    return ['<b>☀️ Bot de El Sol</b>', 'Escribí uno de estos comandos:', '',
      ...Object.entries(COMANDOS_BOT).map(([k, v]) => `${k} — ${v}`)].join('\n');
  }
  const ventas = () => {
    const L = [`<b>Ventas y cobros:</b> ${$(r.ventas.total)} (${r.ventas.cantidad} ${r.ventas.cantidad === 1 ? 'venta' : 'ventas'} en el despacho)`];
    const pagos = Object.entries(r.ventas.porPago).filter(([, v]) => v > 0).map(([k, v]) => `${k} ${$(v)}`);
    if (pagos.length) L.push(`   ${pagos.join(' · ')}`);
    L.push(`<b>Pedidos mayoristas entregados:</b> ${r.entregas.cantidad} (${$(r.entregas.total)})`);
    L.push(r.cierre
      ? `<b>Cierre de caja:</b> ${r.cierre.diferencia === 0 ? 'sin diferencias ✅' : `${r.cierre.diferencia > 0 ? 'sobran' : 'faltan'} ${$(Math.abs(r.cierre.diferencia))} ⚠️`}`
      : '<b>Cierre de caja:</b> todavía no se hizo ⚠️');
    L.push(`<b>Mermas:</b> ${r.mermas.cantidad ? `${r.mermas.cantidad} ${r.mermas.cantidad === 1 ? 'baja' : 'bajas'} por ${$(r.mermas.valor)}` : 'ninguna'}`);
    return L;
  };
  const manana = () => [`<b>Para mañana (${fechaLarga(r.manana.fecha)}):</b> ${r.manana.cantidad} ${r.manana.cantidad === 1 ? 'pedido' : 'pedidos'} por ${$(r.manana.total)}${r.manana.sinConfirmar ? ` · <b>${r.manana.sinConfirmar} sin confirmar</b>` : ''}`];
  const comprar = () => {
    if (!r.comprar.length) return ['<b>🛒 Insumos:</b> todos sobre el stock de seguridad ✅'];
    const L = [`<b>🛒 Comprar (${r.comprar.length}):</b>`];
    for (const i of r.comprar.slice(0, 8)) L.push(`   • ${esc(i.nombre)}: quedan ${i.proyectado} ${esc(i.unidad)}, mínimo ${i.seguridad}. Sugerido ${i.sugerido} ${esc(i.unidad)}`);
    if (r.despachoBajo.length) L.push(`<b>Despacho por reponer:</b> ${r.despachoBajo.slice(0, 6).map((a) => esc(a.nombre)).join(', ')}`);
    return L;
  };
  const deudas = () => {
    if (!r.deudaVencida.cantidad) return ['<b>💳 Cuentas corrientes:</b> sin deuda vencida ✅'];
    const L = [`<b>💳 Deuda vencida:</b> ${r.deudaVencida.cantidad} ${r.deudaVencida.cantidad === 1 ? 'cliente' : 'clientes'} por ${$(r.deudaVencida.total)}`];
    for (const c of r.deudaVencida.clientes) L.push(`   • ${esc(c.nombre)}: ${$(c.saldo)} (${c.dias} días)`);
    return L;
  };
  const partes = { '/ventas': [ventas], '/manana': [manana], '/comprar': [comprar], '/deudas': [deudas], '/resumen': [ventas, manana, comprar, deudas] }[cmd];
  const L = [`<b>☀️ El Sol · ${COMANDOS_BOT[cmd]} · ${fechaLarga(r.dia)}</b>`];
  for (const f of partes) { L.push(''); L.push(...f()); }
  L.push('', '<i>Datos en tiempo real del sistema El Sol.</i>');
  return L.join('\n');
}

// ---------- Indicadores (KPI) ----------
// Los seis indicadores de monitoreo del trabajo de Gestión de Procesos de Negocio.
// meta: null = meta a definir; { op, valor } = meta fija.
export const INDICADORES = [
  { id: 'ciclo', nombre: 'Tiempo de ciclo del pedido', proceso: 'Pedidos', formula: 'Hora de entrega − hora de recepción (promedio)', unidad: 'h', meta: null },
  { id: 'aTiempo', nombre: 'Pedidos completos y a tiempo', proceso: 'Pedidos', formula: 'Completos y en el día ÷ entregados × 100', unidad: '%', meta: { op: '>=', valor: 95 } },
  { id: 'cobranza', nombre: 'Cobranza vencida', proceso: 'Pedidos', formula: 'Saldo fuera de plazo ÷ saldo total × 100', unidad: '%', meta: null },
  { id: 'paradas', nombre: 'Paradas por falta de insumos', proceso: 'Compras', formula: 'Órdenes que no se pudieron generar por falta de insumos, por mes', unidad: '', meta: { op: '<=', valor: 0 } },
  { id: 'merma', nombre: 'Merma de producto', proceso: 'Venta en el local', formula: 'Unidades de merma ÷ unidades producidas para el local × 100', unidad: '%', meta: { op: '<=', valor: 5 } },
  { id: 'cierres', nombre: 'Cierres de caja con diferencia', proceso: 'Venta en el local', formula: 'Cierres con diferencia ÷ cierres × 100', unidad: '%', meta: null },
];

/** Las paradas se registran desde que existe el registro (diciembre de 2026); antes no hay dato. */
export const PARADAS_DESDE = '2026-12';

/** true si cumple la meta, false si no, null si no hay meta o no hay dato. */
export function cumpleMeta(indicador, valor) {
  if (!indicador?.meta || valor == null) return null;
  return indicador.meta.op === '>=' ? valor >= indicador.meta.valor : valor <= indicador.meta.valor;
}

/** Los últimos n meses ('AAAA-MM') terminando en mesISO, del más viejo al más nuevo. */
export function mesesHasta(mesISO, n = 6) {
  let [y, m] = mesISO.split('-').map(Number);
  const out = [];
  for (let k = 0; k < n; k++) { out.unshift(`${y}-${String(m).padStart(2, '0')}`); m -= 1; if (m === 0) { m = 12; y -= 1; } }
  return out;
}

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const nro = (n) => Number(n).toLocaleString('es-AR', { maximumFractionDigits: 1 });
/** Una duración en horas para mostrar: "8,3 h" o, si es menos de una hora, "25 min". */
export const textoHoras = (h) => (h < 1 ? `${Math.round(h * 60)} min` : `${nro(Math.round(h * 10) / 10)} h`);
/** El cálculo con los números del mes, por ejemplo "17 ÷ 108 × 100 = 15,7 %". */
const cuenta = (a, b, v) => (v == null ? null : `${a} ÷ ${b} × 100 = ${nro(v)} %`);

/**
 * Calcula los indicadores de un mes ('AAAA-MM') con los datos ya leídos.
 * pedidos: con entregadoDia, entrega, tipoCliente, intentos y, si existen, creadoMs y entregadoMs (milisegundos);
 * mermas: { dia, productoId, cantidad }; ordenes: { fecha, extra }; cierres: { dia, diferencia }; paradas: { dia }.
 */
export function indicadoresMes(mes, { pedidos = [], mermas = [], ordenes = [], cierres = [], paradas = [] }, mesDeParadas = mes) {
  // mes puede ser 'AAAA-MM' o un día 'AAAA-MM-DD' (para los gráficos día por día).
  const enMes = (dia) => typeof dia === 'string' && dia.slice(0, mes.length) === mes;
  const entregados = pedidos.filter((p) => p.tipoCliente !== 'minorista' && enMes(p.entregadoDia));
  const bien = entregados.filter((p) => p.entregadoDia <= p.entrega && !(p.intentos || []).length);
  const conHora = entregados.filter((p) => p.creadoMs > 0 && p.entregadoMs > p.creadoMs);
  const horas = conHora.reduce((s, p) => s + (p.entregadoMs - p.creadoMs) / 36e5, 0);
  const merma = r3(mermas.filter((m) => m.productoId && enMes(m.dia)).reduce((s, m) => s + (m.cantidad || 0), 0));
  const producido = ordenes.filter((o) => enMes(o.fecha)).reduce((s, o) => s + (o.extra || 0), 0);
  const cs = cierres.filter((c) => enMes(c.dia));
  const conDif = cs.filter((c) => Math.round(c.diferencia || 0) !== 0);
  const ciclo = conHora.length ? Math.round((horas / conHora.length) * 100) / 100 : null;
  const aTiempo = pct(bien.length, entregados.length); const vMerma = pct(merma, producido); const vCierres = pct(conDif.length, cs.length);
  const nParadas = paradas.filter((p) => enMes(p.dia)).length;
  return {
    mes,
    ciclo: { valor: ciclo, calculo: ciclo == null ? null : `${textoHoras(horas)} ÷ ${conHora.length} ${conHora.length === 1 ? 'pedido' : 'pedidos'} = ${textoHoras(ciclo)}`, base: conHora.length, detalle: conHora.length ? `${conHora.length} ${conHora.length === 1 ? 'pedido' : 'pedidos'} con hora de recepción y de entrega` : 'ningún pedido con hora de recepción y de entrega' },
    aTiempo: { valor: aTiempo, calculo: cuenta(bien.length, entregados.length, aTiempo), base: entregados.length, detalle: entregados.length ? `${bien.length} de ${entregados.length} pedidos mayoristas entregados` : 'no hubo entregas mayoristas en el mes' },
    paradas: mesDeParadas < PARADAS_DESDE
      ? { valor: null, calculo: null, base: null, detalle: 'se registran desde diciembre de 2026' }
      : { valor: nParadas, calculo: `${nParadas} ${nParadas === 1 ? 'parada registrada' : 'paradas registradas'} en el mes`, base: null, detalle: 'veces que no se pudo generar la producción' },
    merma: { valor: vMerma, calculo: cuenta(nro(merma), producido, vMerma), base: producido, detalle: producido ? `${merma} de ${producido} unidades producidas para el local` : 'no hubo producción para el local en el mes' },
    cierres: { valor: vCierres, calculo: cuenta(conDif.length, cs.length, vCierres), base: cs.length, detalle: cs.length ? `${conDif.length} de ${cs.length} cierres de caja` : 'no hubo cierres de caja en el mes' },
  };
}

/**
 * Valores día por día de un mes, para los gráficos (hasta hoyISO si es el mes en curso).
 * cierre: diferencia de caja del día en pesos (null si no hubo cierre).
 */
export function indicadoresDias(mes, datos, hoyISO = '9999-12-31') {
  const [y, m] = mes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const out = [];
  for (let d = 1; d <= ultimo; d++) {
    const dia = `${mes}-${String(d).padStart(2, '0')}`;
    if (dia > hoyISO) break;
    const r = indicadoresMes(dia, datos, dia.slice(0, 7));
    const c = (datos.cierres || []).find((x) => x.dia === dia);
    out.push({ dia, ciclo: r.ciclo.valor, aTiempo: r.aTiempo.valor, merma: r.merma.valor, paradas: r.paradas.valor, cierre: c ? Math.round(c.diferencia || 0) : null });
  }
  return out;
}

/** Cobranza vencida hoy: saldo de las cuentas vencidas sobre el saldo total a cobrar. */
export function cobranzaVencida(clientes, hoyISO) {
  const cuentas = clientes.map((c) => estadoCuenta(c, hoyISO)).filter((c) => c.saldo > 0);
  const total = cuentas.reduce((s, c) => s + c.saldo, 0);
  const vencido = cuentas.filter((c) => c.estado === 'vencida').reduce((s, c) => s + c.saldo, 0);
  const valor = pct(vencido, total) ?? 0;
  const porCliente = clientes.map((c) => ({ nombre: c.nombre || '', ...estadoCuenta(c, hoyISO) })).filter((c) => c.saldo > 0)
    .sort((a, b) => b.saldo - a.saldo).map(({ nombre, saldo, estado: e, dias }) => ({ nombre, saldo, vencida: e === 'vencida', dias }));
  return { valor, calculo: total ? `${$(vencido)} ÷ ${$(total)} × 100 = ${nro(valor)} %` : 'no hay saldos a cobrar: 0 %', base: total, vencido, porCliente, detalle: total ? `${$(vencido)} vencido de ${$(total)} a cobrar` : 'ningún saldo a cobrar' };
}
