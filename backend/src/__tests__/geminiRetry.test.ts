import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  callGeminiWithRetry,
  DEFAULT_GEMINI_FALLBACK_MODELS,
  isTransientGeminiError,
  resetGeminiModelCooldowns,
  toFriendlyGeminiError,
} from '../services/geminiRetry.js';
import {
  buildFastVisionThinkingConfig,
  normalizeExtractedCard,
} from '../services/geminiVision.service.js';
import { HttpError } from '../middleware/errorHandler.js';

const noopSleep = async () => {};

describe('geminiRetry', () => {
  beforeEach(() => {
    resetGeminiModelCooldowns();
  });

  it('能準確辨識 Google 503 UNAVAILABLE / high demand 暫時性錯誤', () => {
    const err = new Error(
      'got status: 503 Service Unavailable. {"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
    );
    assert.equal(isTransientGeminiError(err), true);

    const friendly = toFriendlyGeminiError(err, '名片 AI 辨識', 'gemini-3.5-flash-lite');
    assert.ok(friendly instanceof HttpError);
    assert.equal(friendly.statusCode, 503);
    assert.match(friendly.message, /尖峰忙碌中/);
    assert.match(friendly.message, /\[503 · gemini-3\.5-flash-lite\]/);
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
        includeDefaultFallbacks: false,
        maxAttemptsPerModel: 3,
        retryDelaysMs: [800, 1600],
        sleep: async (ms) => {
          waited.push(ms);
        },
      }
    );

    assert.deepEqual(result, { ok: true, model: 'gemini-3.5-flash-lite' });
    assert.equal(calls, 3);
    assert.deepEqual(waited, [800, 1600]);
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
        includeDefaultFallbacks: false,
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

  it('免設定環境變數：內建多模型逃生梯與 3 分鐘熔斷快取生效（第二次直接走健康模型）', async () => {
    const firstCallModels: string[] = [];
    const first = await callGeminiWithRetry(
      async (model) => {
        firstCallModels.push(model);
        if (model === 'gemini-3.5-flash-lite') {
          throw new Error('503 UNAVAILABLE high demand');
        }
        return `ok:${model}`;
      },
      {
        primaryModel: 'gemini-3.5-flash-lite',
        maxAttemptsPerModel: 1,
        sleep: noopSleep,
      }
    );

    assert.equal(first, `ok:${DEFAULT_GEMINI_FALLBACK_MODELS[0]}`);
    assert.deepEqual(firstCallModels, [
      'gemini-3.5-flash-lite',
      DEFAULT_GEMINI_FALLBACK_MODELS[0],
    ]);

    // 第二次掃描：因主模型已在冷卻期內，應直接呼叫健康備援模型，零浪費！
    const secondCallModels: string[] = [];
    const second = await callGeminiWithRetry(
      async (model) => {
        secondCallModels.push(model);
        return `ok:${model}`;
      },
      {
        primaryModel: 'gemini-3.5-flash-lite',
        maxAttemptsPerModel: 1,
        sleep: noopSleep,
      }
    );

    assert.equal(second, `ok:${DEFAULT_GEMINI_FALLBACK_MODELS[0]}`);
    assert.deepEqual(secondCallModels, [DEFAULT_GEMINI_FALLBACK_MODELS[0]]);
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
        includeDefaultFallbacks: false,
        maxAttemptsPerModel: 3,
        sleep: noopSleep,
      }
    );

    assert.equal(result, 'backup-model');
    assert.deepEqual(calledModels, ['old-model', 'backup-model']);
  });

  it('所有重試皆 503 時拋出乾淨繁中 HttpError(503)，附精簡錯誤碼且不外洩原始 JSON', async () => {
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
            includeDefaultFallbacks: false,
            maxAttemptsPerModel: 2,
            sleep: noopSleep,
          }
        ),
      (err: unknown) => {
        assert.ok(err instanceof HttpError);
        assert.equal(err.statusCode, 503);
        assert.match(err.message, /Google AI 伺服器目前尖峰忙碌中/);
        assert.match(err.message, /\[503 · gemini-3\.5-flash-lite\]/);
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
            includeDefaultFallbacks: false,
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

  it('單次呼叫逾時（attemptTimeoutMs）會立即標記冷卻並切換至下一個快速備援模型', async () => {
    const calledModels: string[] = [];
    const result = await callGeminiWithRetry(
      async (model) => {
        calledModels.push(model);
        if (model === 'slow-model') {
          await new Promise((r) => setTimeout(r, 150));
          return 'too-late';
        }
        return `fast:${model}`;
      },
      {
        primaryModel: 'slow-model',
        fallbackModels: ['fast-model'],
        includeDefaultFallbacks: false,
        maxAttemptsPerModel: 2,
        attemptTimeoutMs: 30,
        sleep: noopSleep,
      }
    );

    assert.equal(result, 'fast:fast-model');
    assert.deepEqual(calledModels, ['slow-model', 'fast-model']);
  });

  it('buildFastVisionThinkingConfig 僅對 Gemini 2.5 Flash 系列關閉思考，並於略過 raw_ocr_text 時自動組裝搜尋索引', () => {
    assert.deepEqual(buildFastVisionThinkingConfig('gemini-2.5-flash-lite'), {
      thinkingBudget: 0,
      includeThoughts: false,
    });
    assert.deepEqual(buildFastVisionThinkingConfig('gemini-2.5-flash'), {
      thinkingBudget: 0,
      includeThoughts: false,
    });
    assert.equal(buildFastVisionThinkingConfig('gemini-2.0-flash'), undefined);

    const card = normalizeExtractedCard({
      full_name: '林劍鑫',
      company_name: '超湛國際生技事業股份有限公司',
      titles: ['總經理'],
      raw_ocr_text: null,
      ai_confidence: 0.94,
    });
    assert.ok(card.raw_ocr_text?.includes('林劍鑫'));
    assert.ok(card.raw_ocr_text?.includes('超湛國際生技事業股份有限公司'));
  });
});
