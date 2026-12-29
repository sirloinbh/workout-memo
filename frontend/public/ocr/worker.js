// Starts the Tesseract worker with the files the app serves (#730). The build gives those files hashed names,
// so src/ocr.ts passes their addresses in the query. The CSP lets importScripts load this app's own files only.
/* global self, importScripts */
const files = new URLSearchParams(self.location.search);

importScripts(files.get('core'));
// The worker script keeps a TesseractCore that is already defined instead of loading one itself.
const createCore = self.TesseractCore;
self.TesseractCore = (options) => {
  const core = createCore({ ...options, locateFile: () => files.get('wasm') });
  // Tesseract does not report an engine that fails to start, and the page would wait forever.
  // An uncaught error reaches the page as the worker's error event.
  core.catch((error) =>
    setTimeout(() => {
      throw error;
    }),
  );
  return core;
};

importScripts(files.get('worker'));
