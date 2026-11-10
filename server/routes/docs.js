import express from 'express';
import { buildOpenApi } from '../http/openapi.js';

const router = express.Router();

// GET /api/v1/openapi.json — machine-readable API description
router.get('/openapi.json', (req, res) => {
  res.json(buildOpenApi(`${req.protocol}://${req.get('host')}`));
});

export default router;

/** GET /api/docs — human-readable reference (Redoc, loaded from a CDN at a pinned version). */
export function docsPage(req, res) {
  res.type('html').send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>SuperShelf API reference</title>
  <style>body { margin: 0; }</style>
</head>
<body>
  <redoc spec-url="/api/v1/openapi.json" hide-hostname></redoc>
  <script src="https://cdn.jsdelivr.net/npm/redoc@2.1.5/bundles/redoc.standalone.js"></script>
</body>
</html>`);
}
