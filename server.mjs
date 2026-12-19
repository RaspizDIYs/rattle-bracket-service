import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { resolve } from 'node:path';

const binary = resolve(process.env.BRACKET_BIN || './bazel-bin/bracket');
const port = Number(process.env.PORT ?? 8080);
const host = '127.0.0.1';
let pending = 0;

const server = createServer({ headersTimeout: 5000, requestTimeout: 10000 }, (req, res) => {
  const reply = (code, body, extra = {}) => {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', ...extra });
    res.end(JSON.stringify(body));
  };

  if (req.method !== 'GET') return reply(405, { error: 'method_not_allowed' }, { allow: 'GET' });
  if (req.url === '/healthz') return reply(200, { ok: true });

  const [path] = req.url.split('?', 1);
  if (path !== '/v1/brackets') return reply(404, { error: 'not_found' });
  const match = /^\/v1\/brackets\?teams=([1-9][0-9]{0,2})$/.exec(req.url);
  const teams = match ? Number(match[1]) : 0;
  if (teams < 2 || teams > 256) return reply(400, { error: 'teams must be an integer from 2 to 256' });
  if (pending >= 4) return reply(503, { error: 'busy' });

  pending++;
  execFile(binary, [String(teams)], { timeout: 2000, killSignal: 'SIGKILL', maxBuffer: 128 * 1024 }, (err, stdout) => {
    pending--;
    if (err) return reply(502, { error: 'generator_unavailable' });
    let body;
    try {
      body = JSON.parse(stdout);
    } catch {
      return reply(502, { error: 'invalid_generator_output' });
    }
    reply(200, body);
  });
});

server.listen(port, host, () => console.log(`Listening on http://${host}:${server.address().port}`));
