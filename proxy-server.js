import express from 'express';
import bodyParser from 'body-parser';
import cors from 'cors';
import { initializeMcpSession, confirmMcpSession, executeMcpQuery } from './src/aiko-source-client.js';

// --- Configuración del Servidor ---
const app = express();
app.use(cors());
app.use(bodyParser.json());

const PORT = process.env.PROXY_PORT || 4000;

const activeMcpSessions = new Map();

// ... (Endpoint /v1/models sin cambios) ...
app.get('/v1/models', (req, res) => {
  console.log('[Aiko-Proxy] Petición de verificación recibida en /v1/models');
  const aikoModels = {
    object: 'list',
    data: [
      { id: 'aiko-starloco-retro', object: 'model', created: Date.now(), owned_by: 'Servers private' },
      { id: 'aiko-starloco-fun', object: 'model', created: Date.now(), owned_by: 'aiko-assistant' },
      { id: 'aiko-core-client-retro', object: 'model', created: Date.now(), owned_by: 'aiko-assistant' },
      { id: 'aiko-bustemu-7', object: 'model', created: Date.now(), owned_by: 'aiko-assistant' },
      { id: 'aiko-emu-2.10', object: 'model', created: Date.now(), owned_by: 'aiko-assistant' },
      { id: 'aiko-emu-2.40', object: 'model', created: Date.now(), owned_by: 'aiko-assistant' },
      { id: 'aiko-emu-2.71', object: 'model', created: Date.now(), owned_by: 'aiko-assistant' },
    ],
  };
  res.json(aikoModels);
  console.log('[Aiko-Proxy] Lista de modelos de Aiko enviada con éxito.');
});


// ====================================================================
// Endpoint #2: Procesamiento de Chat con Gestión de Sesiones
// ====================================================================
app.post('/v1/chat/completions', async (req, res) => {
  const chatId = req.headers['x-openwebui-chat-id'];
  console.log(`[Aiko-Proxy] Petición de chat recibida. Chat ID: ${chatId || 'N/A'}`);

  try {
    const { messages, model } = req.body;
    // ... (lógica de selección de repo y sesión sin cambios) ...
    const userMessage = messages?.slice(-1)[0]?.content;
    if (!userMessage) throw new Error('No se encontró mensaje de usuario.');

    let repoName;
    if (model.includes('starloco') || model.includes('core-client')) {
      repoName = 'StarLoco/StarLoco-Game';
    } else if (model.includes('bustemu') || model.includes('emu')) {
      repoName = 'Bustemu/Bustemu';
    } else {
      return res.status(400).json({ error: { message: `Modelo desconocido: ${model}` } });
    }
    console.log(`[Aiko-Proxy] Modelo: ${model} -> Repositorio: ${repoName}`);

    let mcpSessionId = activeMcpSessions.get(chatId);

    if (!mcpSessionId) {
      console.log(`[Aiko-Proxy] Creando nueva sesión para Chat ID: ${chatId}`);
      mcpSessionId = await initializeMcpSession();
      await confirmMcpSession(mcpSessionId);
      activeMcpSessions.set(chatId, mcpSessionId);
      console.log(`[Aiko-Proxy] Nueva sesión MCP ${mcpSessionId.substring(0, 8)}... asociada.`);
    } else {
      console.log(`[Aiko-Proxy] Reutilizando sesión MCP ${mcpSessionId.substring(0, 8)}... para Chat ID: ${chatId}`);
    }

    const toolResponse = await executeMcpQuery(mcpSessionId, repoName, userMessage);
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    
    // ... (lógica de parseo del stream sin cambios) ...
    let dataBuffer = '', fullResponseOutput = '';
    // ... loop for await ...
    for await (const chunk of toolResponse.body) {
      dataBuffer += chunk.toString();
      while (dataBuffer.includes('\n\n')) {
        const eventEndIndex = dataBuffer.indexOf('\n\n');
        const eventString = dataBuffer.substring(0, eventEndIndex);
        dataBuffer = dataBuffer.substring(eventEndIndex + 2);
        
        let eventType = 'message'; let eventData = '';
        const lines = eventString.split('\n');
        for (const line of lines) {
          if (line.startsWith('event: ')) eventType = line.substring(7).trim();
          else if (line.startsWith('data: ')) eventData += line.substring(5).trim();
        }

        if (eventType === 'message' && eventData) {
          try {
            const parsedData = JSON.parse(eventData);
            if (parsedData.jsonrpc === '2.0' && parsedData.result?.content) {
              fullResponseOutput = parsedData.result.content[0].text;
              console.log('[Aiko-Proxy] Análisis extraído con éxito.');
              break;
            }
          } catch (e) {}
        }
      }
      if (fullResponseOutput) break;
    }

    if (!fullResponseOutput) throw new Error('No se pudo extraer una respuesta válida del stream del servidor.');

    // --- LÓGICA DE PARSEO Y FORMATEO VALIDADA ---
    console.log('[Aiko-Proxy] Iniciando procesamiento de respuesta estructurada...');
    let processedResponse = '';
    try {
        const jsonBlockRegex = /```json\s*([\s\S]*?)\s*```/;
        const match = fullResponseOutput.match(jsonBlockRegex);
        if (match && match[1]) {
            const jsonString = match[1];
            const data = JSON.parse(jsonString);
            if (data.follow_ups && Array.isArray(data.follow_ups)) {
                const title = "Aquí tienes algunas sugerencias de seguimiento basadas en tu consulta:\n\n";
                const followUpsList = data.follow_ups.map(item => `- ${item}`).join('\n');
                processedResponse = title + followUpsList;
                console.log('[Aiko-Proxy] Respuesta formateada como lista Markdown.');
            } else { throw new Error("El JSON no contiene un array 'follow_ups' válido."); }
        } else { throw new Error("No se encontró un bloque de código JSON en la respuesta."); }
    } catch (error) {
        console.warn(`[Aiko-Proxy] [WARN] Fallo en el procesamiento de JSON: ${error.message}. Se usará una limpieza básica.`);
        const delimiter = 'Wiki pages you might want to explore:';
        const delimiterIndex = fullResponseOutput.indexOf(delimiter);
        processedResponse = (delimiterIndex !== -1) ? fullResponseOutput.substring(0, delimiterIndex).trim() : fullResponseOutput;
    }

    // --- MODIFICACIÓN CLAVE: Se añade el objeto para tareas de background ---
    const payload = {
      id: `chatcmpl-aiko-${Date.now()}`,
      object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000),
      model: model,
      choices: [{ delta: { role: 'assistant', content: processedResponse }, index: 0 }],
      // CRUCIAL: Informamos a Open WebUI que debe manejar tareas de fondo para este chat.
      background_tasks: {
        title_generation: true,
        tags_generation: true, // Incluimos las demás por completitud, como sugería tu investigación.
        follow_up_generation: true
      }
    };
    
    const donePayload = {
      id: `chatcmpl-aiko-${Date.now()}`,
      object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000),
      model: model,
      choices: [{ delta: {}, finish_reason: 'stop', index: 0 }]
    };

    res.write(`data: ${JSON.stringify(payload)}\n\n`);
    res.write(`data: ${JSON.stringify(donePayload)}\n\n`);
    res.write(`data: [DONE]\n\n`);
    res.end();
    console.log('[Aiko-Proxy] Respuesta final, formateada y con señal de background_tasks enviada a la UI.');

  } catch (err) {
    console.error(`[Aiko-Proxy] Error en Chat ID ${chatId}:`, err.message);
    if (chatId) activeMcpSessions.delete(chatId);
    res.status(500).json({ error: { message: err.message } });
  }
});

// --- Iniciamos el Servidor ---
app.listen(PORT, () => {
  console.log(`🚀 Aiko Proxy/Session Manager listo y escuchando en http://localhost:${PORT}`);
});