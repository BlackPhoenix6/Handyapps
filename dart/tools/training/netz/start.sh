#!/usr/bin/env bash
# Training der Dart-KI unter Linux: bash start.sh <Code>
cd "$(dirname "$(readlink -f "$0")")" || exit 1
fehler() { echo; echo "Das hat nicht geklappt. Kopier die letzten Zeilen oben in den Darts-Chat."; exit 1; }

if ! command -v uv >/dev/null; then echo "Es fehlt das Programm uv. Einmal installieren mit:  sudo pacman -S uv"; exit 1; fi
if ! nvidia-smi >/dev/null 2>&1; then echo "Hinweis: nvidia-smi antwortet nicht, der NVIDIA-Treiber läuft also vermutlich nicht."; fi
if [ ! -f umgebung/bereit ]; then
  echo "Einmalig: Die Lernprogramme werden geladen, das sind mehrere GB."
  uv venv --clear --python 3.12 umgebung || fehler
  uv pip install --python umgebung/bin/python torch numpy pillow onnx || fehler
  touch umgebung/bereit
fi
wach=(); if systemd-inhibit --what=idle:sleep true 2>/dev/null; then wach=(systemd-inhibit --what=idle:sleep --why="Dart-KI lernt"); fi
"${wach[@]}" umgebung/bin/python lernen.py "$@" || fehler
