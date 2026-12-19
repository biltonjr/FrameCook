import { writeAudition } from './audition.ts'
import { doubleTake, glimmer, impact, register, suspense, sweep } from './foley.ts'
import { reunion, mischief, countdown, pursuit, horizon } from './themes.ts'

const themes = [
  { id: 'countdown', tags: 'suspense tension danger suspenso tensión peligro', render: countdown },
  {
    id: 'pursuit',
    tags: 'action sport chase speed acción deporte persecución velocidad',
    render: pursuit,
  },
  {
    id: 'horizon',
    tags: 'curiosity discovery travel adventure curiosidad descubrimiento viaje aventura',
    render: horizon,
  },
  { id: 'reunion', tags: 'emotion relief hope emoción alivio esperanza', render: reunion },
  { id: 'mischief', tags: 'playful humor comedy joke comedia chiste travesura', render: mischief },
]

const effects = [
  {
    id: 'register',
    tags: 'price reveal surprise precio revelación sorpresa',
    cueUs: 0,
    render: register,
  },
  { id: 'impact', tags: 'shock danger impact peligro golpe sorpresa', cueUs: 0, render: impact },
  {
    id: 'sweep',
    tags: 'transition cut speed action transición corte velocidad acción',
    cueUs: 380000,
    render: sweep,
  },
  {
    id: 'suspense',
    tags: 'tension suspense danger tensión suspenso peligro',
    cueUs: 1900000,
    render: suspense,
  },
  {
    id: 'double-take',
    tags: 'comedy gag humor joke fail comedia chiste fallo',
    cueUs: 0,
    render: doubleTake,
  },
  {
    id: 'glimmer',
    tags: 'wonder discovery relief emotion asombro descubrimiento alivio emoción',
    cueUs: 0,
    render: glimmer,
  },
]

const presets = [
  ...effects.map((p) => ({ ...p, importAs: 'sound' as const })),
  ...themes.map((p) => ({ ...p, cueUs: 0, importAs: 'music' as const })),
]

function fold(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export function soundbank(args: string[]) {
  const [id, file, length] = args
  if (args.length < 2) {
    return presets
      .filter((item) => fold(item.id + ' ' + item.tags).includes(fold(id ?? '')))
      .map(({ id, tags, cueUs, importAs }) => ({ id, tags, cueUs, importAs }))
  }
  const preset = presets.find((item) => item.id === id)
  if (!preset || args.length > 3 || (preset.importAs === 'sound' && length !== undefined))
    throw Error('INVALID_SOUND_PRESET')
  const seconds = Number(length ?? 20)
  if (!Number.isFinite(seconds) || seconds < 2 || seconds > 120)
    throw Error('INVALID_SCORE_DURATION')
  return {
    id,
    cueUs: preset.cueUs,
    ...writeAudition(file, preset.render(seconds), preset.importAs),
  }
}
