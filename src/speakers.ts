import type { Analysis } from './analysis.ts'
import type { Edit } from './model.ts'

export const speakerStepUs = 200_000

export interface AudioFrame {
  at: number
  rmsDb: number
  leftDb: number
  rightDb: number
  panBalance: number // -1 (left) .. +1 (right)
  pitchHz: number | null
  harmonicity: number // 0..1
  centroidHz: number
  spectralEntropy: number // 0..1
}

export type SpeakerLabel = 'speaker_a' | 'speaker_b' | 'overlap' | 'uncertain'

export type SpeakerReason =
  | 'stereo_channel'
  | 'acoustic_cluster'
  | 'single_voice'
  | 'overlapping_speech'
  | 'low_separation'
  | 'audio_vision_agreement'
  | 'off_camera_speech'

export interface SpeakerTurn {
  start: number
  end: number
  speaker: SpeakerLabel
  confidence: number
  uncertain: boolean
  reason: SpeakerReason
  visualHint?: 'left' | 'right' | 'both' | 'none'
}

export interface SpeakerDisagreement {
  start: number
  end: number
  reason: 'visual_without_audio' | 'off_camera_speech' | 'overlapping_speech'
}

const logBinsHz = Array.from({ length: 20 }, (_, i) => 90 * (3400 / 90) ** (i / 19))

function dbOf(rms: number) {
  return 20 * Math.log10(Math.max(rms, 1e-6))
}

function percentile(values: number[], p: number) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)))
  return sorted[idx]
}

// Extract deterministic 200ms acoustic speech features from interleaved Float32 PCM.
export function analyzeAudioFrames(
  pcm: Float32Array,
  channels: number,
  sampleRate: number,
  startUs: number,
): AudioFrame[] {
  const ch = Math.max(1, channels)
  const totalSamples = Math.floor(pcm.length / ch)
  const frameLen = Math.max(256, Math.round((sampleRate * speakerStepUs) / 1_000_000))
  const frames: AudioFrame[] = []
  const lagMin = Math.max(8, Math.floor(sampleRate / 380))
  const lagMax = Math.max(lagMin + 1, Math.floor(sampleRate / 75))
  const mono = new Float32Array(frameLen)

  for (let offset = 0, idx = 0; offset + frameLen <= totalSamples; offset += frameLen, idx++) {
    let sumSq = 0
    let sumL = 0
    let sumR = 0
    for (let i = 0; i < frameLen; i++) {
      const base = (offset + i) * ch
      const l = pcm[base]
      const r = ch >= 2 ? pcm[base + 1] : l
      const m = ch >= 2 ? 0.5 * (l + r) : l
      mono[i] = m
      sumSq += m * m
      sumL += l * l
      sumR += r * r
    }
    const rms = Math.sqrt(sumSq / frameLen)
    const leftRms = Math.sqrt(sumL / frameLen)
    const rightRms = Math.sqrt(sumR / frameLen)
    const panBalance = ch >= 2 ? (rightRms - leftRms) / (rightRms + leftRms + 1e-6) : 0

    // Normalized autocorrelation on a centered slice for fundamental frequency & harmonicity.
    const acLen = Math.min(frameLen, 1024)
    const acStart = Math.floor((frameLen - acLen) / 2)
    let bestLag = lagMin
    let bestCorr = 0
    if (rms > 1e-4) {
      for (let lag = lagMin; lag <= Math.min(lagMax, acLen - 32); lag++) {
        let num = 0
        let denA = 0
        let denB = 0
        const limit = acLen - lag
        for (let i = 0; i < limit; i++) {
          const a = mono[acStart + i]
          const b = mono[acStart + i + lag]
          num += a * b
          denA += a * a
          denB += b * b
        }
        const denom = Math.sqrt(denA * denB)
        const corr = denom > 1e-9 ? num / denom : 0
        if (corr > bestCorr) {
          bestCorr = corr
          bestLag = lag
        }
      }
    }
    const pitchHz = bestCorr >= 0.35 ? Number((sampleRate / bestLag).toFixed(1)) : null

    // 20-bin log-spaced DFT on a Hann-windowed 512-sample slice for centroid & spectral entropy.
    const specLen = Math.min(frameLen, 512)
    const specStart = Math.floor((frameLen - specLen) / 2)
    let powerSum = 0
    let weightedFreq = 0
    const powers = new Float64Array(logBinsHz.length)
    for (let b = 0; b < logBinsHz.length; b++) {
      const omega = (2 * Math.PI * logBinsHz[b]) / sampleRate
      let re = 0
      let im = 0
      for (let i = 0; i < specLen; i++) {
        const win = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (specLen - 1)))
        const s = mono[specStart + i] * win
        re += s * Math.cos(omega * i)
        im -= s * Math.sin(omega * i)
      }
      const p = re * re + im * im
      powers[b] = p
      powerSum += p
      weightedFreq += p * logBinsHz[b]
    }
    const centroidHz = powerSum > 1e-12 ? weightedFreq / powerSum : 0
    let entropy = 0
    if (powerSum > 1e-12) {
      for (let b = 0; b < powers.length; b++) {
        const prob = powers[b] / powerSum
        if (prob > 1e-12) entropy -= prob * Math.log2(prob)
      }
      entropy /= Math.log2(powers.length)
    }

    frames.push({
      at: startUs + idx * speakerStepUs,
      rmsDb: Number(dbOf(rms).toFixed(2)),
      leftDb: Number(dbOf(leftRms).toFixed(2)),
      rightDb: Number(dbOf(rightRms).toFixed(2)),
      panBalance: Number(panBalance.toFixed(3)),
      pitchHz,
      harmonicity: Number(Math.max(0, Math.min(1, bestCorr)).toFixed(3)),
      centroidHz: Number(centroidHz.toFixed(1)),
      spectralEntropy: Number(Math.max(0, Math.min(1, entropy)).toFixed(3)),
    })
  }
  return frames
}

export function attributeSpeakers(
  frames: AudioFrame[],
  clip: Pick<Edit, 'start' | 'end'>,
  vision?: Analysis,
) {
  if (!frames.length) {
    return {
      timebase: 'source microseconds' as const,
      step: speakerStepUs,
      method: 'silent' as const,
      speakerCountEstimate: 0,
      uncertainRatio: 0,
      turns: [] as SpeakerTurn[],
      overlaps: [] as { start: number; end: number; confidence: number }[],
      disagreements: [] as SpeakerDisagreement[],
    }
  }

  const rmsList = frames.map((f) => f.rmsDb)
  const noiseFloor = percentile(rmsList, 0.15)
  const peakDb = Math.max(...rmsList)
  const speechThreshold = Math.max(-44, Math.min(-24, noiseFloor + 9))
  const activeIndices = frames
    .map((f, i) => (f.rmsDb >= speechThreshold && peakDb > -44 ? i : -1))
    .filter((i) => i >= 0)

  if (!activeIndices.length) {
    return {
      timebase: 'source microseconds' as const,
      step: speakerStepUs,
      method: 'silent' as const,
      speakerCountEstimate: 0,
      uncertainRatio: 0,
      turns: [] as SpeakerTurn[],
      overlaps: [] as { start: number; end: number; confidence: number }[],
      disagreements: [] as SpeakerDisagreement[],
    }
  }

  type Labelled = {
    at: number
    speaker: SpeakerLabel | 'silence'
    confidence: number
    uncertain: boolean
    reason: SpeakerReason
  }

  const labelled: Labelled[] = frames.map((f) => ({
    at: f.at,
    speaker: 'silence',
    confidence: 0,
    uncertain: false,
    reason: 'single_voice',
  }))

  const leftActive = activeIndices.filter((i) => frames[i].panBalance <= -0.25)
  const rightActive = activeIndices.filter((i) => frames[i].panBalance >= 0.25)
  let method: 'stereo_pan' | 'acoustic_cluster' | 'single_voice' = 'single_voice'
  let speakerCountEstimate = 1

  if (leftActive.length >= 2 && rightActive.length >= 2) {
    method = 'stereo_pan'
    speakerCountEstimate = 2
    for (const i of activeIndices) {
      const f = frames[i]
      if (
        f.leftDb >= speechThreshold + 2 &&
        f.rightDb >= speechThreshold + 2 &&
        Math.abs(f.panBalance) < 0.22
      ) {
        labelled[i] = {
          at: f.at,
          speaker: 'overlap',
          confidence: 0.82,
          uncertain: true,
          reason: 'overlapping_speech',
        }
      } else if (f.panBalance <= -0.18) {
        const conf = Number(Math.min(0.95, 0.62 + Math.abs(f.panBalance) * 0.35).toFixed(3))
        labelled[i] = {
          at: f.at,
          speaker: 'speaker_a',
          confidence: conf,
          uncertain: conf < 0.7,
          reason: 'stereo_channel',
        }
      } else if (f.panBalance >= 0.18) {
        const conf = Number(Math.min(0.95, 0.62 + Math.abs(f.panBalance) * 0.35).toFixed(3))
        labelled[i] = {
          at: f.at,
          speaker: 'speaker_b',
          confidence: conf,
          uncertain: conf < 0.7,
          reason: 'stereo_channel',
        }
      } else {
        labelled[i] = {
          at: f.at,
          speaker: 'uncertain',
          confidence: 0.45,
          uncertain: true,
          reason: 'low_separation',
        }
      }
    }
  } else {
    // Mono / center-mixed speech clustering using pitch + spectral centroid.
    const activeRms = activeIndices.map((i) => frames[i].rmsDb)
    const activeEnt = activeIndices.map((i) => frames[i].spectralEntropy)
    const activeHarm = activeIndices.map((i) => frames[i].harmonicity)
    const medRms = percentile(activeRms, 0.5)
    const medEnt = percentile(activeEnt, 0.5)
    const medHarm = percentile(activeHarm, 0.5)

    const voiced = activeIndices
      .filter((i) => frames[i].pitchHz !== null && frames[i].centroidHz > 0)
      .map((i) => ({
        i,
        v: [Math.log2(frames[i].pitchHz! / 150), Math.log2(frames[i].centroidHz / 1000) * 0.85] as [
          number,
          number,
        ],
      }))

    const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1])

    let sep = 0
    let cA: [number, number] = [0, 0]
    let cB: [number, number] = [0, 0]
    if (voiced.length >= 6) {
      // Seed deterministically from clean low-entropy extreme voiced points so overlap frames don't skew centroids.
      const cleanVoiced = voiced.filter(
        ({ i }) => frames[i].spectralEntropy <= medEnt + 0.08 && frames[i].rmsDb <= medRms + 2.5,
      )
      const seeds = cleanVoiced.length >= 4 ? cleanVoiced : voiced
      const byPitch = [...seeds].sort((a, b) => a.v[0] - b.v[0])
      cA = [...byPitch[Math.floor(byPitch.length * 0.1)].v]
      cB = [...byPitch[Math.floor(byPitch.length * 0.9)].v]
      for (let iter = 0; iter < 8; iter++) {
        let ax = 0,
          ay = 0,
          an = 0,
          bx = 0,
          by = 0,
          bn = 0
        for (const { v } of seeds) {
          if (dist(v, cA) <= dist(v, cB)) {
            ax += v[0]
            ay += v[1]
            an++
          } else {
            bx += v[0]
            by += v[1]
            bn++
          }
        }
        if (an) cA = [ax / an, ay / an]
        if (bn) cB = [bx / bn, by / bn]
      }
      const spreadsA: number[] = []
      const spreadsB: number[] = []
      for (const { v } of seeds) {
        const dA = dist(v, cA)
        const dB = dist(v, cB)
        if (dA <= dB) spreadsA.push(dA)
        else spreadsB.push(dB)
      }
      if (spreadsA.length >= 2 && spreadsB.length >= 2) {
        const avgSpread =
          (spreadsA.reduce((a, b) => a + b, 0) / spreadsA.length +
            spreadsB.reduce((a, b) => a + b, 0) / spreadsB.length) /
          2
        sep = dist(cA, cB) / (avgSpread + 0.08)
      }
    }

    if (sep >= 1.15) {
      method = 'acoustic_cluster'
      speakerCountEstimate = 2
      const cDist = Math.max(0.1, dist(cA, cB))
      for (const i of activeIndices) {
        const f = frames[i]
        const rmsLift = f.rmsDb - medRms
        const entLift = f.spectralEntropy - medEnt
        const harmDrop = medHarm - f.harmonicity
        const v: [number, number] | null =
          f.pitchHz !== null && f.centroidHz > 0
            ? [Math.log2(f.pitchHz / 150), Math.log2(f.centroidHz / 1000) * 0.85]
            : null
        const dA = v ? dist(v, cA) : cDist
        const dB = v ? dist(v, cB) : cDist
        const balance = 1 - Math.abs(dA - dB) / (dA + dB + 1e-6)
        const isOverlap =
          (entLift >= 0.06 && rmsLift >= 1.0) ||
          (rmsLift >= 1.4 && (harmDrop >= 0.08 || balance >= 0.68))
        if (isOverlap) {
          labelled[i] = {
            at: f.at,
            speaker: 'overlap',
            confidence: Number(Math.min(0.9, 0.62 + Math.max(0, rmsLift) * 0.08).toFixed(3)),
            uncertain: true,
            reason: 'overlapping_speech',
          }
        } else if (v) {
          const isA = dA <= dB
          const margin = Math.abs(dA - dB) / cDist
          const conf = Number(Math.min(0.92, 0.56 + Math.min(0.36, margin * 0.4)).toFixed(3))
          labelled[i] = {
            at: f.at,
            speaker: isA ? 'speaker_a' : 'speaker_b',
            confidence: conf,
            uncertain: conf < 0.66,
            reason: conf < 0.66 ? 'low_separation' : 'acoustic_cluster',
          }
        } else {
          labelled[i] = {
            at: f.at,
            speaker: 'uncertain',
            confidence: 0.42,
            uncertain: true,
            reason: 'low_separation',
          }
        }
      }
    } else {
      method = 'single_voice'
      speakerCountEstimate = 1
      const borderline = sep >= 0.72
      for (const i of activeIndices) {
        labelled[i] = {
          at: frames[i].at,
          speaker: 'speaker_a',
          confidence: borderline ? 0.58 : 0.82,
          uncertain: borderline,
          reason: borderline ? 'low_separation' : 'single_voice',
        }
      }
    }
  }

  // Smooth isolated 1-frame flips and single-window turn-handoff boundary overlaps.
  for (let i = 1; i < labelled.length - 1; i++) {
    const prev = labelled[i - 1].speaker
    const curr = labelled[i].speaker
    const next = labelled[i + 1].speaker
    if (
      prev === next &&
      prev !== 'silence' &&
      curr !== prev &&
      curr !== 'overlap' &&
      curr !== 'silence'
    ) {
      labelled[i] = { ...labelled[i - 1], at: labelled[i].at }
    } else if (
      curr === 'overlap' &&
      (prev === 'speaker_a' || prev === 'speaker_b') &&
      (next === 'speaker_a' || next === 'speaker_b') &&
      prev !== next
    ) {
      labelled[i] = { ...labelled[i + 1], at: labelled[i].at }
    }
  }

  const turns: SpeakerTurn[] = []
  let i = 0
  while (i < labelled.length) {
    if (labelled[i].speaker === 'silence') {
      i++
      continue
    }
    const spk = labelled[i].speaker as SpeakerLabel
    let j = i + 1
    while (j < labelled.length && labelled[j].speaker === spk) j++
    const slice = labelled.slice(i, j)
    const start = slice[0].at
    const end = Math.min(clip.end, slice.at(-1)!.at + speakerStepUs)
    const avgConf = slice.reduce((a, b) => a + b.confidence, 0) / slice.length
    const uncertain = spk === 'overlap' || spk === 'uncertain' || slice.some((s) => s.uncertain)
    turns.push({
      start,
      end,
      speaker: spk,
      confidence: Number(avgConf.toFixed(3)),
      uncertain,
      reason: slice[0].reason,
    })
    i = j
  }

  const disagreements: SpeakerDisagreement[] = []
  if (vision) {
    const faceMissing = (start: number, end: number) =>
      vision.views.some(
        (v, idx) =>
          v.reason === 'missing' && v.at < end && (vision.views[idx + 1]?.at ?? clip.end) > start,
      )
    for (const turn of turns) {
      if (turn.speaker === 'overlap') {
        turn.visualHint = 'both'
        disagreements.push({ start: turn.start, end: turn.end, reason: 'overlapping_speech' })
        continue
      }
      if (faceMissing(turn.start, turn.end)) {
        turn.visualHint = 'none'
        turn.uncertain = true
        turn.reason = 'off_camera_speech'
        disagreements.push({ start: turn.start, end: turn.end, reason: 'off_camera_speech' })
        continue
      }
      const visShot = vision.speakerShots?.findLast((s) => s.at <= turn.start + speakerStepUs)
      if (visShot) {
        turn.visualHint = visShot.speaker
        if (visShot.speaker !== 'both' && !turn.uncertain) {
          turn.confidence = Number(Math.min(0.96, turn.confidence + 0.06).toFixed(3))
          turn.reason = 'audio_vision_agreement'
        }
      }
    }
    // Catch visual speaker claims that occur during audio silence (e.g. nodding/laughing silently).
    if (vision.speakerShots?.length) {
      for (let s = 0; s < vision.speakerShots.length; s++) {
        const shot = vision.speakerShots[s]
        const until = vision.speakerShots[s + 1]?.at ?? clip.end
        if (shot.speaker === 'both') continue
        const hasAudio = turns.some((t) => t.end > shot.at && t.start < until)
        if (!hasAudio && until - shot.at >= speakerStepUs * 2) {
          disagreements.push({ start: shot.at, end: until, reason: 'visual_without_audio' })
        }
      }
    }
  }

  const overlaps = turns
    .filter((t) => t.speaker === 'overlap')
    .map((t) => ({ start: t.start, end: t.end, confidence: t.confidence }))
  const totalSpeechUs = turns.reduce((sum, t) => sum + (t.end - t.start), 0)
  const uncertainUs = turns
    .filter((t) => t.uncertain)
    .reduce((sum, t) => sum + (t.end - t.start), 0)

  return {
    timebase: 'source microseconds' as const,
    step: speakerStepUs,
    method,
    speakerCountEstimate,
    uncertainRatio: totalSpeechUs ? Number((uncertainUs / totalSpeechUs).toFixed(3)) : 0,
    turns,
    overlaps,
    disagreements,
  }
}
