import { existsSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolve } from 'node:path'
import { analyze } from '../analysis.ts'
import type { Edit, Project } from '../model.ts'

const run = promisify(execFile)
let scanning = false
export async function inspect(path: string, p: Project, clip: Edit) {
  if (clip.end > p.duration || clip.end - clip.start < 500000 || clip.end - clip.start > 120e6)
    throw Error('ANALYSIS_RANGE')
  const python = resolve('.framecook-tools/bin/python')
  if (!existsSync(python) || !existsSync('.framecook-tools/yunet.onnx'))
    throw Error('VISION_MISSING')
  if (scanning) throw Error('VISION_BUSY')
  scanning = true
  try {
    const { stdout } = await run(
      python,
      ['-I', 'vision/scan.py', path, ...[clip.start, clip.end, p.width, p.height].map(String)],
      {
        timeout: 180000,
        maxBuffer: 2_000_000,
        env: { ...process.env, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1' },
      },
    ).catch(() => {
      throw Error('SCAN_FAILED')
    })
    return analyze(JSON.parse(stdout), clip, p.width, p.height)
  } finally {
    scanning = false
  }
}
