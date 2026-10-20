/**
 * Vumètre micro partagé (IA Audio, test micro, Direct Realtime).
 * Le calcul RMS tourne à chaque image, mais le niveau publié est limité : un
 * setState à 60 Hz redessinerait tout l'écran opérateur pendant la capture.
 */

/** RMS (0–1) d'un buffer temporel 8 bits et niveau affiché (0–100). */
export function levelFromTimeDomain(data: Uint8Array): { rms: number; level: number } {
  let sum = 0
  for (const value of data) {
    const normalized = (value - 128) / 128
    sum += normalized * normalized
  }
  const rms = data.length ? Math.sqrt(sum / data.length) : 0
  return { rms, level: Math.min(100, Math.round(rms * 160)) }
}

export interface LevelThrottleOptions {
  /** Délai minimal entre deux niveaux publiés. */
  minIntervalMs?: number
  /** Écart minimal (en points) avec le dernier niveau publié. */
  minDelta?: number
}

/**
 * Publie au plus un niveau toutes les `minIntervalMs`, et seulement s'il diffère
 * d'au moins `minDelta` points du précédent. Le premier niveau part tout de suite.
 */
export function throttleLevel(
  onLevel: (level: number) => void,
  { minIntervalMs = 80, minDelta = 2 }: LevelThrottleOptions = {}
): (level: number) => void {
  let last: number | null = null
  let lastAt = 0
  return (level) => {
    const now = performance.now()
    if (last !== null && (now - lastAt < minIntervalMs || Math.abs(level - last) < minDelta)) return
    last = level
    lastAt = now
    onLevel(level)
  }
}

export interface LevelMeter {
  stop: () => void
}

/**
 * Branche un analyseur Web Audio sur le flux et publie son niveau (limité).
 * Renvoie null sans Web Audio ; une erreur de construction ferme l'AudioContext
 * puis est relancée (le flux reste à la charge de l'appelant).
 */
export function createLevelMeter(
  stream: MediaStream,
  onLevel: (level: number) => void,
  options?: LevelThrottleOptions
): LevelMeter | null {
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  const Ctor: typeof AudioContext | undefined = window.AudioContext || (window as any).webkitAudioContext
  if (!Ctor) return null
  const ctx = new Ctor()
  let frame: number | null = null
  let stopped = false
  try {
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 256
    ctx.createMediaStreamSource(stream).connect(analyser)
    const data = new Uint8Array(analyser.frequencyBinCount)
    const publish = throttleLevel(onLevel, options)
    const loop = (): void => {
      if (stopped) return
      analyser.getByteTimeDomainData(data)
      publish(levelFromTimeDomain(data).level)
      frame = requestAnimationFrame(loop)
    }
    loop()
  } catch (error) {
    stopped = true
    void ctx.close().catch(() => undefined)
    throw error
  }
  return {
    stop: () => {
      if (stopped) return
      stopped = true
      if (frame != null) cancelAnimationFrame(frame)
      void ctx.close().catch(() => undefined)
    }
  }
}
