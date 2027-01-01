import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { TemplateEngine } from '../core/template-engine'
import { buildReportFileName, isInside, prepareReportDir } from '../utils/report-path'

let tmp: string
let root: string
const savedEnv = process.env.RAG_REPORT_OUTPUT_DIR

beforeEach(async () => {
  tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'lkrag-report-')))
  root = path.join(tmp, 'reports')
  process.env.RAG_REPORT_OUTPUT_DIR = root
})

afterEach(async () => {
  if (savedEnv === undefined) delete process.env.RAG_REPORT_OUTPUT_DIR
  else process.env.RAG_REPORT_OUTPUT_DIR = savedEnv
  await fs.rm(tmp, { recursive: true, force: true })
})

describe('isInside', () => {
  it('compares whole path components', () => {
    expect(isInside('/a/reports', '/a/reports')).toBe(true)
    expect(isInside('/a/reports', '/a/reports/..sub')).toBe(true)
    expect(isInside('/a/reports', '/a/reports-evil')).toBe(false)
    expect(isInside('/a/reports', '/a')).toBe(false)
  })
})

describe('buildReportFileName', () => {
  const now = new Date(2027, 0, 2, 3, 4, 5)

  it('adds the timestamp and forces .md', () => {
    expect(buildReportFileName('a.md', now)).toBe('20270102_030405_a.md')
    expect(buildReportFileName('v1..v2', now)).toBe('20270102_030405_v1..v2.md')
    expect(buildReportFileName('evil.sh', now)).toBe('20270102_030405_evil.sh.md')
  })

  it.each(['../a.md', '/../../a.md', 'x/../../a.md', 'x\\..\\a.md', '..', '.', ' ', 'a\0.md'])(
    'rejects %j', name => {
      expect(() => buildReportFileName(name, now)).toThrow('Invalid report file name')
    })
})

describe('prepareReportDir', () => {
  it('defaults to the root and allows nested subdirectories', async () => {
    expect(await prepareReportDir()).toBe(root)
    const sub = path.join(root, 'a', 'b')
    expect(await prepareReportDir(sub)).toBe(sub)
    expect((await fs.stat(sub)).isDirectory()).toBe(true)
  })

  it('rejects directories outside the root without creating them', async () => {
    for (const dir of [path.join(tmp, 'other'), `${root}-evil`, path.join(root, '..', 'up')]) {
      await expect(prepareReportDir(dir)).rejects.toThrow('must be inside')
    }
    expect(await fs.readdir(tmp)).toEqual([])
  })

  it('rejects symbolic links that leave the root, creating nothing behind them', async () => {
    const outside = path.join(tmp, 'outside')
    await fs.mkdir(outside)
    await fs.mkdir(root)
    await fs.symlink(outside, path.join(root, 'link'))
    await expect(prepareReportDir(path.join(root, 'link', 'sub'))).rejects.toThrow('must be inside')
    expect(await fs.readdir(outside)).toEqual([])
  })

  it('allows the root itself to be a symbolic link', async () => {
    const real = path.join(tmp, 'real')
    await fs.mkdir(real)
    await fs.symlink(real, root)
    await prepareReportDir(path.join(root, 'sub'))
    expect(await fs.readdir(real)).toEqual(['sub'])
  })
})

describe('TemplateEngine confinement', () => {
  let engine: TemplateEngine
  const variables = { query: 'q' }

  beforeEach(async () => {
    const templates = path.join(tmp, 'templates')
    await fs.mkdir(templates)
    await fs.writeFile(path.join(templates, 'basic.md'), '{{query}}')
    await fs.writeFile(path.join(tmp, 'secret.md'), 'secret')
    engine = new TemplateEngine(templates)
  })

  it('writes normal reports inside the root', async () => {
    const { filePath } = await engine.generateAnswerV2({ template: 'basic', variables, fileName: 'ok.md' })
    expect(path.dirname(filePath)).toBe(root)
    expect(path.basename(filePath)).toMatch(/^\d{8}_\d{6}_ok\.md$/)
    expect(await fs.readFile(filePath, 'utf-8')).toBe('q')
  })

  it('rejects escapes through create_rag_report and generate_report', async () => {
    const fileName = 'x/../../evil.sh'
    const outputDir = path.join(tmp, 'other')
    await expect(engine.generateAnswerV2({ template: 'basic', variables, fileName })).rejects.toThrow('Invalid report file name')
    await expect(engine.generateAnswerV2({ template: 'basic', variables, outputDir })).rejects.toThrow('must be inside')
    await expect(engine.generateReport('q', 's', [], { fileName })).rejects.toThrow('Invalid report file name')
    await expect(engine.generateReport('q', 's', [], { outputDir })).rejects.toThrow('must be inside')
    expect((await fs.readdir(tmp)).sort()).toEqual(['secret.md', 'templates'])
  })

  it('rejects template names that are paths', async () => {
    await expect(engine.generateAnswerV2({ template: '../secret', variables })).rejects.toThrow('Invalid template name')
    await expect(engine.getTemplateMetadata('../secret')).rejects.toThrow('Invalid template name')
  })
})
