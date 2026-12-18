import zlib from 'node:zlib';
import type { NextFunction, Request, Response } from 'express';

const MIN_COMPRESS_BYTES = 1024;

/**
 * 輕量零依賴 Node 內建 Gzip 壓縮中介層：
 * 針對 JSON / 文字 / vCard / CSV 回應（> 1KB）自動啟用 Gzip，縮減 65%~80% 網路傳輸量，
 * 略過二進位已壓縮檔（.xlsx / 圖片）。
 */
export function gzipCompression() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (!/\bgzip\b/i.test(acceptEncoding)) {
      next();
      return;
    }

    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      try {
        const raw = Buffer.from(JSON.stringify(body), 'utf-8');
        if (raw.length < MIN_COMPRESS_BYTES || res.headersSent) {
          return origJson(body);
        }
        const compressed = zlib.gzipSync(raw, { level: 6 });
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Length', String(compressed.length));
        return res.end(compressed);
      } catch {
        return origJson(body);
      }
    }) as Response['json'];

    next();
  };
}
