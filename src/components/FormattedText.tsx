import { parseFormattedLines, type InlineToken } from '../utils/chatLogic';

interface FormattedTextProps {
  text: string;
  isMine: boolean;
}

function renderToken(token: InlineToken, key: number, isMine: boolean) {
  switch (token.type) {
    case 'bold':
      return (
        <strong key={key} className="font-semibold">
          {token.value}
        </strong>
      );
    case 'italic':
      return (
        <em key={key} className="italic pr-0.5">
          {token.value}
        </em>
      );
    case 'strike':
      return (
        <del key={key} className="line-through opacity-80">
          {token.value}
        </del>
      );
    case 'code':
      return (
        <code
          key={key}
          className={`rounded px-1 py-0.5 font-mono text-[0.9em] ${
            isMine
              ? 'bg-teal-800/70 text-teal-50'
              : 'bg-slate-200/80 dark:bg-slate-700/80 text-slate-900 dark:text-slate-100'
          }`}
        >
          {token.value}
        </code>
      );
    case 'link':
      return (
        <a
          key={key}
          href={token.href}
          target="_blank"
          rel="noopener noreferrer"
          className={`underline underline-offset-2 break-all ${
            isMine ? 'text-teal-50 hover:text-white' : 'text-teal-700 dark:text-teal-400 hover:opacity-80'
          }`}
        >
          {token.value}
        </a>
      );
    default:
      return <span key={key}>{token.value}</span>;
  }
}

export function FormattedText({ text, isMine }: FormattedTextProps) {
  const lines = parseFormattedLines(text);

  return (
    <div className="space-y-0.5">
      {lines.map((line, i) => {
        if (line.kind === 'quote') {
          return (
            <blockquote
              key={i}
              className={`border-l-2 pl-2.5 py-0.5 italic opacity-90 ${
                isMine ? 'border-teal-200/80' : 'border-teal-600 dark:border-teal-400'
              }`}
            >
              {line.tokens.map((tok, j) => renderToken(tok, j, isMine))}
            </blockquote>
          );
        }
        if (line.kind === 'bullet') {
          return (
            <div key={i} className="flex items-start gap-2 pl-0.5">
              <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-70" />
              <span>{line.tokens.map((tok, j) => renderToken(tok, j, isMine))}</span>
            </div>
          );
        }
        return (
          <div key={i}>
            {line.tokens.map((tok, j) => renderToken(tok, j, isMine))}
          </div>
        );
      })}
    </div>
  );
}
