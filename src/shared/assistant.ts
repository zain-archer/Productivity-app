import { z } from 'zod';
export const localModels = [
  {
    id: 'qwen2.5:1.5b',
    label: 'Qwen 2.5 · 1.5B',
    description: 'Recommended · balanced, CPU-friendly',
    download: 'about 1 GB',
  },
  {
    id: 'llama3.2:1b',
    label: 'Llama 3.2 · 1B',
    description: 'Smaller model · try for quicker replies',
    download: 'about 1.3 GB',
  },
  {
    id: 'qwen2.5:3b',
    label: 'Qwen 2.5 · 3B',
    description: 'More capable · slower on your laptop',
    download: 'about 1.9 GB',
  },
] as const;
export const localModelSchema = z.enum(['qwen2.5:1.5b', 'llama3.2:1b', 'qwen2.5:3b']);
export const assistantSettingsSchema = z.object({
  model: localModelSchema,
  threads: z.number().int().min(1).max(6),
  contextTokens: z.union([z.literal(2048), z.literal(4096)]),
  responseTokens: z.union([z.literal(128), z.literal(256), z.literal(512)]),
});
export type AssistantSettings = z.infer<typeof assistantSettingsSchema>;
export const defaultAssistantSettings: AssistantSettings = {
  model: 'qwen2.5:1.5b',
  threads: 4,
  contextTokens: 2048,
  responseTokens: 256,
};
export const noteSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1, 'Give your note a title').max(160),
  content: z.string().max(100000, 'Notes can contain up to 100,000 characters'),
  pinned: z.boolean(),
  createdAt: z.number().finite().nonnegative(),
  updatedAt: z.number().finite().nonnegative(),
});
export type Note = z.infer<typeof noteSchema>;
export const conversationSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(100),
  createdAt: z.number().finite().nonnegative(),
  updatedAt: z.number().finite().nonnegative(),
});
export type Conversation = z.infer<typeof conversationSchema>;
export const chatMessageSchema = z.object({
  id: z.string().uuid(),
  conversationId: z.string().uuid(),
  role: z.enum(['user', 'assistant']),
  content: z.string().max(40000),
  status: z.enum(['complete', 'streaming', 'cancelled', 'interrupted', 'error']),
  error: z.string().max(1000).nullable(),
  noteTitle: z.string().max(160).nullable(),
  noteContent: z.string().max(6000).nullable(),
  createdAt: z.number().finite().nonnegative(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export const chatSendSchema = z.object({
  conversationId: z.string().uuid().nullable(),
  content: z
    .string()
    .trim()
    .min(1, 'Write a message first')
    .max(4000, 'Keep messages under 4,000 characters'),
  noteId: z.string().uuid().nullable(),
});
export type ChatSend = z.infer<typeof chatSendSchema>;
export type ModelProgress = {
  model: string;
  status: string;
  completed: number;
  total: number;
  error: string | null;
};
export type ChatActivity = { conversationId: string; messageId: string } | null;
export type ChatEvent =
  | { type: 'message'; message: ChatMessage }
  | { type: 'activity'; active: ChatActivity }
  | { type: 'download'; progress: ModelProgress | null };
export type AssistantStatus = {
  available: boolean;
  installedModels: string[];
  message: string;
  settings: AssistantSettings;
  active: ChatActivity;
  download: ModelProgress | null;
};
export const assistantCommands = {
  'chat.copy': z.object({ text: z.string().max(40000) }),
  'chat.retry': z.object({ id: z.string().uuid() }),
  'note.save': noteSchema.extend({ expectedUpdatedAt: z.number().finite().nullable() }),
  'note.delete': z.object({ id: z.string().uuid() }),
  'chat.list': z.object({}),
  'chat.history': z.object({ id: z.string().uuid() }),
  'chat.delete': z.object({ id: z.string().uuid() }),
  'chat.send': chatSendSchema,
  'chat.stop': z.object({}),
  'chat.status': z.object({}),
  'chat.settings': assistantSettingsSchema,
  'chat.download': z.object({ model: localModelSchema }),
  'chat.download.cancel': z.object({}),
  'chat.install': z.object({}),
};
