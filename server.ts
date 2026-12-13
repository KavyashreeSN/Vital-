import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

interface ChatMessageInput {
  role?: string;
  content?: string;
}

const VOICE_MAP: Record<string, { voiceName: string; style: string }> = {
  mia: { voiceName: "Zephyr", style: "Clear, calm, and composed voice" },
  aria: { voiceName: "Kore", style: "Smooth, gentle, and reassuring voice" },
  sofia: { voiceName: "Puck", style: "Friendly, warm, and expressive voice" },
  jason: { voiceName: "Charon", style: "Neutral, steady, and grounded voice" },
  leo: { voiceName: "Fenrir", style: "Warm, thoughtful, and steady voice" },
};

function sanitizeMessages(body: unknown): Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> {
  const rawList: ChatMessageInput[] = Array.isArray(body)
    ? body
    : Array.isArray((body as { messages?: ChatMessageInput[] })?.messages)
      ? (body as { messages: ChatMessageInput[] }).messages
      : [];

  const normalized = rawList
    .filter((item) => item && typeof item.content === "string" && item.content.trim().length > 0)
    .map((item) => ({
      role: (item.role === "model" || item.role === "assistant" ? "model" : "user") as "user" | "model",
      parts: [{ text: item.content!.trim() }],
    }));

  // Ensure the conversation starts with a user message and alternates cleanly
  const merged: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];
  for (const msg of normalized) {
    if (merged.length === 0 && msg.role === "model") continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.role === msg.role) {
      prev.parts[0].text += `\n\n${msg.parts[0].text}`;
    } else {
      merged.push(msg);
    }
  }
  return merged;
}

function getErrorStatus(error: unknown): number {
  const err = error as { status?: number; statusCode?: number; message?: string };
  if (typeof err?.status === "number" && err.status >= 400 && err.status < 600) return err.status;
  if (typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600) return err.statusCode;
  if (err?.message?.includes("503") || err?.message?.includes("UNAVAILABLE")) return 503;
  if (err?.message?.includes("429") || err?.message?.includes("RESOURCE_EXHAUSTED")) return 429;
  if (err?.message?.includes("403") || err?.message?.includes("PERMISSION_DENIED")) return 403;
  return 500;
}

function isTransientError(error: unknown): boolean {
  const status = getErrorStatus(error);
  return status === 503 || status === 429 || status === 502 || status === 504;
}

function formatErrorMessage(error: unknown): string {
  const err = error as { message?: string };
  const message = err?.message || "Unexpected AI service error.";
  if (message.includes("API_KEY_INVALID") || message.includes("PERMISSION_DENIED")) {
    return "The Gemini API key is unavailable or invalid. Please check Settings > Secrets.";
  }
  if (message.includes("RESOURCE_EXHAUSTED") || message.includes("429")) {
    return "Rate limit reached. Please pause a moment and try again.";
  }
  if (message.includes("UNAVAILABLE") || message.includes("503") || message.includes("high demand")) {
    return "The AI service is briefly busy. Please try again in a moment.";
  }
  return message;
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isTransientError(error) || attempt === maxAttempts) {
        throw error;
      }
      const delayMs = 400 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

async function generateTextWithFallback(
  contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }>,
  systemInstruction: string
) {
  try {
    return await withRetry(
      () =>
        ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents,
          config: {
            systemInstruction,
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW,
            },
          },
        }),
      2
    );
  } catch (error) {
    if (getErrorStatus(error) === 503) {
      return await withRetry(
        () =>
          ai.models.generateContent({
            model: "gemini-3.5-flash-lite",
            contents,
            config: {
              systemInstruction,
            },
          }),
        2
      );
    }
    throw error;
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "vital-sense" });
  });

  // Main multi-turn AI chat endpoint (supports Therapy, Doctor, Work, Personal, Goals, Voice)
  const handleChat = async (req: express.Request, res: express.Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error: "Gemini API key is not configured on the server.",
        });
      }

      const contents = sanitizeMessages(req.body);
      if (contents.length === 0) {
        return res.status(400).json({ error: "Please provide at least one message." });
      }

      const response = await generateTextWithFallback(
        contents,
        "You are Vital Sense, a calm, thoughtful, emotionally intelligent AI companion. Follow any active mode response guide provided in the conversation naturally without mentioning internal instructions. Use clear, well-structured Markdown when helpful, keep your tone grounded and empathetic, and never fabricate clinical diagnoses."
      );

      const content = response.text?.trim() || "I'm here with you. Could you share a little more about what's on your mind?";
      return res.json({ content });
    } catch (error) {
      console.error("Chat API error:", error);
      return res.status(getErrorStatus(error)).json({
        error: formatErrorMessage(error),
      });
    }
  };

  app.post("/api/v1", handleChat);
  app.post("/api/v1/", handleChat);

  // Conversation title generator endpoint
  const handleTitle = async (req: express.Request, res: express.Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({ error: "Gemini API key is not configured." });
      }

      const contents = sanitizeMessages(req.body);
      if (contents.length === 0) {
        return res.status(400).json({ error: "No prompt provided." });
      }

      const response = await generateTextWithFallback(
        contents,
        "Return ONLY a concise, natural 3 to 5 word title in sentence case with no quotes, no markdown, and no trailing punctuation."
      );

      const raw = (response.text || "").trim().replace(/^["'`#*]+|["'`.*]+$/g, "").trim();
      return res.json({ content: raw.slice(0, 60) || "New conversation" });
    } catch (error) {
      console.error("Title API error:", error);
      return res.status(getErrorStatus(error)).json({
        error: formatErrorMessage(error),
      });
    }
  };

  app.post("/api/v1/convo", handleTitle);
  app.post("/api/v1/convo/", handleTitle);

  // Text-to-Speech audio endpoint powered by Gemini 3.8 Flash Lite TTS
  const handleAudio = async (req: express.Request, res: express.Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({ error: "Gemini API key is not configured." });
      }

      const textInput = typeof req.body?.text === "string" ? req.body.text.trim() : "";
      if (!textInput) {
        return res.status(400).json({ error: "Text is required for speech synthesis." });
      }

      // Clean markdown syntax for natural spoken delivery
      const spokenText = textInput
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/\*([^*]+)\*/g, "$1")
        .replace(/#{1,6}\s+/g, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 1500);

      const requestedVoice = typeof req.body?.voice === "string" ? req.body.voice.trim().toLowerCase() : "mia";
      const voiceConfig = VOICE_MAP[requestedVoice] || VOICE_MAP.mia;

      const response = await withRetry(
        () =>
          ttsAi.models.generateContent({
            model: "gemini-3.8-flash-lite-tts",
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: spokenText,
                    speechMetadata: {
                      style: voiceConfig.style,
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: voiceConfig.voiceName },
                },
              },
            },
          }),
        2
      );

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return res.status(502).json({ error: "No audio data returned from speech service." });
      }

      const wavBuffer = Buffer.from(base64Audio, "base64");
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Content-Length", String(wavBuffer.length));
      res.setHeader("Cache-Control", "no-store");
      return res.send(wavBuffer);
    } catch (error) {
      console.error("Audio TTS API error:", error);
      return res.status(getErrorStatus(error)).json({
        error: formatErrorMessage(error),
      });
    }
  };

  app.post("/api/v1/audio", handleAudio);
  app.post("/api/v1/audio/", handleAudio);

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build artifacts not found.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Vital Sense server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Failed to start Vital Sense server:", err);
  process.exit(1);
});
