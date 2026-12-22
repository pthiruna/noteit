/** Short timer sounds, synthesised with Web Audio (no audio files to ship). */
import type { SoundId } from '@shared/pomodoro'

type Note = { f: number; t: number; d: number; type?: OscillatorType; g?: number }

/** Each sound is a few notes: frequency (Hz), start (s), length (s), waveform, relative gain */
const SOUND_NOTES: Record<Exclude<SoundId, 'none'>, Note[]> = {
  // Two bright, ringing notes
  chime: [
    { f: 1318.5, t: 0, d: 1.2, type: 'sine' },
    { f: 1975.5, t: 0.18, d: 1.4, type: 'sine', g: 0.8 }
  ],
  // A struck bell: fundamental plus inharmonic partials, long tail
  bell: [
    { f: 880, t: 0, d: 2.2, type: 'sine' },
    { f: 880 * 2.76, t: 0, d: 1.2, type: 'sine', g: 0.35 },
    { f: 880 * 5.4, t: 0, d: 0.6, type: 'sine', g: 0.15 },
    { f: 440, t: 0, d: 2.4, type: 'sine', g: 0.4 }
  ],
  // Wooden, quick-decaying notes C–E–G–C
  marimba: [
    { f: 523.3, t: 0, d: 0.35, type: 'sine' },
    { f: 659.3, t: 0.14, d: 0.35, type: 'sine' },
    { f: 784, t: 0.28, d: 0.35, type: 'sine' },
    { f: 1046.5, t: 0.42, d: 0.6, type: 'sine' }
  ],
  // An upward arpeggio that lands softly
  rise: [
    { f: 392, t: 0, d: 0.5, type: 'triangle', g: 0.7 },
    { f: 523.3, t: 0.12, d: 0.5, type: 'triangle', g: 0.7 },
    { f: 659.3, t: 0.24, d: 0.5, type: 'triangle', g: 0.7 },
    { f: 784, t: 0.36, d: 0.9, type: 'triangle', g: 0.8 },
    { f: 1046.5, t: 0.48, d: 1.2, type: 'sine', g: 0.6 }
  ],
  // Three gentle beeps
  softbeep: [
    { f: 660, t: 0, d: 0.16, type: 'sine' },
    { f: 660, t: 0.28, d: 0.16, type: 'sine' },
    { f: 880, t: 0.56, d: 0.3, type: 'sine' }
  ],
  // Classic digital watch alarm
  digital: [0, 0.12, 0.24, 0.5, 0.62, 0.74].map((t) => ({ f: 2048, t, d: 0.07, type: 'square' as const, g: 0.25 }))
}

let ctx: AudioContext | null = null

export function playSound(id: SoundId, volume = 0.7): void {
  if (id === 'none') return
  const notes = SOUND_NOTES[id] ?? SOUND_NOTES.chime
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  const master = ctx.createGain()
  master.gain.value = Math.max(0, Math.min(1, volume)) * 0.5
  master.connect(ctx.destination)
  const now = ctx.currentTime + 0.02
  for (const n of notes) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = n.type ?? 'sine'
    osc.frequency.value = n.f
    const start = now + n.t
    const peak = n.g ?? 1
    // Quick attack, smooth exponential decay
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + n.d)
    osc.connect(gain).connect(master)
    osc.start(start)
    osc.stop(start + n.d + 0.05)
  }
}
