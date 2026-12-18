import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  callGeminiWithRetry,
  isTransientGeminiError,
  toFriendlyGeminiError,
} from '../services/geminiRetry.js';
import { HttpError } from '../middleware/errorHandler.js';

const noopSleep = async () => {};

describe('geminiRetry', () => {
  it('能準確辨識 Google 503 UNAVAILABLE / high demand 暫時性錯誤', () => {
    const err = new Error(
      'got status: 503 Service Unavailable. {"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
    );
    assert.equal(isTransientGeminiError(err), true);

    const friendly = toFriendlyGeminiError(err, '名片 AI 辨識');
    assert.ok(friendly instanceof HttpError);
    assert.equal(friendly.statusCode, 503);
    assert.match(friendly.message, /尖峰忙碌中/);
    assert.equal(friendly.message.includes('{"error"'), false);
  });

  it('遇到 503 暫時過載會自動重試，並於後續成功回傳結果', async () => {
    let calls = 0;
    const waited: number[] = [];

    const result = await callGeminiWithRetry(
      async (model) => {
        calls += 1;
        if (calls < 3) {
          throw new Error(`got status: 503 Service Unavailable on ${model}`);
        }
        return { ok: true, model };
      },
      {
        primaryModel: 'gemini-3.5-flash-lite',
        fallbackModels: [],
        maxAttemptsPerModel: 3,
        retryDelaysMs: [1200, 2500],
        sleep: async (ms) => {
          waited.push(ms);
        },
      }
    );

    assert.deepEqual(result, { ok: true, model: 'gemini-3.5-flash-lite' });
    assert.equal(calls, 3);
    assert.deepEqual(waited, [1200, 2500]);
  });

  it('主模型連續 503 後會自動切換至備援模型並成功', async () => {
    const calledModels: string[] = [];

    const result = await callGeminiWithRetry(
      async (model) => {
        calledModels.push(model);
        if (model === 'gemini-3.5-flash-lite') {
          throw new Error('503 UNAVAILABLE high demand');
        }
        return `success:${model}`;
      },
      {
        primaryModel: 'gemini-3.5-flash-lite',
        fallbackModels: ['gemini-2.5-flash-lite'],
        maxAttemptsPerModel: 2,
        sleep: noopSleep,
      }
    );

    assert.equal(result, 'success:gemini-2.5-flash-lite');
    assert.deepEqual(calledModels, [
      'gemini-3.5-flash-lite',
      'gemini-3.5-flash-lite',
      'gemini-2.5-flash-lite',
    ]);
  });

  it('主模型 404 不可用時會立刻切換至備援模型，不浪費重試時間', async () => {
    const calledModels: string[] = [];

    const result = await callGeminiWithRetry(
      async (model) => {
        calledModels.push(model);
        if (model === 'old-model') {
          throw new Error('404 NOT_FOUND: model no longer available');
        }
        return model;
      },
      {
        primaryModel: 'old-model',
        fallbackModels: ['backup-model'],
        maxAttemptsPerModel: 3,
        sleep: noopSleep,
      }
    );

    assert.equal(result, 'backup-model');
    assert.deepEqual(calledModels, ['old-model', 'backup-model']);
  });

  it('所有重試皆 503 時拋出乾淨繁中 HttpError(503)，不外洩原始 JSON', async () => {
    await assert.rejects(
      () =>
        callGeminiWithRetry(
          async () => {
            throw new Error(
              'got status: 503 Service Unavailable. {"error":{"code":503,"message":"high demand","status":"UNAVAILABLE"}}'
            );
          },
          {
            primaryModel: 'gemini-3.5-flash-lite',
            fallbackModels: [],
            maxAttemptsPerModel: 2,
            sleep: noopSleep,
          }
        ),
      (err: unknown) => {
        assert.ok(err instanceof HttpError);
        assert.equal(err.statusCode, 503);
        assert.match(err.message, /Google AI 伺服器目前尖峰忙碌中/);
        assert.equal(err.message.includes('UNAVAILABLE'), false);
        return true;
      }
    );
  });

  it('非暫時性權限錯誤（403）不會重複重試，立即回傳友善提示', async () => {
    let calls = 0;

    await assert.rejects(
      () =>
        callGeminiWithRetry(
          async () => {
            calls += 1;
            throw new Error('403 PERMISSION_DENIED API_KEY_INVALID');
          },
          {
            primaryModel: 'gemini-3.5-flash-lite',
            fallbackModels: [],
            maxAttemptsPerModel: 3,
            sleep: noopSleep,
          }
        ),
      (err: unknown) => {
        assert.ok(err instanceof HttpError);
        assert.equal(err.statusCode, 502);
        assert.match(err.message, /金鑰驗證異常/);
        return true;
      }
    );

    assert.equal(calls, 1);
  });
});
