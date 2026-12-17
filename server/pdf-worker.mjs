import { fileURLToPath } from 'node:url'
import { parentPort, workerData } from 'node:worker_threads'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

const task = getDocument({
  standardFontDataUrl: fileURLToPath(
    new URL(
      '../../standard_fonts/',
      import.meta.resolve('pdfjs-dist/legacy/build/pdf.mjs'),
    ),
  ).replaceAll('\\', '/'),
  data: new Uint8Array(workerData),
  isEvalSupported: false,
  disableFontFace: true,
  useSystemFonts: false,
  stopAtErrors: true,
  maxImageSize: 0,
})
try {
  const pdf = await task.promise
  if (pdf.numPages > 10) throw Error('Page limit')
  const lines = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const text = await page.getTextContent()
    let current = ''
    for (const part of text.items) {
      current += part.str ?? ''
      if (current.length > 400) throw Error('Long row')
      if (part.hasEOL) {
        if (current.trim()) lines.push(current.trim())
        current = ''
      }
    }
    if (current.trim()) lines.push(current.trim())
    if (lines.length > 101) throw Error('Too many rows')
  }
  parentPort.postMessage(lines)
} finally {
  await task.destroy()
}
