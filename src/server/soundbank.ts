import { writeAudition } from './audition.ts'
import { impact, register } from './foley.ts'

const effects = [
  {
    id: 'register',
    tags: 'price reveal surprise precio revelación sorpresa',
    cueUs: 0,
    render: register,
  },
  { id: 'impact', tags: 'shock danger impact peligro golpe sorpresa', cueUs: 0, render: impact },
]

function fold(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export function soundbank(args: string[]) {
  const [id, file] = args
  if (args.length < 2) {
    return effects
      .filter((item) => fold(item.id + ' ' + item.tags).includes(fold(id ?? '')))
      .map(({ id, tags, cueUs }) => ({ id, tags, cueUs, importAs: 'sound' }))
  }
  const preset = effects.find((item) => item.id === id)
  if (!preset || args.length !== 2) throw Error('INVALID_SOUND_PRESET')
  return { id, cueUs: preset.cueUs, ...writeAudition(file, preset.render(), 'sound') }
}
