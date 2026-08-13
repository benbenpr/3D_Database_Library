#!/usr/bin/env bash
# Sets up everything needed to run the DB 3D Library locally:
# Python dependencies, Ollama, and the llama3.2 model the AI features use.
set -e

OS="$(uname -s)"

echo "==> Installing Python dependencies"
python3 -m pip install --upgrade pip
python3 -m pip install -r requirements.txt

if command -v ollama &> /dev/null; then
    echo "==> Ollama already installed"
else
    echo "==> Installing Ollama"
    if [ "$OS" = "Linux" ]; then
        curl -fsSL https://ollama.com/install.sh | sh
    elif [ "$OS" = "Darwin" ]; then
        if command -v brew &> /dev/null; then
            brew install ollama
        else
            echo "Homebrew not found. Install Ollama manually from https://ollama.com/download, then re-run this script."
            exit 1
        fi
    else
        echo "Unrecognized OS ($OS). Install Ollama manually from https://ollama.com/download, then re-run this script."
        exit 1
    fi
fi

# `ollama pull` needs the local server running; start it in the background if
# it isn't already (harmless if one's already up — this just fails quietly).
if ! curl -s http://127.0.0.1:11434 > /dev/null 2>&1; then
    echo "==> Starting the Ollama server"
    ollama serve > /dev/null 2>&1 &
    sleep 3
fi

echo "==> Pulling the llama3.2 model (several GB — this can take a while the first time)"
ollama pull llama3.2

cat <<'EOF'

==> Setup complete!

Start the app with:
    python3 -m uvicorn main:app --host 127.0.0.1 --port 8000

Then open http://127.0.0.1:8000 in your browser.
EOF
