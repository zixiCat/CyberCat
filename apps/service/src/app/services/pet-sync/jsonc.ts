/** Strip JSON comments and trailing commas without interpreting source code. */
export const parseJsonc = (source: string): unknown => {
  let cleaned = '';
  let quoted = false;
  let escaped = false;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quoted) {
      cleaned += char;
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') { quoted = true; cleaned += char; }
    else if (char === '/' && source[index + 1] === '/') {
      while (index + 1 < source.length && source[index + 1] !== '\n') index++;
    } else if (char === '/' && source[index + 1] === '*') {
      index += 2;
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) index++;
      if (index >= source.length) throw new Error('Invalid upstream animation metadata.');
      index++;
      cleaned += ' ';
    } else cleaned += char;
  }
  let strict = '';
  quoted = false;
  escaped = false;
  for (let index = 0; index < cleaned.length; index++) {
    const char = cleaned[index];
    if (!quoted && char === ',') {
      const next = cleaned.slice(index + 1).match(/^\s*([\]}])/);
      if (next) continue;
    }
    strict += char;
    if (escaped) escaped = false;
    else if (quoted && char === '\\') escaped = true;
    else if (char === '"') quoted = !quoted;
  }
  return JSON.parse(strict);
};
