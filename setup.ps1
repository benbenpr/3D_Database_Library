# Sets up everything needed to run the DB 3D Library locally:
# Python dependencies, Ollama, and the llama3.2 model the AI features use.
# Run from PowerShell: .\setup.ps1
$ErrorActionPreference = "Stop"

Write-Host "==> Installing Python dependencies" -ForegroundColor Cyan
python -m pip install --upgrade pip
python -m pip install -r requirements.txt

$ollama = Get-Command ollama -ErrorAction SilentlyContinue
if ($ollama) {
    Write-Host "==> Ollama already installed" -ForegroundColor Cyan
} else {
    Write-Host "==> Installing Ollama" -ForegroundColor Cyan
    $winget = Get-Command winget -ErrorAction SilentlyContinue
    if ($winget) {
        winget install --id Ollama.Ollama -e --accept-source-agreements --accept-package-agreements
        Write-Host ""
        Write-Host "Ollama was just installed - PATH may not include it in THIS window yet." -ForegroundColor Yellow
        Write-Host "Close and reopen your terminal, then re-run this script to finish the model download." -ForegroundColor Yellow
        exit 0
    } else {
        Write-Host "winget not found. Install Ollama manually from https://ollama.com/download, then re-run this script." -ForegroundColor Yellow
        exit 1
    }
}

Write-Host "==> Pulling the llama3.2 model (several GB - this can take a while the first time)" -ForegroundColor Cyan
ollama pull llama3.2

Write-Host ""
Write-Host "==> Setup complete!" -ForegroundColor Green
Write-Host "Start the app with:"
Write-Host "    python -m uvicorn main:app --host 127.0.0.1 --port 8000"
Write-Host "Then open http://127.0.0.1:8000 in your browser."
