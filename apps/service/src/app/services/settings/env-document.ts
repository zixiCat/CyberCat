import { parseEnv } from 'node:util';

const assignment = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;

// Node's .env parser treats the matching quote as the end of a quoted value.
const assignmentEnd = (lines: string[], start: number, value: string) => {
  const quote = value[0];
  if (!['"', "'", '`'].includes(quote)) return start;
  if (value.indexOf(quote, 1) !== -1) return start;
  let end = start;
  while (++end < lines.length) if (lines[end].includes(quote)) return end;
  throw new Error('The .env file contains an unfinished quoted value. Fix it before saving.');
};

const encodeValue = (value: string) => {
  const quote = ["'", '`', '"'].find((candidate) => !value.includes(candidate));
  if (!quote) throw new Error('A setting cannot contain all three kinds of quotation marks.');
  const encoded = `${quote}${value}${quote}`;
  if (parseEnv(`VALUE=${encoded}`).VALUE !== value) throw new Error('This value cannot be stored in a .env file.');
  return encoded;
};

/** Update every duplicate of a changed key without disturbing unrelated entries. */
export const updateEnvDocument = (source: string, updates: Record<string, string>): string => {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const result: string[] = [];
  const written = new Set<string>();
  for (let index = 0; index < lines.length; index++) {
    const match = assignment.exec(lines[index]);
    if (!match) { result.push(lines[index]); continue; }
    const end = assignmentEnd(lines, index, match[2]);
    if (Object.hasOwn(updates, match[1])) {
      const quoted = ['"', "'", '`'].includes(match[2][0]);
      const lastValue = end === index ? match[2] : lines[end];
      const tail = quoted ? lastValue.slice(lastValue.indexOf(match[2][0], end === index ? 1 : 0) + 1) : lastValue;
      const comment = tail.includes('#') ? ` ${tail.slice(tail.indexOf('#'))}` : '';
      if (!written.has(match[1])) result.push(`${match[1]}=${encodeValue(updates[match[1]])}${comment}`);
      else if (comment) result.push(comment.trimStart());
      written.add(match[1]);
    } else result.push(...lines.slice(index, end + 1));
    index = end;
  }
  for (const [key, value] of Object.entries(updates)) {
    if (!written.has(key)) result.push(`${key}=${encodeValue(value)}`);
  }
  return result.join('\n').replace(/\n*$/, '\n');
};
