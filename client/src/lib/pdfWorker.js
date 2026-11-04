import * as pdfjsLib from 'pdfjs-dist';

// Use local copied worker in public folder or fallback
pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';

export { pdfjsLib };

