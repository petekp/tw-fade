import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export const rootDir = path.resolve(__dirname, '..')
export const demoDir = path.join(rootDir, 'demo')
export const defaultDemoBasePath = '/tw-fade'

export const demoStaticFiles = [
  'index.html',
  'styles.css',
  'generated-blur.css',
  'demo.css',
  'torph.js',
  'demo-animations.js',
  'demo-controls.js',
  'favicon.ico',
  'favicon.svg',
  'favicon-16.png',
  'favicon-32.png',
  'apple-touch-icon.png',
  'site.webmanifest',
  'og-image.png',
]

export function normalizeBasePath(basePath = defaultDemoBasePath) {
  const trimmed = basePath.trim()
  if (!trimmed || trimmed === '/') return ''
  if (trimmed.split(/[\\/]/).includes('..')) throw new Error('The demo base path cannot leave the output directory')
  return '/' + trimmed.replace(/^\/+|\/+$/g, '')
}

export function rewriteHtmlAssetBase(html, basePath = defaultDemoBasePath) {
  const normalized = normalizeBasePath(basePath)
  const prefix = normalized ? `${normalized}/` : './'
  return html.replace(/\b(href|src)="\.\//g, `$1="${prefix}`)
}

export async function exportDemoStatic({
  outDir,
  basePath = defaultDemoBasePath,
  replaceExisting = false,
} = {}) {
  if (!outDir) throw new Error('exportDemoStatic requires outDir')

  const normalizedBasePath = normalizeBasePath(basePath)
  let targetDir = outDir
  for (const part of normalizedBasePath.split('/')) {
    targetDir = path.join(targetDir, part)
    await fs.mkdir(targetDir, { recursive: true })
    if (!(await fs.lstat(targetDir)).isDirectory()) {
      throw new Error(`Refusing to export through a symlink in ${targetDir}`)
    }
  }

  const writes = []
  for (const name of demoStaticFiles) {
    const source = await fs.readFile(path.join(demoDir, name))
    const contents = name === 'index.html'
      ? Buffer.from(rewriteHtmlAssetBase(source.toString('utf8'), basePath))
      : source
    const file = path.join(targetDir, name)
    const entry = await fs.lstat(file).catch((error) => {
      if (error.code === 'ENOENT') return null
      throw error
    })
    if (entry) {
      if (!entry.isFile() || entry.nlink > 1) throw new Error(`Refusing to replace ${file}`)
      if (contents.equals(await fs.readFile(file))) continue
      if (!replaceExisting) throw new Error(`${file} already exists. Choose a fresh demo output directory.`)
    }
    writes.push({ file, contents, flag: entry ? 'w' : 'wx' })
  }
  for (const { file, contents, flag } of writes) await fs.writeFile(file, contents, { flag })

  return {
    basePath: normalizedBasePath,
    outDir,
    targetDir,
    files: demoStaticFiles.map((fileName) => path.join(targetDir, fileName)),
  }
}
