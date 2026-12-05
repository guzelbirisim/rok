import type { CompiledMessage, CompiledMessageToken } from '@lingui/message-utils/compileMessage';

// English is the source language, so English text reaches the browser as plain ICU strings in the code and
// is compiled on first use. Lingui's own compiler (`compileMessage`) is about 19 kB because it handles
// date skeletons and strict validation; this one covers the ICU that Rok's messages use (arguments,
// plural, selectordinal, select with `#` and `offset:`, simple formats like `{n, number}`, apostrophe
// quoting) in a fraction of that. compile.test.ts runs every message in the catalogs through both.

type Choices = Record<string, CompiledMessage> & { offset: number | undefined };

/** Compiles an ICU message to Lingui's runtime format, like `compileMessage` from `@lingui/message-utils`. */
export function compileSource(message: string): CompiledMessage {
  const parser = new Parser(message);
  try {
    const tokens = parser.tokens(false, false);
    if (parser.at < message.length) throw new Error('Unexpected }');
    return tokens;
  } catch (error) {
    console.error(`${(error as Error).message}\n\nMessage: ${message}`);
    return [message];
  }
}

class Parser {
  readonly src: string;
  at = 0;

  constructor(src: string) {
    this.src = src;
  }

  /** Text and arguments up to a closing `}` (inside a choice) or the end. */
  tokens(inChoice: boolean, inPlural: boolean): CompiledMessage {
    const out: CompiledMessageToken[] = [];
    let text = '';
    while (this.at < this.src.length) {
      const ch = this.src[this.at];
      if (ch === '}' && inChoice) break;
      if (ch === '{') {
        if (text) out.push(text);
        text = '';
        out.push(this.argument(inPlural));
      } else if (ch === "'") {
        text += this.quoted(inPlural);
      } else if (ch === '#' && inPlural) {
        if (text) out.push(text);
        text = '';
        out.push('#');
        this.at++;
      } else {
        text += ch;
        this.at++;
      }
    }
    if (text) out.push(text);
    return out;
  }

  /** ICU apostrophes: `''` is one apostrophe, `'{…}'` is literal text, any other `'` is just an apostrophe. */
  quoted(inPlural: boolean): string {
    const next = this.src[this.at + 1];
    if (next === "'") {
      this.at += 2;
      return "'";
    }
    if (next !== '{' && next !== '}' && !(next === '#' && inPlural)) {
      this.at++;
      return "'";
    }
    let text = '';
    this.at++;
    while (this.at < this.src.length) {
      const ch = this.src[this.at];
      if (ch === "'") {
        if (this.src[this.at + 1] === "'") {
          text += "'";
          this.at += 2;
          continue;
        }
        this.at++;
        return text;
      }
      text += ch;
      this.at++;
    }
    return text;
  }

  /** `{name}`, `{name, type}`, `{name, type, style}` or `{name, plural|selectordinal|select, …cases}`. */
  argument(inPlural: boolean): CompiledMessageToken {
    this.at++;
    const name = this.until(',}');
    if (this.take() === '}') return [name];
    const type = this.until(',}');
    if (this.take() === '}') return [name, type];
    if (type !== 'plural' && type !== 'selectordinal' && type !== 'select') {
      const style = this.until('}');
      this.take();
      return [name, type, style];
    }
    const choices = { offset: undefined } as Choices;
    this.space();
    if (type !== 'select' && this.src.startsWith('offset:', this.at)) {
      this.at += 'offset:'.length;
      choices.offset = Number(this.until(' \t\n{'));
    }
    const plural = type === 'select' ? inPlural : true;
    for (this.space(); this.src[this.at] !== '}'; this.space()) {
      if (this.at >= this.src.length) throw new Error(`Unclosed ${type}`);
      const key = this.until(' \t\n{');
      this.space();
      if (this.take() !== '{') throw new Error(`Expected { after ${key}`);
      choices[key.startsWith('=') ? key.slice(1) : key] = this.tokens(true, plural);
      if (this.take() !== '}') throw new Error(`Unclosed case ${key}`);
    }
    this.at++;
    return [name, type, choices];
  }

  /** Text up to (not including) any of `stops`, trimmed. */
  until(stops: string): string {
    const start = this.at;
    while (this.at < this.src.length && !stops.includes(this.src[this.at] as string)) this.at++;
    if (this.at >= this.src.length) throw new Error('Unclosed argument');
    return this.src.slice(start, this.at).trim();
  }

  take(): string | undefined {
    return this.src[this.at++];
  }

  space(): void {
    while (/\s/.test(this.src[this.at] ?? '')) this.at++;
  }
}

/** `compileSource` with a cache: Lingui compiles source text on every call, and screens re-render often. */
export function cachedCompiler(compile: (message: string) => CompiledMessage): (message: string) => CompiledMessage {
  const cache = new Map<string, CompiledMessage>();
  return (message) => {
    let compiled = cache.get(message);
    if (!compiled) {
      compiled = compile(message);
      cache.set(message, compiled);
    }
    return compiled;
  };
}
