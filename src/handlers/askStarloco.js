// src/openai-client.js (solo esta función)
import OpenAI from "openai";

if (!process.env.OPENAI_API_KEY || !process.env.MCP_SERVER_URL) {
  throw new Error(
    "Falta OPENAI_API_KEY o MCP_SERVER_URL en tu .env"
  );
}

const api = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export function askStarloco(pregunta, opts = {}) {
  return api.responses.create({
    model: opts.model ?? "gpt-4.1",
    input: pregunta,
    stream: true,
    temperature: opts.temperature ?? 0.3,
    max_output_tokens: opts.max_output_tokens ?? 400,
    tools: [
      {
        type: "mcp",
        server_label: "starloco",
        server_url: process.env.MCP_SERVER_URL,
        require_approval: "never",
        allowed_tools: ["ask_question"]
      }
    ]
  });
}
