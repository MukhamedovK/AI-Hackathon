import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../src/app.js';

const app = createApp({ corsOrigins: [] });
const template = (path) => path.replace(/:(\w+)/g, '{$1}').replace(/\/$/, '');

function routeOperations(stack, prefix = '') {
  return stack.flatMap(({ route }) => route
    ? Object.keys(route.methods).map((method) => method + ' ' + template(prefix + route.path))
    : []);
}

test('Swagger serves the OpenAPI document and assets and covers the Express routes', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const [ui, spec, css, script, init, health] = await Promise.all([
    '/api/docs', '/api/openapi.json', '/api/docs/swagger-ui.css',
    '/api/docs/swagger-ui-bundle.js', '/api/docs/init.js', '/api/health',
  ].map((path) => fetch(origin + path)));

  for (const response of [ui, spec, css, script, init, health]) assert.equal(response.status, 200, response.url);
  assert.match(ui.headers.get('content-security-policy'), /script-src 'self'/);
  assert.match(await ui.text(), /src="\/api\/docs\/init\.js"/);
  assert.match(css.headers.get('content-type'), /text\/css/);
  assert.match(script.headers.get('content-type'), /javascript/);
  await Promise.all([css.arrayBuffer(), script.arrayBuffer()]);
  assert.match(await init.text(), /url: '\/api\/openapi\.json'/);
  assert.deepEqual(await health.json(), { status: 'ok' });

  const document = await spec.json();
  assert.equal(document.openapi, '3.0.3');
  assert.deepEqual(document.servers, [{ url: '/api' }]);
  const operations = Object.entries(document.paths).flatMap(([path, entry]) =>
    Object.entries(entry).map(([method, operation]) => ({ path, method, operation })));
  const ids = operations.map(({ operation }) => operation.operationId);
  assert.equal(new Set(ids).size, ids.length, 'operationId values must be unique');

  const candidates = [...new Set(operations.map(({ path }) => '/api' + path.replace(/\{(\w+)\}/g, ':$1')))];
  const documentationRoutes = new Set([
    'get /api/docs', 'get /api/docs/init.js', 'get /api/docs/swagger-ui.css',
    'get /api/docs/swagger-ui-bundle.js', 'get /api/openapi.json',
  ]);
  const expected = routeOperations(app.router.stack).filter((route) => !documentationRoutes.has(route));
  for (const layer of app.router.stack) {
    if (!Array.isArray(layer.handle.stack)) continue;
    // Express stores the matched mount prefix on the layer. Preserve parameter names
    // in the sample paths so a nested router such as product comments can be compared.
    assert.ok(candidates.some((path) => layer.match(path)), 'A mounted router has no corresponding documented path');
    expected.push(...routeOperations(layer.handle.stack, layer.path));
  }
  const actual = operations.map(({ method, path }) => method + ' /api' + path);
  assert.deepEqual(actual.sort(), expected.sort());

  for (const { path, method, operation } of operations) {
    const pathParameters = operation.parameters.filter((parameter) => parameter.in === 'path');
    assert.deepEqual(pathParameters.map(({ name }) => name), [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => name));
    assert.ok(pathParameters.every(({ required }) => required));
    assert.ok(Object.keys(operation.responses).some((status) => /^2\d\d$/.test(status)), method + ' ' + path);
    assert.equal(operation.responses['204']?.content, undefined);
  }

  const serialized = JSON.stringify(document);
  for (const [, schema] of serialized.matchAll(/"#\/components\/schemas\/(\w+)"/g)) {
    assert.ok(schema in document.components.schemas, 'Missing schema ' + schema);
  }
});
