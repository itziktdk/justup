import { useMemo, type ReactNode } from 'react'
import { Icon } from './icons'
import { useStore } from './store'

type Block =
  | { type: 'p'; text: string }
  | { type: 'h'; level: 2 | 3; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'code'; lang: string; code: string }
  | { type: 'table'; head: string[]; rows: string[][] }
  | { type: 'quote'; text: string }

function special(line: string) {
  return /^(```|#{2,3}\s|>\s?|\s*[-•]\s+|\s*\d+\.\s+)/.test(line) || line.trim().startsWith('|')
}

function splitRow(line: string) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())
}

function parse(src: string): Block[] {
  const lines = src.replace(/\r\n/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim()
      const buf: string[] = []
      i += 1
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        buf.push(lines[i])
        i += 1
      }
      if (i < lines.length) i += 1
      blocks.push({ type: 'code', lang, code: buf.join('\n') })
      continue
    }
    if (line.trim().startsWith('|')) {
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitRow(lines[i]))
        i += 1
      }
      const sep = rows[1]?.every((cell) => /^:?-{3,}:?$/.test(cell))
      if (rows.length >= 2 && sep) blocks.push({ type: 'table', head: rows[0], rows: rows.slice(2) })
      else blocks.push({ type: 'p', text: rows.map((row) => row.join(' · ')).join('\n') })
      continue
    }
    if (/^#{2,3}\s+/.test(line)) {
      const level = line.startsWith('###') ? 3 : 2
      blocks.push({ type: 'h', level, text: line.replace(/^#{2,3}\s+/, '') })
      i += 1
      continue
    }
    if (/^>\s?/.test(line)) {
      const buf: string[] = []
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^>\s?/, ''))
        i += 1
      }
      blocks.push({ type: 'quote', text: buf.join('\n') })
      continue
    }
    if (/^\s*[-•]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*[-•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-•]\s+/, ''))
        i += 1
      }
      blocks.push({ type: 'ul', items })
      continue
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''))
        i += 1
      }
      blocks.push({ type: 'ol', items })
      continue
    }
    if (!line.trim()) {
      i += 1
      continue
    }
    const buf = [line]
    i += 1
    while (i < lines.length && lines[i].trim() && !special(lines[i])) {
      buf.push(lines[i])
      i += 1
    }
    blocks.push({ type: 'p', text: buf.join('\n') })
  }
  return blocks
}

function inline(text: string): ReactNode[] {
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g
  const out: ReactNode[] = []
  let last = 0
  let key = 0
  for (const match of text.matchAll(re)) {
    const index = match.index ?? 0
    if (index > last) out.push(text.slice(last, index))
    const token = match[0]
    if (token.startsWith('**')) out.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    else if (token.startsWith('`'))
      out.push(
        <code key={key} dir="ltr">
          {token.slice(1, -1)}
        </code>,
      )
    else if (token.startsWith('*')) out.push(<em key={key}>{token.slice(1, -1)}</em>)
    else {
      const link = /\[([^\]]+)\]\(([^)]+)\)/.exec(token)
      const href = link?.[2] ?? ''
      const safe = /^https?:\/\//.test(href) || href.startsWith('mailto:')
      out.push(
        safe ? (
          <a key={key} href={href} target="_blank" rel="noreferrer">
            {link?.[1]}
          </a>
        ) : (
          <span key={key}>{link?.[1]}</span>
        ),
      )
    }
    key += 1
    last = index + token.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function withBreaks(text: string) {
  const lines = text.split('\n')
  return lines.flatMap((line, index) => (index === 0 ? [inline(line)] : [<br key={`br-${index}`} />, inline(line)]))
}

export function Markdown({ text }: { text: string }) {
  const blocks = useMemo(() => parse(text), [text])
  const { toast } = useStore()
  return (
    <div className="md">
      {blocks.map((block, index) => {
        if (block.type === 'h') {
          const Tag = block.level === 2 ? 'h3' : 'h4'
          return <Tag key={index}>{inline(block.text)}</Tag>
        }
        if (block.type === 'ul')
          return (
            <ul key={index}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{inline(item)}</li>
              ))}
            </ul>
          )
        if (block.type === 'ol')
          return (
            <ol key={index}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{inline(item)}</li>
              ))}
            </ol>
          )
        if (block.type === 'quote')
          return (
            <blockquote key={index}>
              {withBreaks(block.text)}
            </blockquote>
          )
        if (block.type === 'code')
          return (
            <figure key={index} className="code" dir="ltr">
              <figcaption>
                <span>{block.lang || 'code'}</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(block.code).then(
                      () => toast('הקוד הועתק'),
                      () => toast('לא הצלחנו להעתיק'),
                    )
                  }}
                >
                  <Icon name="copy" size={16} />
                  העתקה
                </button>
              </figcaption>
              <pre>
                <code>{block.code}</code>
              </pre>
            </figure>
          )
        if (block.type === 'table')
          return (
            <div key={index} className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {block.head.map((cell, cellIndex) => (
                      <th key={cellIndex} scope="col">
                        {inline(cell)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex}>{inline(cell)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        return <p key={index}>{withBreaks(block.text)}</p>
      })}
    </div>
  )
}
