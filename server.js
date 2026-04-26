import 'dotenv/config';
import express from 'express';
import { leerClientes, clasificarCliente, generarMensaje, procesarTodosLosClientes } from './agente_reengagement.js';

if (!process.env.ANTHROPIC_API_KEY) {
  console.error('\n❌ Error: ANTHROPIC_API_KEY no está configurada.');
  console.error('  export ANTHROPIC_API_KEY="sk-ant-..."\n');
  process.exit(1);
}

const app = express();
app.use(express.json());

const VERSION = '1.0.0';
const INICIO = new Date().toISOString();

app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    servicio: 'Agente CRM Re-Engagement',
    version: VERSION,
    inicio: INICIO,
    uptime_segundos: Math.floor(process.uptime()),
    rutas: {
      'GET /': 'Health check',
      'POST /re-engage': 'Procesa todos los clientes del CSV',
      'POST /re-engage-one': 'Procesa un cliente individual (body JSON)',
    },
  });
});

app.post('/re-engage', async (req, res) => {
  try {
    console.log(`[${new Date().toISOString()}] POST /re-engage — procesando todos los clientes`);
    const resultados = await procesarTodosLosClientes();
    res.json({
      ok: true,
      total: resultados.length,
      timestamp: new Date().toISOString(),
      clientes: resultados,
    });
  } catch (err) {
    console.error('Error en /re-engage:', err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/re-engage-one', async (req, res) => {
  const cliente = req.body;

  const camposRequeridos = [
    'nombre', 'empresa', 'email',
    'ultimo_producto', 'categoria',
    'monto_ultimo_pedido', 'dias_sin_comprar',
  ];

  const faltantes = camposRequeridos.filter((c) => !(c in cliente));
  if (faltantes.length > 0) {
    return res.status(400).json({
      ok: false,
      error: `Campos requeridos faltantes: ${faltantes.join(', ')}`,
      campos_requeridos: camposRequeridos,
    });
  }

  try {
    console.log(`[${new Date().toISOString()}] POST /re-engage-one — cliente: ${cliente.nombre} (${cliente.empresa})`);
    const clasificacion = clasificarCliente(cliente);
    const mensaje = await generarMensaje(cliente, clasificacion);

    res.json({
      ok: true,
      timestamp: new Date().toISOString(),
      cliente: {
        nombre: cliente.nombre,
        empresa: cliente.empresa,
        email: cliente.email,
        categoria: cliente.categoria,
        dias_sin_comprar: parseInt(cliente.dias_sin_comprar, 10),
        monto_ultimo_pedido: parseFloat(cliente.monto_ultimo_pedido),
        segmento: clasificacion.segmento,
        emoji: clasificacion.emoji,
        mensaje_whatsapp: mensaje,
      },
    });
  } catch (err) {
    console.error('Error en /re-engage-one:', err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

const PORT = process.env.PORT ?? 3000;
app.listen(PORT, () => {
  console.log(`\n🚀 Agente CRM corriendo en http://localhost:${PORT}`);
  console.log(`   GET  http://localhost:${PORT}/          → Health check`);
  console.log(`   POST http://localhost:${PORT}/re-engage     → Procesa todos los clientes`);
  console.log(`   POST http://localhost:${PORT}/re-engage-one → Procesa un cliente individual\n`);
});
