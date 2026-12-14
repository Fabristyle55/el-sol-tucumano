// Resumen diario del gerente.
// - n8n lo pide cuando alguien le escribe al bot de Telegram (/resumen, /ventas, /manana,
//   /comprar, /deudas), con la clave N8N_RESUMEN_KEY en el encabezado x-api-key, y
//   responde por Telegram. Ver docs/n8n/bot-telegram.json.
// - El gerente puede verlo desde el panel (con su sesión).
import { timingSafeEqual } from 'node:crypto';
import { endpoint } from '../lib/servidor.mjs';
import { calcularResumen, respuestaBot } from '../lib/resumen-diario.mjs';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

function claveValida(dada) {
  const clave = process.env.N8N_RESUMEN_KEY || '';
  if (clave.length < 16 || !dada) return false;
  const a = Buffer.from(String(dada)); const b = Buffer.from(clave);
  return a.length === b.length && timingSafeEqual(a, b);
}

const delGerente = endpoint(['gerente'], async () => calcularResumen());

export default async (req) => {
  const dada = req.headers.get('x-api-key');
  if (dada == null) return delGerente(req);
  if (!claveValida(dada)) return json({ error: 'Clave inválida.' }, 401);
  try {
    const url = new URL(req.url);
    let comando = url.searchParams.get('comando');
    if (comando == null && req.method === 'POST') comando = (await req.json().catch(() => ({}))).comando;
    return json(await respuestaBot(String(comando ?? '/resumen').slice(0, 60)));
  } catch (e) {
    console.error(e);
    return json({ error: 'No se pudo armar el resumen.' }, 500);
  }
};
