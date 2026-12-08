let pdfjsPromise: Promise<typeof import('pdfjs-dist/legacy/build/pdf.min.mjs')> | null = null;
let workerModulePromise: Promise<typeof import('pdfjs-dist/legacy/build/pdf.worker.min.mjs')> | null = null;

export interface PdfPageText {
  page: number;
  text: string;
}

function normalizePdfText(text: string) {
  return text
    .replace(/\u0000/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractPdfPages(buffer: ArrayBuffer): Promise<PdfPageText[]> {
  const pdfjs = pdfjsPromise ?? import('pdfjs-dist/legacy/build/pdf.min.mjs');
  pdfjsPromise = pdfjs;
  const lib = await pdfjs;

  workerModulePromise ??= import('pdfjs-dist/legacy/build/pdf.worker.min.mjs');
  const workerModule = await workerModulePromise;
  (globalThis as typeof globalThis & { pdfjsWorker?: unknown }).pdfjsWorker = workerModule;

  let task: ReturnType<typeof lib.getDocument>;
  const NativeWorker = globalThis.Worker;
  const nativeWarn = console.warn;
  try {
    // PDF.js normally creates a module Worker. A file:// single-file build cannot
    // reliably construct that worker, so we explicitly use its main-thread fake
    // worker path while keeping all parsing local and offline.
    (globalThis as typeof globalThis & { Worker: typeof Worker }).Worker = class DisabledWorker {
      constructor() { throw new Error('PDF worker disabled for offline mode'); }
    } as unknown as typeof Worker;
    console.warn = (...args: unknown[]) => {
      if (String(args[0] ?? '').includes('Setting up fake worker')) return;
      nativeWarn(...args);
    };
    task = lib.getDocument({
      data: new Uint8Array(buffer),
      useWorkerFetch: false,
      isEvalSupported: false,
      disableFontFace: true,
      verbosity: 0,
    });
  } finally {
    globalThis.Worker = NativeWorker;
    console.warn = nativeWarn;
  }

  const pdf = await task.promise;
  const pages: PdfPageText[] = [];
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        text += item.str;
        if ('hasEOL' in item && item.hasEOL) text += '\n';
        else text += ' ';
      }
      const normalized = normalizePdfText(text);
      if (normalized.length >= 6) pages.push({ page: pageNumber, text: normalized });
      page.cleanup();
    }
  } finally {
    await pdf.destroy();
  }

  if (!pages.length) {
    throw new Error('PDF 中没有识别到可复制文字。它可能是扫描件或纯图片 PDF，请先进行 OCR，或改用包含文字层的文件。');
  }
  return pages;
}