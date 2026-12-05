import { z } from 'zod';
export const recognitionModels = {
  base: {
    label: 'Base multilingual · 142 MiB · lighter',
    file: 'ggml-base.bin',
    sha1: '465707469ff3a37a2b9b8d8f89f2f99de7299dac',
    maxBytes: 160 * 1024 * 1024,
  },
  small: {
    label: 'Small multilingual · 466 MiB · better Urdu, slower',
    file: 'ggml-small.bin',
    sha1: '55356645c2b361a969dfd0ef2c5a50d530afd8d5',
    maxBytes: 500 * 1024 * 1024,
  },
} as const;
export const voiceSettingsSchema = z.object({
  model: z.enum(['base', 'small']).default('base'),
  inputLanguage: z.enum(['auto', 'en', 'ur']).default('auto'),
  outputLanguage: z.enum(['auto', 'en', 'ur']).default('auto'),
  autoRead: z.boolean().default(false),
});
export type VoiceSettings = z.infer<typeof voiceSettingsSchema>;
export const defaultVoiceSettings = voiceSettingsSchema.parse({});
export type VoiceStatus = {
  supported: boolean;
  engineReady: boolean;
  installed: ('base' | 'small')[];
  busy: 'download' | 'transcribe' | 'speak' | null;
  completed: number;
  total: number;
  error: string | null;
  settings: VoiceSettings;
};
export const voiceCommands = {
  'voice.microphone': z.object({ mode: z.enum(['dictation', 'conversation']).optional() }),
  'voice.status': z.object({}),
  'voice.settings': voiceSettingsSchema,
  'voice.download': z.object({ model: z.enum(['base', 'small']) }),
  'voice.cancel': z.object({}),
  'voice.transcribe': z.object({
    pcm: z
      .string()
      .min(1)
      .max(2560000)
      .regex(/^[A-Za-z0-9+/]*={0,2}$/),
    language: z.enum(['auto', 'en', 'ur']),
  }),
  'voice.speak': z.object({
    text: z.string().trim().min(1).max(2000),
    language: z.enum(['auto', 'en', 'ur']),
  }),
};
export function speechSegments(
  text: string,
  language: 'auto' | 'en' | 'ur',
): { text: string; language: 'en' | 'ur' }[] {
  const clean = text
    .replace(/```[\s\S]*?(?:```|$)/g, ' Code block omitted. ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*#_`>|]/g, ' ')
    .trim();
  if (language !== 'auto') return [{ text: clean, language }];
  // Switch engines by script, including English phrases embedded in Urdu. Roman Urdu needs explicit Urdu mode.
  const parts =
    clean.match(
      /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff][\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\s\d،۔؟!]*|[^\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]+/g,
    ) ?? [];
  return parts
    .filter((t) => t.trim())
    .slice(0, 120)
    .map((t) => ({ text: t, language: /[\u0600-\u06ff]/.test(t) ? 'ur' : 'en' }));
}
