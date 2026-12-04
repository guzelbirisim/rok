import { describe, expect, it } from 'vitest';
import { parseRichText } from './parseRichText';

describe('parseRichText', () => {
  it('splits moves and emphasis', () => {
    expect(parseRichText('A *royal fork*: [[Ne7+]] then [[Nxc8]] wins.')).toEqual([
      { kind: 'text', text: 'A ' },
      { kind: 'em', text: 'royal fork' },
      { kind: 'text', text: ': ' },
      { kind: 'move', text: 'Ne7+' },
      { kind: 'text', text: ' then ' },
      { kind: 'move', text: 'Nxc8' },
      { kind: 'text', text: ' wins.' },
    ]);
  });

  it('keeps plain and unclosed text as is', () => {
    expect(parseRichText('Just text')).toEqual([{ kind: 'text', text: 'Just text' }]);
    expect(parseRichText('a [[b and *c')).toEqual([{ kind: 'text', text: 'a [[b and *c' }]);
    expect(parseRichText('')).toEqual([]);
  });
});
