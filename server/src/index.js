import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { createApp, parseServerConfig } from './app.js';

loadLocalEnv();

const config = parseServerConfig(process.env);
const app = createApp({ config, publicDir: resolve(process.cwd(), 'public') });

const server = createServer(async (nodeRequest, nodeResponse) => {
  try {
    const request = await toWebRequest(nodeRequest);
    const response = await app.handle(request);
    await writeWebResponse(nodeResponse, response);
  } catch (error) {
    nodeResponse.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
    nodeResponse.end(
      JSON.stringify({
        ok: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: error?.message || 'Unknown server error.',
          userMessage: '服务暂时不可用，请稍后重试。',
          retryable: true
        }
      })
    );
  }
});

server.listen(config.port, () => {
  console.log(`ShareYourMap API proxy listening on http://localhost:${config.port}`);
});

async function toWebRequest(nodeRequest) {
  const protocol = 'http';
  const host = nodeRequest.headers.host || `localhost:${process.env.PORT || 5174}`;
  const url = `${protocol}://${host}${nodeRequest.url || '/'}`;
  const method = nodeRequest.method || 'GET';
  const body = method === 'GET' || method === 'HEAD' ? undefined : nodeRequest;

  return new Request(url, {
    method,
    headers: nodeRequest.headers,
    body,
    duplex: body ? 'half' : undefined
  });
}

async function writeWebResponse(nodeResponse, response) {
  nodeResponse.writeHead(response.status, Object.fromEntries(response.headers.entries()));
  const body = response.body ? Buffer.from(await response.arrayBuffer()) : undefined;
  nodeResponse.end(body);
}

function loadLocalEnv() {
  const envPath = resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) {
    return;
  }

  const lines = readFileSync(envPath, 'utf8').split(/\r?\n/);
  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      return;
    }

    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex === -1) {
      return;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim().replace(/^["']|["']$/g, '');
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  });
}
