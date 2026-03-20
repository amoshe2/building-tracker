# English Words Game (English → Hebrew)

Kid-friendly full-stack app to import English words from text or image, translate to Hebrew, and practice with adaptive games.

## Features

- Upload text file or image (camera photo supported in file picker).
- OCR extraction for image files.
- English → Hebrew translation.
- Two game modes:
  - Writing game (type the Hebrew translation).
  - Multiple-choice game (choose 1 of 4 options).
- Practice directions:
   - English → Hebrew
   - Hebrew → English
   - Both directions mixed randomly
- Adaptive mastery engine:
  - A word is mastered after **3 correct answers in a row**.
  - Mastered words stop appearing.
  - Wrong answer resets streak for that word.

## Tech Stack

- Frontend: React + Vite + TypeScript
- Backend: Node.js + Express + TypeScript
- OCR: `tesseract.js`
- Translation: `@vitalets/google-translate-api`

## Local Run

### Prerequisites

- Node.js 20+
- npm 10+

### Install

```bash
npm install
npm --prefix frontend install
npm --prefix backend install
```

### Development

```bash
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3001`

## API

- `POST /api/import/file` (multipart field: `file`)
- `POST /api/import/text` (json body: `{ "text": "..." }`)
- `GET /api/session/:id`
- `GET /api/session/:id/practice?limit=12`
- `POST /api/session/:id/answer` (json body: `{ "english": "word", "correct": true }`)

## Visual Preview Without Node

If Node.js is not installed, use the static preview:

- This preview is **UI only** (no real translation, OCR, or scoring).

- Open `preview.html` via local server (Python):

```bash
python -m http.server 8080
```

Then open `http://localhost:8080/preview.html`.

## Publish for More Users

You can publish in two simple ways.

### Fast Stable Link (Render, single URL)

This repo now includes `render.yaml` so Render can deploy both frontend + backend as one app.

1. Push the project to GitHub.
2. In Render, choose **New +** → **Blueprint**.
3. Connect the GitHub repository and deploy.
4. Render will run:
   - Build: `npm install && npm run build`
   - Start: `npm start`
5. At the end you get a stable URL like:
   - `https://english-words-game.onrender.com`

Notes:
- Use the free plan for testing (it may sleep after inactivity).
- Uploaded files are temporary on free instances (normal for this app flow).

### Option A: Frontend on Netlify/Vercel + Backend on Render/Railway

1. Push project to GitHub.
2. Deploy backend (`backend/`) to Render or Railway.
   - Build command: `npm install && npm run build`
   - Start command: `npm run start`
   - Port: use platform `PORT` env var (already supported).
3. Deploy frontend (`frontend/`) to Netlify or Vercel.
   - Build command: `npm install && npm run build`
   - Publish dir: `dist`
4. Set frontend API base URL to your backend domain.
   - If needed, change Vite proxy/use environment variable for production API.

### Option B: Single container (Docker) on one server

1. Build frontend and backend.
2. Serve frontend static files behind backend or Nginx.
3. Deploy one container to Render/Fly.io/Azure App Service.

## Notes

- OCR quality depends on image clarity.
- Hebrew answer check is exact match in current version.
