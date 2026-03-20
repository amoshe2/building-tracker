import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";

type WordItem = {
  english: string;
  hebrew: string;
  streak: number;
  mastered: boolean;
};

type SessionData = {
  id: string;
  words: WordItem[];
  skippedWords?: string[];
};

type PracticeResponse = {
  words: WordItem[];
  remaining: number;
};

type FeedbackTone = "neutral" | "success" | "error";
type GameMode = "typing" | "choices" | "alien" | "fruits" | "sentence";
type QuestionDirection = "en-to-he" | "he-to-en";
type DirectionMode = "both" | QuestionDirection;
type UploadStage = "idle" | "uploading" | "translating" | "loading-practice" | "ready" | "failed";
type SessionTab = "game" | "words";
type DifficultyLevel = "easy" | "medium" | "hard";

const difficultyConfig: Record<
  DifficultyLevel,
  { label: string; roundSeconds: number; pointsCorrect: number; pointsWrong: number; startLives: number }
> = {
  easy: { label: "קל", roundSeconds: 14, pointsCorrect: 8, pointsWrong: 2, startLives: 6 },
  medium: { label: "בינוני", roundSeconds: 10, pointsCorrect: 10, pointsWrong: 3, startLives: 5 },
  hard: { label: "קשה", roundSeconds: 6, pointsCorrect: 14, pointsWrong: 4, startLives: 4 }
};

const emojiByWord: Record<string, string> = {
  apple: "🍎",
  banana: "🍌",
  cat: "🐱",
  dog: "🐶",
  house: "🏠",
  water: "💧",
  book: "📘",
  school: "🏫",
  sun: "☀️",
  moon: "🌙",
  car: "🚗",
  tree: "🌳"
};

const fruitEmojis = ["🍎", "🍊", "🍓", "🍇", "🍒", "🍑"];
const englishSentenceTemplates = [
  "Today we practice ___ together.",
  "Please write ___ in your notebook.",
  "We say ___ in class every day.",
  "I can remember ___ very quickly."
];
const hebrewSentenceTemplates = [
  "היום אנחנו מתרגלים ___ ביחד.",
  "בבקשה כתבו ___ במחברת.",
  "אנחנו אומרים ___ בכיתה כל יום.",
  "אני מצליח לזכור ___ מהר."
];

function getWordEmoji(english: string): string {
  return emojiByWord[english.toLowerCase()] ?? "✨";
}

function getStableIndex(text: string, count: number): number {
  if (count <= 0) return 0;
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  }
  return hash % count;
}

function normalizeEnglish(value: string): string {
  return value.toLowerCase().trim().replace(/\s+/g, " ");
}

function normalizeHebrew(value: string): string {
  return value
    .trim()
    .replace(/[\u0591-\u05C7]/g, "")
    .replace(/["'׳״.,!?;:()\-]/g, "")
    .replace(/\s+/g, " ");
}

function buildHint(answer: string, direction: QuestionDirection, emoji: string): string {
  const cleaned = answer.trim();
  if (!cleaned) return `${emoji} אין רמז זמין`;

  if (direction === "en-to-he") {
    const visible = cleaned.length <= 2 ? cleaned : `${cleaned[0]}${"•".repeat(Math.max(cleaned.length - 2, 1))}${cleaned[cleaned.length - 1]}`;
    return `${emoji} רמז: מתחיל ב-${cleaned[0]} ומסתיים ב-${cleaned[cleaned.length - 1]} (${cleaned.length} תווים) — ${visible}`;
  }

  const visible = cleaned.length <= 2 ? cleaned : `${cleaned[0]}${"_".repeat(Math.max(cleaned.length - 2, 1))}${cleaned[cleaned.length - 1]}`;
  return `${emoji} רמז: המילה באנגלית באורך ${cleaned.length} אותיות — ${visible}`;
}

function playHitSound() {
  try {
    const context = new window.AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(740, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(980, context.currentTime + 0.08);

    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.16, context.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.14);

    oscillator.connect(gain);
    gain.connect(context.destination);

    oscillator.start(context.currentTime);
    oscillator.stop(context.currentTime + 0.16);
    oscillator.onended = () => {
      context.close().catch(() => undefined);
    };
  } catch {
    // ignore audio errors
  }
}

async function readApiError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error ?? `Request failed (${response.status})`;
  } catch {
    return `Request failed (${response.status})`;
  }
}

export function App() {
  const [file, setFile] = useState<File | null>(null);
  const [session, setSession] = useState<SessionData | null>(null);
  const [practiceWords, setPracticeWords] = useState<WordItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [guess, setGuess] = useState("");
  const [feedback, setFeedback] = useState("");
  const [feedbackTone, setFeedbackTone] = useState<FeedbackTone>("neutral");
  const [gameMode, setGameMode] = useState<GameMode>("typing");
  const [directionMode, setDirectionMode] = useState<DirectionMode>("both");
  const [questionDirection, setQuestionDirection] = useState<QuestionDirection>("en-to-he");
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [uploadStage, setUploadStage] = useState<UploadStage>("idle");
  const [stageMessage, setStageMessage] = useState("ממתין להעלאת קובץ");
  const [appError, setAppError] = useState("");
  const [importWarning, setImportWarning] = useState("");
  const [points, setPoints] = useState(0);
  const [activeTab, setActiveTab] = useState<SessionTab>("game");
  const [topScore, setTopScore] = useState(0);
  const [hintText, setHintText] = useState("");
  const [difficulty, setDifficulty] = useState<DifficultyLevel>("medium");
  const [lives, setLives] = useState(difficultyConfig.medium.startLives);
  const [fireStreak, setFireStreak] = useState(0);
  const [feedbackKey, setFeedbackKey] = useState(0);
  const [alienTarget, setAlienTarget] = useState<string | null>(null);
  const [alienHit, setAlienHit] = useState<boolean | null>(null);
  const [fruitTarget, setFruitTarget] = useState<string | null>(null);
  const [fruitHit, setFruitHit] = useState<boolean | null>(null);
  const [fruitTimeLeft, setFruitTimeLeft] = useState(difficultyConfig.medium.roundSeconds);
  const fruitTimeoutHandledRef = useRef(false);
  const filePickerRef = useRef<HTMLInputElement | null>(null);
  const cameraPickerRef = useRef<HTMLInputElement | null>(null);
  const difficultySettings = difficultyConfig[difficulty];

  useEffect(() => {
    try {
      const storedTopScore = Number(localStorage.getItem("ewg.topScore") ?? "0");
      setTopScore(Number.isFinite(storedTopScore) ? storedTopScore : 0);
    } catch {
      setTopScore(0);
    }
  }, []);

  useEffect(() => {
    if (points <= topScore) return;
    setTopScore(points);
    try {
      localStorage.setItem("ewg.topScore", String(points));
    } catch {
      // ignore storage errors
    }
  }, [points, topScore]);

  const currentWord = useMemo(() => practiceWords[currentIndex] ?? null, [practiceWords, currentIndex]);

  useEffect(() => {
    if (!currentWord) return;
    if (directionMode === "both") {
      setQuestionDirection(Math.random() > 0.5 ? "en-to-he" : "he-to-en");
      return;
    }
    setQuestionDirection(directionMode);
  }, [currentWord, directionMode]);

  useEffect(() => {
    setHintText("");
    setAlienTarget(null);
    setAlienHit(null);
    setFruitTarget(null);
    setFruitHit(null);
    setFruitTimeLeft(difficultySettings.roundSeconds);
    fruitTimeoutHandledRef.current = false;
  }, [currentWord, questionDirection, gameMode, difficultySettings.roundSeconds]);

  useEffect(() => {
    const shouldRunFruitTimer =
      activeTab === "game" &&
      gameMode === "fruits" &&
      Boolean(currentWord) &&
      lives > 0 &&
      remaining > 0 &&
      !fruitTarget &&
      fruitTimeLeft > 0;

    if (!shouldRunFruitTimer) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setFruitTimeLeft((value) => Math.max(0, value - 1));
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [activeTab, gameMode, currentWord, lives, remaining, fruitTarget, fruitTimeLeft]);

  useEffect(() => {
    if (fruitTimeLeft > 0) {
      fruitTimeoutHandledRef.current = false;
      return;
    }

    const shouldHandleTimeout =
      activeTab === "game" && gameMode === "fruits" && Boolean(currentWord) && lives > 0 && remaining > 0 && !fruitTarget;

    if (!shouldHandleTimeout || fruitTimeoutHandledRef.current || !currentWord) {
      return;
    }

    const timeoutExpectedAnswer = questionDirection === "en-to-he" ? currentWord.hebrew : currentWord.english;

    fruitTimeoutHandledRef.current = true;

    async function handleTimeOut() {
      setFeedback("נגמר הזמן! נסיון אחד ירד ⏱️");
      setFeedbackTone("error");
      setFeedbackKey((current) => current + 1);
      await submitResult(currentWord.english, timeoutExpectedAnswer, false);
      setFruitTimeLeft(difficultySettings.roundSeconds);
    }

    handleTimeOut().catch(() => undefined);
  }, [fruitTimeLeft, activeTab, gameMode, currentWord, lives, remaining, fruitTarget, questionDirection]);

  const expectedAnswer = currentWord
    ? questionDirection === "en-to-he"
      ? currentWord.hebrew
      : currentWord.english
    : "";

  const promptWord = currentWord
    ? questionDirection === "en-to-he"
      ? currentWord.english
      : currentWord.hebrew
    : "";

  const questionLabel = questionDirection === "en-to-he" ? "תרגם לעברית" : "תרגם לאנגלית";

  const sentencePrompt = useMemo(() => {
    if (!currentWord) return "";

    if (questionDirection === "en-to-he") {
      const index = getStableIndex(`${currentWord.english}-he`, hebrewSentenceTemplates.length);
      return hebrewSentenceTemplates[index];
    }

    const index = getStableIndex(`${currentWord.english}-en`, englishSentenceTemplates.length);
    return englishSentenceTemplates[index];
  }, [currentWord, questionDirection]);

  const choiceOptions = useMemo(() => {
    if (!session || !currentWord) return [];

    const distractors = Array.from(
      new Set(
        session.words
          .filter((word: WordItem) => word.english !== currentWord.english)
          .map((word: WordItem) => (questionDirection === "en-to-he" ? word.hebrew : word.english))
      )
    );

    for (let index = distractors.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [distractors[index], distractors[swapIndex]] = [distractors[swapIndex], distractors[index]];
    }

    const baseOptions = [expectedAnswer, ...distractors.slice(0, 3)];

    for (let index = baseOptions.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [baseOptions[index], baseOptions[swapIndex]] = [baseOptions[swapIndex], baseOptions[index]];
    }

    return Array.from(new Set(baseOptions)).slice(0, 4);
  }, [session, currentWord, questionDirection, expectedAnswer]);

  async function importFile(e: FormEvent) {
    e.preventDefault();
    if (!file) return;

    try {
      setBusy(true);
      setAppError("");
      setImportWarning("");
      setFeedback("");
      setFeedbackTone("neutral");
      setUploadStage("uploading");
      setStageMessage("מעלה קובץ...");

      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/import/file", {
        method: "POST",
        body: formData
      });

      if (!response.ok) {
        const errorMessage = await readApiError(response);
        throw new Error(`העלאה/תרגום נכשלו: ${errorMessage}`);
      }

      setUploadStage("translating");
      setStageMessage("מתרגם מילים לעברית...");

      const data = (await response.json()) as SessionData;
      setSession(data);
      setPoints(0);
      setLives(5);
      setFireStreak(0);
      setActiveTab("game");

      if (data.skippedWords && data.skippedWords.length > 0) {
        setImportWarning(
          `תורגמו ${data.words.length} מילים. דולגו ${data.skippedWords.length}: ${data.skippedWords.slice(0, 8).join(", ")}`
        );
      }

      setUploadStage("loading-practice");
      setStageMessage("מכין משחק תרגול...");
      await loadPractice(data.id);

      setUploadStage("ready");
      setStageMessage("מוכן! אפשר להתחיל לשחק 🎉");
    } catch (error) {
      const message = error instanceof Error ? error.message : "שגיאה לא צפויה בתהליך העלאה";
      setUploadStage("failed");
      setStageMessage("נכשל");
      setAppError(message);
    } finally {
      setBusy(false);
    }
  }

  async function loadPractice(id: string) {
    const response = await fetch(`/api/session/${id}/practice?limit=12`);
    if (!response.ok) {
      const errorMessage = await readApiError(response);
      throw new Error(`Practice load failed: ${errorMessage}`);
    }

    const data = (await response.json()) as PracticeResponse;
    setPracticeWords(data.words);
    setCurrentIndex(0);
    setRemaining(data.remaining);
    setGuess("");
    setFeedback("");
    setFeedbackTone("neutral");
  }

  async function submitResult(english: string, expected: string, isCorrect: boolean) {
    if (!session) return;
    try {
      const response = await fetch(`/api/session/${session.id}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ english, correct: isCorrect })
      });

      if (!response.ok) {
        const errorMessage = await readApiError(response);
        throw new Error(`Answer check failed: ${errorMessage}`);
      }

      const data = (await response.json()) as { remaining: number };
      setRemaining(data.remaining);
      setFeedback(isCorrect ? "כל הכבוד! תשובה נכונה 🎉" : `עדיין לא נכון. התשובה: ${expected}`);
      setFeedbackTone(isCorrect ? "success" : "error");
      setFeedbackKey((current) => current + 1);
      setPoints((current) =>
        isCorrect ? current + difficultySettings.pointsCorrect : Math.max(0, current - difficultySettings.pointsWrong)
      );
      setFireStreak((current) => (isCorrect ? current + 1 : 0));
      setLives((current) => (isCorrect ? current : Math.max(0, current - 1)));

      const nextIndex = currentIndex + 1;
      if (nextIndex >= practiceWords.length) {
        await loadPractice(session.id);
        return;
      }

      setCurrentIndex(nextIndex);
    } catch (error) {
      const message = error instanceof Error ? error.message : "שגיאה לא צפויה בבדיקת תשובה";
      setFeedback(message);
      setFeedbackTone("error");
      setFeedbackKey((current) => current + 1);
    }
  }

  async function submitTypingAnswer(e: FormEvent) {
    e.preventDefault();
    if (!currentWord) return;
    if (lives <= 0) {
      setFeedback("נגמרו הניסיונות. לחצו על איפוס ניסיונות כדי להמשיך.");
      setFeedbackTone("error");
      setFeedbackKey((current) => current + 1);
      return;
    }

    const normalizedGuess = questionDirection === "en-to-he" ? normalizeHebrew(guess) : normalizeEnglish(guess);
    const normalizedExpected =
      questionDirection === "en-to-he" ? normalizeHebrew(expectedAnswer) : normalizeEnglish(expectedAnswer);

    const isCorrect = normalizedGuess.length > 0 && normalizedGuess === normalizedExpected;
    setGuess("");
    await submitResult(currentWord.english, expectedAnswer, isCorrect);
  }

  async function submitChoiceAnswer(option: string) {
    if (!currentWord) return;
    if (lives <= 0) {
      setFeedback("נגמרו הניסיונות. לחצו על איפוס ניסיונות כדי להמשיך.");
      setFeedbackTone("error");
      setFeedbackKey((current) => current + 1);
      return;
    }
    const isCorrect = option === expectedAnswer;
    await submitResult(currentWord.english, expectedAnswer, isCorrect);
  }

  async function submitAlienAnswer(option: string) {
    if (!currentWord || alienTarget) return;
    if (lives <= 0) {
      setFeedback("נגמרו הניסיונות. לחצו על איפוס ניסיונות כדי להמשיך.");
      setFeedbackTone("error");
      setFeedbackKey((current) => current + 1);
      return;
    }

    const isCorrect = option === expectedAnswer;
    setAlienTarget(option);
    setAlienHit(isCorrect);
    if (isCorrect) {
      playHitSound();
    }

    await new Promise((resolve) => setTimeout(resolve, 360));
    await submitResult(currentWord.english, expectedAnswer, isCorrect);

    setTimeout(() => {
      setAlienTarget(null);
      setAlienHit(null);
    }, 350);
  }

  async function submitFruitAnswer(option: string) {
    if (!currentWord || fruitTarget) return;
    if (lives <= 0) {
      setFeedback("נגמרו הניסיונות. לחצו על איפוס ניסיונות כדי להמשיך.");
      setFeedbackTone("error");
      setFeedbackKey((current) => current + 1);
      return;
    }

    const isCorrect = option === expectedAnswer;
    setFruitTarget(option);
    setFruitHit(isCorrect);
    if (isCorrect) {
      playHitSound();
    }

    await new Promise((resolve) => setTimeout(resolve, 420));
    await submitResult(currentWord.english, expectedAnswer, isCorrect);
    setFruitTimeLeft(difficultySettings.roundSeconds);

    setTimeout(() => {
      setFruitTarget(null);
      setFruitHit(null);
    }, 280);
  }

  function resetLives() {
    setLives(difficultySettings.startLives);
    setFireStreak(0);
    setFeedback("הניסיונות אופסו. אפשר להמשיך 💪");
    setFeedbackTone("neutral");
    setFeedbackKey((current) => current + 1);
  }

  function applyDifficulty(level: DifficultyLevel) {
    setDifficulty(level);
    const settings = difficultyConfig[level];
    setLives(settings.startLives);
    setFruitTimeLeft(settings.roundSeconds);
    setFireStreak(0);
    setFeedback(`רמת קושי עודכנה: ${settings.label}`);
    setFeedbackTone("neutral");
    setFeedbackKey((current) => current + 1);
  }

  function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    setFile(e.target.files?.[0] ?? null);
  }

  function openFilePicker() {
    filePickerRef.current?.click();
  }

  function openCameraPicker() {
    cameraPickerRef.current?.click();
  }

  const totalWords = session?.words.length ?? 0;
  const masteredCount = totalWords - remaining;
  const progressPercent = totalWords > 0 ? Math.round((masteredCount / totalWords) * 100) : 0;

  function onGiveHint() {
    if (!currentWord) return;
    const emoji = getWordEmoji(currentWord.english);
    setHintText(buildHint(expectedAnswer, questionDirection, emoji));
  }

  return (
    <main className="container" dir="rtl">
      <section className="hero">
        <div>
          <p className="heroBadge">לומדים דרך משחק 🚀</p>
          <h1>לימוד אנגלית ↔ עברית בסגנון משחקי</h1>
          <p>מעלים מילים, מתרגמים במהירות ומתקדמים שלב אחרי שלב עם נקודות ושיא אישי.</p>
        </div>
        <div className="mascotRow" aria-hidden="true">
          <span>🦉</span>
          <span>⭐</span>
          <span>🏆</span>
        </div>
      </section>

      <section className="card">
        <h2>1) העלאת מילים 📷</h2>
        <p className={`stageBadge stage-${uploadStage}`}>שלב: {stageMessage}</p>
        {appError && <p className="feedback feedback-error">{appError}</p>}
        {importWarning && <p className="feedback feedback-neutral">{importWarning}</p>}
        <form onSubmit={importFile} className="stack">
          <p>
            בחרו מקור: צילום עכשיו או תמונה שכבר צולמה (וגם קובץ טקסט נתמך)
          </p>
          <div className="modeSwitch" role="group" aria-label="בחירת מקור קובץ">
            <button type="button" className="modeButton" onClick={openCameraPicker}>
              צלם עכשיו 📷
            </button>
            <button type="button" className="modeButton" onClick={openFilePicker}>
              בחר תמונה קיימת / קובץ 🖼️📄
            </button>
          </div>

          <input
            ref={cameraPickerRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={onFileChange}
            style={{ display: "none" }}
          />
          <input
            ref={filePickerRef}
            type="file"
            accept=".txt,.csv,image/*"
            onChange={onFileChange}
            style={{ display: "none" }}
          />

          <label>
            קובץ שנבחר
            <input
              type="text"
              value={file?.name ?? "עדיין לא נבחר קובץ"}
              readOnly
            />
          </label>
          <button type="submit" disabled={busy || !file}>
            {busy ? "מעבד..." : "העלה ותרגם"}
          </button>
        </form>
      </section>

      {session && (
        <section className="card practiceCard">
          <h2>2) משחק תרגול 🎮</h2>
          <div className="modeSwitch" role="tablist" aria-label="Session tabs">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "game"}
              className={activeTab === "game" ? "modeButton active" : "modeButton"}
              onClick={() => setActiveTab("game")}
            >
              משחק
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "words"}
              className={activeTab === "words" ? "modeButton active" : "modeButton"}
              onClick={() => setActiveTab("words")}
            >
              מילים בסשן
            </button>
          </div>

          <div className="statsRow">
            <p className="pill">רמה: {difficultySettings.label}</p>
            <p className="pill">נקודות: {points}</p>
            <p className="pill">שיא אישי: {topScore}</p>
            <p className="pill">🔥 רצף: {fireStreak}</p>
            <p className="pill">❤️ ניסיונות: {lives}</p>
            <p className="pill">סה"כ: {totalWords}</p>
            <p className="pill">נשלטו: {masteredCount}</p>
            <p className="pill">נותרו: {remaining}</p>
          </div>

          {fireStreak > 0 && <p className="streakFire">🔥 רצף חם! {fireStreak} ברצף</p>}

          {lives === 0 && (
            <div className="feedback feedback-error">
              <p>נגמרו הניסיונות לסשן הזה.</p>
              <button type="button" className="hintButton" onClick={resetLives}>
                איפוס ניסיונות
              </button>
            </div>
          )}

          {activeTab === "game" ? (
            <>
          <div className="modeSwitch" role="group" aria-label="Choose direction">
            <button
              type="button"
              className={directionMode === "both" ? "modeButton active" : "modeButton"}
              onClick={() => setDirectionMode("both")}
            >
              שני הכיוונים 🔁
            </button>
            <button
              type="button"
              className={directionMode === "en-to-he" ? "modeButton active" : "modeButton"}
              onClick={() => setDirectionMode("en-to-he")}
            >
              אנגלית → עברית
            </button>
            <button
              type="button"
              className={directionMode === "he-to-en" ? "modeButton active" : "modeButton"}
              onClick={() => setDirectionMode("he-to-en")}
            >
              עברית → אנגלית
            </button>
          </div>

          <div className="modeSwitch" role="group" aria-label="Choose game mode">
            <button
              type="button"
              className={gameMode === "typing" ? "modeButton active" : "modeButton"}
              onClick={() => setGameMode("typing")}
            >
              הקלדה ✍️
            </button>
            <button
              type="button"
              className={gameMode === "choices" ? "modeButton active" : "modeButton"}
              onClick={() => setGameMode("choices")}
            >
              בחירה מרובה 🎯
            </button>
            <button
              type="button"
              className={gameMode === "alien" ? "modeButton active" : "modeButton"}
              onClick={() => setGameMode("alien")}
            >
              חייזר ובלונים 👽🎈
            </button>
            <button
              type="button"
              className={gameMode === "fruits" ? "modeButton active" : "modeButton"}
              onClick={() => setGameMode("fruits")}
            >
              פירות נופלים 🌳🍎
            </button>
            <button
              type="button"
              className={gameMode === "sentence" ? "modeButton active" : "modeButton"}
              onClick={() => setGameMode("sentence")}
            >
              השלמת משפטים 🧩
            </button>
          </div>

          <div className="modeSwitch" role="group" aria-label="רמת קושי">
            <button
              type="button"
              className={difficulty === "easy" ? "modeButton active" : "modeButton"}
              onClick={() => applyDifficulty("easy")}
            >
              קל
            </button>
            <button
              type="button"
              className={difficulty === "medium" ? "modeButton active" : "modeButton"}
              onClick={() => applyDifficulty("medium")}
            >
              בינוני
            </button>
            <button
              type="button"
              className={difficulty === "hard" ? "modeButton active" : "modeButton"}
              onClick={() => applyDifficulty("hard")}
            >
              קשה
            </button>
          </div>

          <div className="progressTrack" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent}>
            <div className="progressFill" style={{ width: `${progressPercent}%` }} />
          </div>
          <p className="progressText">התקדמות: {progressPercent}%</p>

          {currentWord ? (
            <>
              <div className="wordVisual" aria-hidden="true">
                <span className="wordEmoji">{getWordEmoji(currentWord.english)}</span>
                <span className="wordSparkle">⭐</span>
              </div>

              {gameMode === "sentence" ? (
                <div className="sentenceBox">
                  <p className="sentenceTitle">השלם את המילה החסרה:</p>
                  <p className="sentenceText">{sentencePrompt.replace("___", "_____")}</p>
                  <p className="sentenceDirection">{questionLabel}: {promptWord}</p>
                </div>
              ) : (
                <p className="question">
                  {questionLabel}: <strong className="questionWord">{promptWord}</strong>
                </p>
              )}

              <button type="button" className="hintButton" onClick={onGiveHint}>
                תן רמז 💡
              </button>
              {hintText && <p className="feedback feedback-neutral">{hintText}</p>}

              {gameMode === "typing" || gameMode === "sentence" ? (
                <form onSubmit={submitTypingAnswer} className="stack">
                  <input
                    className={`answerInput answer-${feedbackTone}`}
                    value={guess}
                    onChange={(e) => setGuess(e.target.value)}
                    placeholder={questionDirection === "en-to-he" ? "הקלד תרגום לעברית" : "הקלד תרגום לאנגלית"}
                  />
                  <button type="submit" disabled={lives <= 0}>בדיקה</button>
                </form>
              ) : gameMode === "choices" ? (
                <div className="choicesGrid">
                  {choiceOptions.map((option) => (
                    <button key={option} type="button" className="choiceButton" onClick={() => submitChoiceAnswer(option)} disabled={lives <= 0}>
                      {option}
                    </button>
                  ))}
                </div>
              ) : gameMode === "alien" ? (
                <div className="alienArena">
                  <div className={`alienCharacter ${alienTarget ? "alienShooting" : ""}`} aria-hidden="true">
                    👽
                  </div>

                  <div className="balloonBoard">
                    {choiceOptions.map((option, index) => {
                      const isTarget = alienTarget === option;
                      const balloonClass = `balloon balloon-${(index % 4) + 1} ${
                        isTarget ? (alienHit ? "balloonPop" : "balloonMiss") : ""
                      }`;

                      return (
                        <button
                          key={option}
                          type="button"
                          className={balloonClass}
                          onClick={() => submitAlienAnswer(option)}
                          disabled={lives <= 0 || Boolean(alienTarget)}
                        >
                          <span className="balloonText">{option}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className={`laserBeam ${alienTarget ? (alienHit ? "laserHit" : "laserMiss") : ""}`} aria-hidden="true" />
                </div>
              ) : (
                <div className="fruitArena">
                  <div className="fruitTimerRow" role="status" aria-live="polite">
                    <span className="pill">זמן לסיבוב: {fruitTimeLeft} שנ׳</span>
                    <div className="fruitTimerTrack" aria-hidden="true">
                      <div className="fruitTimerFill" style={{ width: `${(fruitTimeLeft / difficultySettings.roundSeconds) * 100}%` }} />
                    </div>
                  </div>
                  <div className="treeLine" aria-hidden="true">🌳🌳🌳</div>
                  <div className="fruitRain">
                    {choiceOptions.map((option, index) => {
                      const isTarget = fruitTarget === option;
                      const fruitClass = `fruitItem fruitColor-${(index % 4) + 1} ${
                        isTarget ? (fruitHit ? "fruitExplode" : "fruitShake") : ""
                      }`;

                      return (
                        <button
                          key={option}
                          type="button"
                          className={fruitClass}
                          style={{ animationDelay: `${index * 0.22}s` }}
                          onClick={() => submitFruitAnswer(option)}
                          disabled={lives <= 0 || Boolean(fruitTarget) || fruitTimeLeft <= 0}
                        >
                          <span className="fruitEmoji" aria-hidden="true">{fruitEmojis[index % fruitEmojis.length]}</span>
                          <span>{option}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {feedback && <p key={feedbackKey} className={`feedback feedback-${feedbackTone} feedback-animate-${feedbackTone}`}>{feedback}</p>}
            </>
          ) : (
            <p className="feedback feedback-success">מדהים! כל המילים הנוכחיות נשלטו 🎉</p>
          )}

          {remaining === 0 && <p className="celebrate">🏆 אלוף! שלטת בכל המילים! 🥳</p>}
            </>
          ) : (
            <>
              <h3>מילים בסשן 🧩</h3>
              <ul className="wordList">
                {session.words.slice(0, 60).map((word) => (
                  <li key={word.english} className={word.mastered ? "wordItem mastered" : "wordItem learning"}>
                    <span>
                      {getWordEmoji(word.english)} {word.english} → {word.hebrew}
                    </span>
                    <strong>{word.mastered ? "נשלט ✅" : `רצף: ${word.streak}`}</strong>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </main>
  );
}
