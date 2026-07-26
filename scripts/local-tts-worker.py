#!/usr/bin/env python3
"""Worker local Chatterbox pour ImpactParoleLive.

Le processus principal fournit un JSON temporaire. Le worker ne contacte aucun
service TTS : seul le téléchargement initial des poids depuis Hugging Face peut
nécessiter Internet.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import sys


def bounded(value: object, minimum: float, maximum: float, fallback: float) -> float:
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return fallback
    return min(maximum, max(minimum, parsed))


def adjust_speed_preserving_pitch(waveform, speed: float):
    """Étire la durée par vocodeur de phase sans modifier la hauteur de la voix."""
    waveform = waveform.detach().cpu()
    if abs(speed - 1.0) < 0.005:
        return waveform

    import torch
    import torchaudio

    n_fft = 1024
    hop_length = 256
    window = torch.hann_window(
        n_fft,
        device=waveform.device,
        dtype=waveform.dtype,
    )
    spectrum = torch.stft(
        waveform,
        n_fft=n_fft,
        hop_length=hop_length,
        win_length=n_fft,
        window=window,
        return_complex=True,
    )
    phase_advance = torch.linspace(
        0,
        math.pi * hop_length,
        spectrum.shape[-2],
        device=spectrum.device,
        dtype=spectrum.real.dtype,
    )[..., None]
    stretched = torchaudio.functional.phase_vocoder(
        spectrum,
        rate=speed,
        phase_advance=phase_advance,
    )
    target_length = max(1, round(waveform.shape[-1] / speed))
    return torch.istft(
        stretched,
        n_fft=n_fft,
        hop_length=hop_length,
        win_length=n_fft,
        window=window,
        length=target_length,
    )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--request", required=True)
    args = parser.parse_args()

    request_path = Path(args.request).resolve()
    payload = json.loads(request_path.read_text(encoding="utf-8"))
    reference_path = Path(str(payload["referencePath"])).resolve()
    output_path = Path(str(payload["outputPath"])).resolve()
    if not reference_path.is_file():
        raise FileNotFoundError("Audio de référence introuvable.")

    text = str(payload.get("text", "")).strip()
    if not text or len(text) > 2_000:
        raise ValueError("Le texte local doit contenir entre 1 et 2 000 caractères.")
    language = "en" if payload.get("language") == "en" else "fr"

    import torch
    import torchaudio
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS

    device = "cuda" if torch.cuda.is_available() else (
        "mps"
        if hasattr(torch.backends, "mps") and torch.backends.mps.is_available()
        else "cpu"
    )
    model = ChatterboxMultilingualTTS.from_pretrained(device=device, t3_model="v3")
    wav = model.generate(
        text,
        language_id=language,
        audio_prompt_path=str(reference_path),
        exaggeration=bounded(payload.get("exaggeration"), 0.0, 1.0, 0.5),
        cfg_weight=bounded(payload.get("cfgWeight"), 0.0, 1.0, 0.5),
        temperature=bounded(payload.get("temperature"), 0.3, 1.2, 0.8),
    )
    speed = bounded(payload.get("speed"), 0.7, 1.2, 0.8)
    wav = adjust_speed_preserving_pitch(wav, speed)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    torchaudio.save(str(output_path), wav, model.sr)
    print(json.dumps({
        "ok": True,
        "device": device,
        "sampleRate": model.sr,
        "speed": speed,
    }))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:  # message concis récupéré par le processus principal
        print(f"{type(error).__name__}: {error}", file=sys.stderr)
        raise SystemExit(1)
