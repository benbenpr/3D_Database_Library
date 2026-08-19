# DB 3D Library Visualizer

Turn a SQL schema into an explorable 3D library: tables become bookshelves, columns become books, and a front-desk terminal gives you a real in-browser SQLite console, an AI assistant (via a local Ollama model), a schema map, and more.

## Prerequisites

- **Python 3.9+**
- **[Ollama](https://ollama.com)** — runs the local LLM that powers the AI chat, quizzes, and SQL assistant. Everything works without it except those specific features (they'll show a "could not reach Ollama" message instead of failing the app).
- A modern browser (Chrome/Edge/Firefox) with WebGL support.

No GPU or API key is required — Ollama runs the model locally, and the whole app runs on your machine with no external services.

## Quick start

Clone the repo, then run the setup script for your OS. It installs the Python dependencies, installs Ollama if it isn't already present, and pulls the `llama3.2` model the app uses.

**Windows (PowerShell):**
```powershell
.\setup.ps1
```

**macOS / Linux:**
```bash
chmod +x setup.sh
./setup.sh
```

Then start the server:
```bash
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```
*(macOS/Linux: use `python3` if `python` isn't aliased to Python 3.)*

Open **http://127.0.0.1:8000**. From the reader's card you can either **Browse a sample** — a small lending-library database that ships with the project, if you don't have a schema handy — or **Deposit a `.sql` file** of your own. Then click **Enter the Reading Room**.

The sample is loaded through exactly the same upload, parse and transpile path as a real file, so what you see is the app working, not a canned demo. It isn't saved to a vault, since there's nothing there worth a passphrase.

## Manual setup

If you'd rather not run the setup script:

1. `pip install -r requirements.txt`
2. Install Ollama from [ollama.com/download](https://ollama.com/download)
3. `ollama pull llama3.2`
4. `python -m uvicorn main:app --host 127.0.0.1 --port 8000`

## What you can upload

Any standard `.sql` export with `CREATE TABLE` statements (and optionally `INSERT`, `CREATE INDEX`, `CREATE VIEW`, `CREATE TRIGGER`, foreign keys). It's parsed and transpiled into a real SQLite database that runs entirely in your browser via [sql.js](https://sql.js.org/) — so sample data, indexes, triggers, and the SQL console all work against actual data, not just a static diagram.

## Troubleshooting

- **AI features say "Could not reach Ollama"**: make sure Ollama is running (`ollama serve`, or just open the Ollama desktop app) and that `llama3.2` has been pulled (`ollama pull llama3.2`).
- **Upload fails**: the file must have a `.sql` extension and valid `CREATE TABLE` syntax — check the error message for the specific parse failure.
- **Port 8000 already in use**: change `--port 8000` to any free port in the run command above.

## Project structure

- `main.py` — FastAPI backend: parses uploaded `.sql` files into a schema JSON + transpiled SQLite script, and proxies chat/quiz requests to Ollama.
- `index.html` / `styles.css` — app shell and styling.
- `js/model/`, `js/view/`, `js/controller/` — the frontend (Three.js scene, UI, and app logic).
- `objects/` — downloaded 3D models, textures, UI icon packs, and cursors used throughout the scene.
- `samples/example.sql` — the sample schema behind **Browse a sample**, written in MySQL syntax so it exercises the transpilation (`ENUM`, `AUTO_INCREMENT`, `DECIMAL`) rather than just being SQL that SQLite could already run.
