import React from 'react';
import SuperShelfViewer from '../Viewer/SuperShelfViewer';

export default function StandaloneViewerPage({ documentId }) {
  // Parse URL query params
  const urlParams = new URLSearchParams(window.location.search);
  const token = urlParams.get('token') || null;
  const darkMode = urlParams.get('darkMode') === 'true'; // light unless the embed asks for dark
  const allowDownload = urlParams.has('allowDownload') ? urlParams.get('allowDownload') === 'true' : null;
  const allowPrint = urlParams.has('allowPrint') ? urlParams.get('allowPrint') === 'true' : null;
  const watermark = urlParams.get('watermark') || null;
  const isEmbedded = urlParams.get('embedded') === 'true' || window.self !== window.top;

  return (
    <div className="w-screen h-screen overflow-hidden bg-canvas">
      <SuperShelfViewer
        documentId={documentId}
        token={token}
        darkModeDefault={darkMode}
        allowDownloadOverride={allowDownload}
        allowPrintOverride={allowPrint}
        watermarkOverride={watermark}
        isEmbedded={isEmbedded}
      />
    </div>
  );
}
