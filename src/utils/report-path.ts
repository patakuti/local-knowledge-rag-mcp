import { mkdir, realpath } from 'fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'path'

const DEFAULT_REPORT_DIR = 'rag-reports'

/**
 * Root directory for reports. Only the operator can change it (environment
 * variable); tool arguments must stay inside it.
 */
export function getReportRoot(): string {
  return resolve(process.env.RAG_REPORT_OUTPUT_DIR || DEFAULT_REPORT_DIR)
}

/**
 * Whether target is root itself or located below it (string comparison only,
 * symbolic links are not followed).
 */
export function isInside(root: string, target: string): boolean {
  const rel = relative(root, target)
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

/**
 * Reject anything that is not a single path component.
 * Both separators are rejected on every platform.
 */
export function assertPlainName(name: unknown, label: string): asserts name is string {
  if (
    typeof name !== 'string' ||
    name.trim() === '' ||
    name === '.' ||
    name === '..' ||
    /[/\\\0]/.test(name)
  ) {
    throw new Error(`Invalid ${label}: must be a plain name without path separators`)
  }
}

/**
 * Build the report file name: always timestamp-prefixed, always ".md".
 */
export function buildReportFileName(name: string, now = new Date()): string {
  assertPlainName(name, 'report file name')

  const pad = (n: number) => String(n).padStart(2, '0')
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  const extension = name.toLowerCase().endsWith('.md') ? '' : '.md'

  return `${date}_${time}_${name}${extension}`
}

/**
 * Create the output directory and return its absolute path.
 * Throws if it is outside the report root, including via symbolic links
 * located below the root. The root itself may be a symbolic link.
 */
export async function prepareReportDir(outputDir?: string): Promise<string> {
  const root = getReportRoot()
  const target = outputDir ? resolve(outputDir) : root
  const outsideError = () => new Error(
    `output_dir must be inside the report directory '${root}'. ` +
    'Omit output_dir, or set RAG_REPORT_OUTPUT_DIR to change the report directory.'
  )

  if (!isInside(root, target)) {
    throw outsideError()
  }

  await mkdir(root, { recursive: true })
  const realRoot = await realpath(root)

  // Create one level at a time so that nothing is created behind a symbolic
  // link that leaves the root.
  let current = realRoot
  for (const segment of relative(root, target).split(sep).filter(Boolean)) {
    const next = join(current, segment)
    try {
      await mkdir(next)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
    current = await realpath(next)
    if (!isInside(realRoot, current)) {
      throw outsideError()
    }
  }

  return target
}
