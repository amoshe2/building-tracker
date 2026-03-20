import express from "express";
import cors from "cors";
import multer from "multer";
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createWorker } from "tesseract.js";
import { translate } from "@vitalets/google-translate-api";

type WordItem = {
  english: string;
  hebrew: string;
  streak: number;
  mastered: boolean;
};

type SessionData = {
  id: string;
  words: WordItem[];
  skippedWords: string[];
};

const app = express();
const upload = multer({ dest: "uploads/" });
const sessions = new Map<string, SessionData>();
const translationCache = new Map<string, string>();
const MASTER_STREAK = 3;
const frontendDistCandidates = [
  path.resolve(process.cwd(), "frontend/dist"),
  path.resolve(process.cwd(), "../frontend/dist"),
  path.resolve(__dirname, "../../frontend/dist")
];
const fallbackDictionary: Record<string, string> = {
  apple: "תפוח",
  banana: "בננה",
  orange: "תפוז",
  grape: "ענב",
  strawberry: "תות",
  water: "מים",
  milk: "חלב",
  bread: "לחם",
  cheese: "גבינה",
  egg: "ביצה",
  cat: "חתול",
  dog: "כלב",
  bird: "ציפור",
  fish: "דג",
  house: "בית",
  home: "בית",
  school: "בית ספר",
  book: "ספר",
  pen: "עט",
  table: "שולחן",
  chair: "כיסא",
  car: "מכונית",
  bus: "אוטובוס",
  train: "רכבת",
  road: "כביש",
  sun: "שמש",
  moon: "ירח",
  star: "כוכב",
  sky: "שמיים",
  tree: "עץ",
  flower: "פרח",
  day: "יום",
  night: "לילה",
  boy: "ילד",
  girl: "ילדה",
  mother: "אמא",
  father: "אבא",
  friend: "חבר",
  hello: "שלום",
  thanks: "תודה",
  yes: "כן",
  no: "לא",
  good: "טוב",
  bad: "רע",
  big: "גדול",
  small: "קטן",
  red: "אדום",
  blue: "כחול",
  green: "ירוק",
  yellow: "צהוב",
  white: "לבן",
  black: "שחור",
  one: "אחד",
  two: "שניים",
  three: "שלוש",
  four: "ארבע",
  five: "חמש"
};

app.use(cors());
app.use(express.json({ limit: "5mb" }));

function extractEnglishWords(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z]+(?:'[a-z]+)*/g) ?? [];
  const unique = Array.from(new Set(matches));
  return unique.filter((word) => word.length > 1);
}

function extractWordListFromFileText(text: string): string[] {
  const parts = text
    .split(/[\r\n,;\t]+/)
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);

  const strictEnglishWords = parts.filter((part) => /^[a-z]+(?:'[a-z]+)?$/.test(part) && part.length > 1);
  return Array.from(new Set(strictEnglishWords));
}

function hasHebrewLetters(text: string): boolean {
  return /[\u0590-\u05FF]/.test(text);
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => reject(new Error("Translation timeout")), ms);
    promise
      .then((result) => {
        clearTimeout(timeoutId);
        resolve(result);
      })
      .catch((error) => {
        clearTimeout(timeoutId);
        reject(error);
      });
  });
}

async function translateToHebrew(word: string): Promise<string | null> {
  const cached = translationCache.get(word);
  if (cached) {
    return cached;
  }

  const fromDictionary = fallbackDictionary[word.toLowerCase()];
  if (fromDictionary) {
    translationCache.set(word, fromDictionary);
    return fromDictionary;
  }

  try {
    const rawResult = await withTimeout(translate(word, { from: "en", to: "he" }), 6000);
    const result = rawResult as { text?: string };
    const translated = String(result.text ?? "").trim();
    if (!translated || translated.toLowerCase() === word.toLowerCase()) {
      return null;
    }
    if (!hasHebrewLetters(translated)) {
      return null;
    }
    translationCache.set(word, translated);
    return translated;
  } catch {
    return null;
  }
}

async function translateWordsBatch(words: string[]): Promise<Map<string, string>> {
  const resultMap = new Map<string, string>();

  const uncachedWords = words.filter((word) => {
    const cached = translationCache.get(word);
    if (cached) {
      resultMap.set(word, cached);
      return false;
    }
    return true;
  });

  if (uncachedWords.length === 0) {
    return resultMap;
  }

  try {
    const combinedInput = uncachedWords.join("\n");
    const rawBatchResult = await withTimeout(translate(combinedInput, { from: "en", to: "he" }), 8000);
    const batchResult = rawBatchResult as { text?: string };
    const lines = String(batchResult.text ?? "")
      .split(/\r?\n/)
      .map((line: string) => line.trim())
      .filter((line: string) => line.length > 0);

    if (lines.length === uncachedWords.length) {
      for (let index = 0; index < uncachedWords.length; index += 1) {
        const english = uncachedWords[index];
        const hebrew = lines[index];
        if (hasHebrewLetters(hebrew) && hebrew.toLowerCase() !== english.toLowerCase()) {
          resultMap.set(english, hebrew);
          translationCache.set(english, hebrew);
        }
      }
    }
  } catch {
    // Fallback below
  }

  const unresolvedWords = uncachedWords.filter((word) => !resultMap.has(word));
  if (unresolvedWords.length > 0) {
    const fallbackResults = await Promise.all(
      unresolvedWords.map(async (word) => ({
        word,
        hebrew: await translateToHebrew(word)
      }))
    );

    for (const item of fallbackResults) {
      if (item.hebrew) {
        resultMap.set(item.word, item.hebrew);
      }
    }
  }

  return resultMap;
}

async function buildSessionFromText(rawText: string): Promise<SessionData> {
  const englishWords = extractEnglishWords(rawText);
  return buildSessionFromWords(englishWords);
}

async function buildSessionFromWords(englishWords: string[]): Promise<SessionData> {
  const translatedMap = await translateWordsBatch(englishWords);

  const translated: WordItem[] = englishWords
    .filter((english) => translatedMap.has(english))
    .map((english) => ({
      english,
      hebrew: translatedMap.get(english) as string,
      streak: 0,
      mastered: false
    }));

  const skippedWords = englishWords.filter((english) => !translatedMap.has(english));

  if (translated.length === 0) {
    throw new Error(`No words could be translated to Hebrew. Failed words: ${skippedWords.slice(0, 10).join(", ")}`);
  }

  const session: SessionData = {
    id: randomUUID(),
    words: translated,
    skippedWords
  };

  sessions.set(session.id, session);
  return session;
}

async function textFromImage(filePath: string): Promise<string> {
  const worker = await createWorker("eng");
  const {
    data: { text }
  } = await worker.recognize(filePath);
  await worker.terminate();
  return text;
}

function getPracticeWords(words: WordItem[], limit: number): WordItem[] {
  const active = words.filter((word) => !word.mastered);
  const sorted = active.sort((a, b) => a.streak - b.streak || a.english.localeCompare(b.english));
  return sorted.slice(0, limit);
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/import/text", async (req, res) => {
  const text = String(req.body?.text ?? "");
  if (!text.trim()) {
    res.status(400).json({ error: "Text is required" });
    return;
  }

  const words = extractWordListFromFileText(text);
  if (words.length === 0) {
    res.status(400).json({ error: "No valid English words were found in the input" });
    return;
  }

  try {
    const session = await buildSessionFromWords(words);
    res.json(session);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to translate words. Please try different words.";
    res.status(400).json({ error: message });
  }
});

app.post("/api/import/file", upload.single("file"), async (req, res) => {
  const uploaded = req.file;
  if (!uploaded) {
    res.status(400).json({ error: "File is required" });
    return;
  }

  const ext = path.extname(uploaded.originalname).toLowerCase();
  const isImage = [".png", ".jpg", ".jpeg", ".webp", ".bmp"].includes(ext) || uploaded.mimetype.startsWith("image/");

  try {
    const words = isImage
      ? extractEnglishWords(await textFromImage(uploaded.path))
      : extractWordListFromFileText(await fs.readFile(uploaded.path, "utf8"));

    if (words.length === 0) {
      res.status(400).json({ error: "No valid English words were found in the uploaded file" });
      return;
    }

    try {
      const session = await buildSessionFromWords(words);
      res.json(session);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to translate words. Please try another file or image.";
      res.status(400).json({ error: message });
    }
  } finally {
    await fs.unlink(uploaded.path).catch(() => undefined);
  }
});

app.get("/api/session/:id", (req, res) => {
  const session = sessions.get(req.params.id);
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  res.json(session);
});

app.get("/api/session/:id/practice", (req, res) => {
  const session = sessions.get(req.params.id);
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  const limit = Number(req.query.limit ?? 8);
  const words = getPracticeWords(session.words, Number.isFinite(limit) ? limit : 8);
  res.json({ words, remaining: session.words.filter((word) => !word.mastered).length });
});

app.post("/api/session/:id/answer", (req, res) => {
  const session = sessions.get(req.params.id);
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  const english = String(req.body?.english ?? "").toLowerCase();
  const correct = Boolean(req.body?.correct);

  const word = session.words.find((item) => item.english === english);
  if (!word) {
    res.status(404).json({ error: "Word not found" });
    return;
  }

  if (correct) {
    word.streak += 1;
    if (word.streak >= MASTER_STREAK) {
      word.mastered = true;
    }
  } else {
    word.streak = 0;
    word.mastered = false;
  }

  res.json({ word, remaining: session.words.filter((item) => !item.mastered).length });
});

const PORT = Number(process.env.PORT ?? 3001);

async function start() {
  let frontendDistPath: string | null = null;

  for (const candidate of frontendDistCandidates) {
    const exists = await fs
      .access(candidate)
      .then(() => true)
      .catch(() => false);
    if (exists) {
      frontendDistPath = candidate;
      break;
    }
  }

  if (frontendDistPath) {
    app.use(express.static(frontendDistPath));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/")) {
        next();
        return;
      }
      res.sendFile(path.join(frontendDistPath, "index.html"));
    });
  }

  app.listen(PORT, () => {
    console.log(`Backend running on http://localhost:${PORT}`);
  });
}

start().catch((error) => {
  console.error("Failed to start server", error);
  process.exit(1);
});
