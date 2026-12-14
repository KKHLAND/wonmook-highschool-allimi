import { useMemo } from 'react';
import { marked } from 'marked';

marked.setOptions({
  breaks: true,
  gfm: true,
});

function sanitizeHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/on\w+="[^"]*"/gi, '')
    .replace(/on\w+='[^']*'/gi, '')
    .replace(/javascript:/gi, '');
}

interface Props {
  markdown: string;
  className?: string;
}

export function MarkdownView({ markdown, className = '' }: Props) {
  const html = useMemo(() => {
    const raw = marked.parse(markdown || '') as string;
    return sanitizeHtml(raw);
  }, [markdown]);

  return (
    <div
      className={`md-prose ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
