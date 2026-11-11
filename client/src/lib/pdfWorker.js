import * as pdfjsLib from 'pdfjs-dist';
// Vite emits the worker as a hashed asset that always matches the installed pdf.js version.
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export { pdfjsLib };
