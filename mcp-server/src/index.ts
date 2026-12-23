#!/usr/bin/env node
import readline from 'node:readline';
import { NcsAssistantClient } from './client.js';
import { NcsMcpServer, type JsonRpcRequest } from './server.js';

const apiBaseUrl =
  process.env.NCS_API_BASE_URL || 'https://namecard-sys-api.onrender.com/api';
const apiKey = process.env.NCS_API_KEY || '';

const client = new NcsAssistantClient({ apiBaseUrl, apiKey });
const server = new NcsMcpServer(client);

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let req: JsonRpcRequest;
  try {
    req = JSON.parse(trimmed) as JsonRpcRequest;
  } catch {
    process.stdout.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      })}\n`
    );
    return;
  }

  void server
    .handleMessage(req)
    .then((resp) => {
      if (resp) {
        process.stdout.write(`${JSON.stringify(resp)}\n`);
      }
    })
    .catch((err) => {
      process.stderr.write(`[ncs-namecard-mcp] unhandled error: ${String(err)}\n`);
      if (req.id !== undefined) {
        process.stdout.write(
          `${JSON.stringify({
            jsonrpc: '2.0',
            id: req.id ?? null,
            error: { code: -32603, message: 'Internal error' },
          })}\n`
        );
      }
    });
});

process.stderr.write(`[ncs-namecard-mcp] ready (endpoint=${apiBaseUrl})\n`);
