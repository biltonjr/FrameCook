import { accessSync, constants, readFileSync, realpathSync, statSync } from 'node:fs'
import { delimiter, dirname, join, resolve } from 'node:path'

export function hyperframesExecutable() {
  const override = process.env.FRAMECOOK_HYPERFRAMES
  const candidates = override
    ? [resolve(override)]
    : (process.env.PATH ?? '')
        .split(delimiter)
        .filter(Boolean)
        .map((dir) => resolve(dir, 'hyperframes'))
  return candidates.find((file) => {
    try {
      accessSync(file, constants.X_OK)
      return statSync(file).isFile()
    } catch {
      return false
    }
  })
}

// Resolve the npm package through the same executable as the renderer. Never
// invoke the CLI or load skill bodies just to discover available references.
export function hyperframesSkills() {
  const binary = hyperframesExecutable()
  if (!binary) return null
  try {
    const entry = realpathSync(binary)
    const root = resolve(dirname(entry), '..')
    const manifest = join(root, 'package.json')
    if (!statSync(manifest).isFile()) return null
    const pkg = JSON.parse(readFileSync(manifest, 'utf8'))
    const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.hyperframes
    if (
      pkg.name !== 'hyperframes' ||
      typeof pkg.version !== 'string' ||
      typeof bin !== 'string' ||
      resolve(root, bin) !== entry
    )
      return null

    const files: Record<string, string> = {}
    for (const name of ['hyperframes', 'hyperframes-cli', 'media-use']) {
      const path = join(root, 'dist', 'skills', name, 'SKILL.md')
      try {
        if (realpathSync(path) !== path || !statSync(path).isFile()) continue
        accessSync(path, constants.R_OK)
        files[name] = path
      } catch {
        // An optional guide can be missing from an otherwise usable install.
      }
    }
    return { version: pkg.version, files }
  } catch {
    // Standalone binaries and wrappers may have no adjacent package metadata.
    return null
  }
}
