import { Injectable, inject } from '@angular/core';
import { Functions, httpsCallable } from '@angular/fire/functions';

export type GeminiGenerateParams = {
  model?: string;
  contents: unknown[];
  generationConfig?: Record<string, unknown>;
};

@Injectable({ providedIn: 'root' })
export class GeminiCloudService {
  private readonly functions = inject(Functions);

  /**
   * Calls Cloud Function `geminiGenerateContent` (authenticated). Returns response text.
   */
  async generateContent(params: GeminiGenerateParams): Promise<string> {
    const fn = httpsCallable<GeminiGenerateParams, { text: string }>(
      this.functions,
      'geminiGenerateContent'
    );
    const res = await fn(params);
    const text = res.data?.text;
    return typeof text === 'string' ? text : '';
  }
}
