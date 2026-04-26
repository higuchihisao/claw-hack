import 'dotenv/config';
import Anthropic from '@anthropic-ai/sdk';
import { parse } from 'csv-parse/sync';
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

if (!process.env.ANTHROPIC_API_KEY) {
  console.error('\n❌ Error: ANTHROPIC_API_KEY no está configurada.');
  console.error('Instrucciones para configurarla:');
  console.error('  export ANTHROPIC_API_KEY="sk-ant-..."');
  console.error('  o crea un archivo .env con: ANTHROPIC_API_KEY=sk-ant-...\n');
  process.exit(1);
}

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const SYSTEM_PROMPT = `Eres un especialista en ventas y re-engagement de clientes B2B en Perú.
Tu tarea es redactar mensajes de WhatsApp personalizados, cálidos y profesionales en español peruano.
Reglas estrictas:
- Máximo 5 líneas en total
- Saluda por nombre y menciona la empresa del cliente
- Haz referencia directa al producto o servicio que adquirió antes
- Ofrece algo concreto según la categoría del servicio
- Tono cercano pero profesional, como lo haría un ejecutivo de ventas peruano
- Cierra SIEMPRE con un call to action claro (ej: "¿Conversamos esta semana?", "Respóndeme aquí mismo")
- No uses emojis excesivos, máximo 1 o 2 por mensaje
- No escribas nada fuera del mensaje en sí (sin títulos, sin explicaciones)`;

const OFERTAS_POR_CATEGORIA = {
  'Marketing Digital': 'un descuento del 20% en su próxima campaña',
  'Software': 'un upgrade gratuito por 30 días sin compromiso',
  'Email Marketing': 'una auditoría gratuita de su lista de contactos',
  'SEO': 'una consultoría SEO gratuita de 30 minutos',
  'Branding': 'un refresh de sus materiales gráficos sin costo adicional',
};

export function leerClientes(rutaCSV = path.join(__dirname, 'clientes_demo.csv')) {
  const contenido = readFileSync(rutaCSV, 'utf-8');
  return parse(contenido, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });
}

export function clasificarCliente(cliente) {
  const dias = parseInt(cliente.dias_sin_comprar, 10);
  const monto = parseFloat(cliente.monto_ultimo_pedido);

  if (dias > 250) {
    return { segmento: 'EN RIESGO CRÍTICO', emoji: '🔴', prioridad: 1 };
  }
  if (dias > 150 && monto > 500) {
    return { segmento: 'CLIENTE VIP INACTIVO', emoji: '🟡', prioridad: 2 };
  }
  if (dias > 90) {
    return { segmento: 'REQUIERE SEGUIMIENTO', emoji: '🟠', prioridad: 3 };
  }
  return { segmento: 'ACTIVO RECIENTE', emoji: '🟢', prioridad: 4 };
}

export async function generarMensaje(cliente, clasificacion) {
  const oferta = OFERTAS_POR_CATEGORIA[cliente.categoria] ?? 'una propuesta especial exclusiva para usted';

  const response = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 300,
    system: [
      {
        type: 'text',
        text: SYSTEM_PROMPT,
        cache_control: { type: 'ephemeral' },
      },
    ],
    messages: [
      {
        role: 'user',
        content: `Genera el mensaje de WhatsApp para este cliente:

Nombre: ${cliente.nombre}
Empresa: ${cliente.empresa}
Último producto/servicio: ${cliente.ultimo_producto}
Categoría: ${cliente.categoria}
Monto del último pedido: S/ ${cliente.monto_ultimo_pedido}
Días sin comprar: ${cliente.dias_sin_comprar}
Segmento: ${clasificacion.segmento}
Oferta a mencionar: ${oferta}

Escribe únicamente el mensaje de WhatsApp, sin títulos ni explicaciones adicionales.`,
      },
    ],
  });

  return response.content[0].text.trim();
}

export async function procesarTodosLosClientes(rutaCSV) {
  const clientes = leerClientes(rutaCSV);
  const resultados = [];

  for (const cliente of clientes) {
    const clasificacion = clasificarCliente(cliente);
    const mensaje = await generarMensaje(cliente, clasificacion);
    resultados.push({
      id: cliente.id,
      nombre: cliente.nombre,
      empresa: cliente.empresa,
      email: cliente.email,
      dias_sin_comprar: parseInt(cliente.dias_sin_comprar, 10),
      monto_ultimo_pedido: parseFloat(cliente.monto_ultimo_pedido),
      categoria: cliente.categoria,
      segmento: clasificacion.segmento,
      emoji: clasificacion.emoji,
      prioridad: clasificacion.prioridad,
      mensaje_whatsapp: mensaje,
    });
  }

  return resultados.sort((a, b) => a.prioridad - b.prioridad);
}

async function main() {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('  AGENTE CRM — RE-ENGAGEMENT DE CLIENTES INACTIVOS');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  console.log('📂 Leyendo clientes desde clientes_demo.csv...');
  const clientes = leerClientes();
  console.log(`✅ ${clientes.length} clientes cargados.\n`);

  console.log('🤖 Generando mensajes con Claude...\n');
  const resultados = [];

  for (const cliente of clientes) {
    const clasificacion = clasificarCliente(cliente);
    process.stdout.write(
      `  ${clasificacion.emoji} Procesando: ${cliente.nombre} (${cliente.empresa}) — ${cliente.dias_sin_comprar} días inactivo... `
    );

    const mensaje = await generarMensaje(cliente, clasificacion);

    resultados.push({
      id: cliente.id,
      nombre: cliente.nombre,
      empresa: cliente.empresa,
      email: cliente.email,
      dias_sin_comprar: parseInt(cliente.dias_sin_comprar, 10),
      monto_ultimo_pedido: parseFloat(cliente.monto_ultimo_pedido),
      categoria: cliente.categoria,
      segmento: clasificacion.segmento,
      emoji: clasificacion.emoji,
      prioridad: clasificacion.prioridad,
      mensaje_whatsapp: mensaje,
    });

    console.log('✅');
  }

  const ordenados = resultados.sort((a, b) => a.prioridad - b.prioridad);

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('  MENSAJES GENERADOS (ordenados por prioridad)');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  for (const r of ordenados) {
    console.log(`${r.emoji} [${r.segmento}] — ${r.nombre} · ${r.empresa}`);
    console.log(`   📧 ${r.email} | 📦 ${r.categoria} | 💰 S/ ${r.monto_ultimo_pedido} | ⏱ ${r.dias_sin_comprar} días`);
    console.log(`\n   💬 Mensaje WhatsApp:\n`);
    console.log(r.mensaje_whatsapp.split('\n').map(l => `   ${l}`).join('\n'));
    console.log('\n' + '─'.repeat(55) + '\n');
  }

  const salidaJSON = path.join(__dirname, 'mensajes_generados.json');
  writeFileSync(salidaJSON, JSON.stringify(ordenados, null, 2), 'utf-8');
  console.log(`\n💾 Resultados guardados en: mensajes_generados.json`);
  console.log(`📊 Resumen: ${ordenados.filter(r => r.prioridad === 1).length} críticos, ${ordenados.filter(r => r.prioridad === 2).length} VIP inactivos, ${ordenados.filter(r => r.prioridad === 3).length} en seguimiento, ${ordenados.filter(r => r.prioridad === 4).length} activos recientes\n`);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  main().catch((err) => {
    console.error('\n❌ Error inesperado:', err.message);
    process.exit(1);
  });
}
