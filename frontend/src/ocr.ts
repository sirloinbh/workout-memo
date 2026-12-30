import workerUrl from 'tesseract.js/dist/worker.min.js?url';
// tesseract.js-core is a dependency of tesseract.js, so its version always fits. This is the SIMD build:
// every browser that Tailwind CSS 4 supports (Safari 16.4, Chrome 111, Firefox 128) runs it.
import coreUrl from 'tesseract.js-core/tesseract-core-simd-lstm.js?url';
import wasmUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm?url';

// Photos are read in this browser with Tesseract; the image is never uploaded or kept.
// Without these paths the library loads its files from a CDN, which the CSP refuses (#730).
export async function recognizeText(photo: File) {
  const { createWorker } = await import('tesseract.js');
  const files = new URLSearchParams({ core: coreUrl, wasm: wasmUrl, worker: workerUrl });
  try {
    const worker = await createWorker('kor+eng', undefined, {
      workerPath: `/ocr/worker.js?${files}`,
      workerBlobURL: false,
      langPath: '/ocr',
    });
    try {
      return (await worker.recognize(photo)).data.text;
    } finally {
      await worker.terminate();
    }
  } catch (e) {
    // Tesseract rejects with a plain string, or with nothing when a file did not load.
    throw e instanceof Error
      ? e
      : new Error(typeof e === 'string' && e ? e : 'the text reader did not start', { cause: e });
  }
}
