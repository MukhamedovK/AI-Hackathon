import swaggerUi from 'swagger-ui-dist';
import { openapi } from './openapi.js';

const assets = swaggerUi.getAbsoluteFSPath();
const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>MarketWatch API documentation</title>
  <link rel="stylesheet" href="/api/docs/swagger-ui.css">
  <script src="/api/docs/swagger-ui-bundle.js" defer></script>
  <script src="/api/docs/init.js" defer></script>
</head>
<body><div id="swagger-ui"></div></body>
</html>`;
const init = `SwaggerUIBundle({
  url: '/api/openapi.json',
  dom_id: '#swagger-ui',
  deepLinking: true,
  withCredentials: true,
  validatorUrl: null
});`;

export function mountSwagger(app) {
  app.get('/api/openapi.json', (req, res) => res.json(openapi));
  app.get('/api/docs', (req, res) => res.type('html').send(html));
  app.get('/api/docs/init.js', (req, res) => res.type('js').send(init));
  app.get('/api/docs/swagger-ui.css', (req, res) => res.sendFile('swagger-ui.css', { root: assets }));
  app.get('/api/docs/swagger-ui-bundle.js', (req, res) => res.sendFile('swagger-ui-bundle.js', { root: assets }));
}
