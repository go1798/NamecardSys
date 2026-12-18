import { GoogleGenAI, Type, type Schema } from '@google/genai';
import { env } from '../config/env.js';
import type { NoteType, VoiceSummaryResult } from '../types/index.js';
import { callGeminiWithRetry } from './geminiRetry.js';

const VOICE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    transcript: {
      type: Type.STRING,
      description: '完整忠實的繁體中文逐字稿',
    },
    summary: {
      type: Type.STRING,
      description: '精簡條列式商務互動重點摘要（適合直接寫入 CRM 跟進紀錄）',
    },
    suggested_note_type: {
      type: Type.STRING,
      enum: ['meeting', 'call', 'negotiation', 'followup', 'general'],
      description: '最適合的互動類型',
    },
    next_followup_date: {
      type: Type.STRING,
      nullable: true,
      description: '若語音有提到下次聯繫或截止日期，依今日日期換算為 YYYY-MM-DD；沒提到回傳 null',
    },
    detected_gift: {
      type: Type.OBJECT,
      nullable: true,
      description: '若語音明確提到送禮或收禮，抽取出來；沒有提到回傳 null',
      properties: {
        direction: { type: Type.STRING, enum: ['sent', 'received'] },
        occasion: { type: Type.STRING },
        gift_name: { type: Type.STRING },
        estimated_value: { type: Type.INTEGER, nullable: true },
      },
      required: ['direction', 'occasion', 'gift_name', 'estimated_value'],
    },
  },
  required: ['transcript', 'summary', 'suggested_note_type', 'next_followup_date', 'detected_gift'],
};

export class VoiceService {
  private client: GoogleGenAI | null = null;

  private getClient(): GoogleGenAI {
    if (!env.GEMINI_API_KEY) {
      throw new Error('未設定 GEMINI_API_KEY，無法進行語音轉文字與 AI 摘要');
    }
    if (!this.client) {
      this.client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    }
    return this.client;
  }

  public async summarizeAudio(
    buffer: Buffer,
    mimeType: string,
    contactContext?: string
  ): Promise<VoiceSummaryResult> {
    const ai = this.getClient();
    const todayIso = new Date().toISOString().slice(0, 10);

    const prompt = `請將以下商務語音備忘錄轉為繁體中文（台灣用語）逐字稿，並整理成精簡的互動跟進摘要。
今天日期為：${todayIso}（若語音提到「明天」「下週三」「月底前」，請準確換算為 YYYY-MM-DD 填入 next_followup_date；沒提到請回傳 null）。
${contactContext ? `對象背景：${contactContext}` : ''}
若語音有提到「送禮」或「收到禮品」，也請一併抽取至 detected_gift；沒提到請回傳 null。嚴禁腦補未說出的事實。`;

    const normalizedMime = mimeType.split(';')[0] || 'audio/webm';

    const response = await callGeminiWithRetry(
      (model) =>
        ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: normalizedMime,
                    data: buffer.toString('base64'),
                  },
                },
              ],
            },
          ],
          config: {
            temperature: 0.15,
            responseMimeType: 'application/json',
            responseSchema: VOICE_RESPONSE_SCHEMA,
          },
        }),
      { contextLabel: '語音 AI 摘要' }
    );

    const text = response.text;
    if (!text) {
      throw new Error('Gemini 語音辨識回傳空白');
    }

    const parsed = JSON.parse(text) as Partial<VoiceSummaryResult>;
    const validTypes: NoteType[] = ['meeting', 'call', 'negotiation', 'followup', 'general'];
    const noteType: NoteType = validTypes.includes(parsed.suggested_note_type as NoteType)
      ? (parsed.suggested_note_type as NoteType)
      : 'general';

    const nextDate =
      typeof parsed.next_followup_date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(parsed.next_followup_date)
        ? parsed.next_followup_date
        : null;

    return {
      transcript: parsed.transcript?.trim() || '',
      summary: parsed.summary?.trim() || parsed.transcript?.trim() || '',
      suggested_note_type: noteType,
      next_followup_date: nextDate,
      detected_gift: parsed.detected_gift ?? null,
    };
  }
}

export const voiceService = new VoiceService();
