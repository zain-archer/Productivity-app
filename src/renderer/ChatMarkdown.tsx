import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Copy } from 'lucide-react';
import { useApp, bridge } from './store';
import type { ComponentPropsWithoutRef } from 'react';
export async function copyChatText(text: string) {
  try {
    if (window.focus365) await bridge.request('chat.copy', { text });
    else await navigator.clipboard.writeText(text);
    useApp.getState().notify('Copied to clipboard');
  } catch {
    useApp.getState().notify('Could not copy. Select the text and copy it manually.');
  }
}
function Code({ children, className, ...rest }: ComponentPropsWithoutRef<'code'>) {
  const value = String(children ?? '');
  const block = !!className || value.includes('\n');
  return (
    <code className={className} {...rest}>
      {block && (
        <button
          type="button"
          className="code-copy"
          aria-label="Copy code"
          onClick={() => void copyChatText(value.replace(/\n$/, ''))}
        >
          <Copy size={12} /> Copy code
        </button>
      )}
      {value}
    </code>
  );
}
export function ChatMarkdown({ text }: { text: string }) {
  return (
    <Markdown
      skipHtml
      remarkPlugins={[remarkGfm]}
      components={{
        img: () => null,
        a: ({ children, href }) => (
          <span className="chat-link" title={href}>
            {children}
          </span>
        ),
        code: Code,
      }}
    >
      {text}
    </Markdown>
  );
}
