import { describe, expect, it } from 'vitest';
import { toHTML, toMarkdown, toPlainText } from './export';
import { doc, heading, paragraph, text } from './model';

const bold = { type: 'bold' } as const;
const italic = { type: 'italic' } as const;
const code = { type: 'code' } as const;
const link = { type: 'link', attrs: { href: 'https://x.test' } } as const;

const listItem = (value: string) => ({ ...paragraph([text(value)]), type: 'bullet_item' as const });

const sample = doc([
  heading(2, [text('Title')]),
  paragraph([text('plain '), text('bold', [bold]), text(' and '), text('link', [link])]),
  listItem('one'),
  listItem('two'),
  paragraph([text('after')]),
]);

describe('toHTML', () => {
  it('wraps consecutive list items in a single list', () => {
    const html = toHTML(sample);
    expect(html).toContain('<ul>\n<li>one</li>\n<li>two</li>\n</ul>');
  });

  it('nests marks in schema order regardless of how they were applied', () => {
    const both = doc([paragraph([text('x', [italic, bold])])]);
    expect(toHTML(both)).toBe('<p><strong><em>x</em></strong></p>');
  });

  it('puts the link outside the other marks and emits no internal classes', () => {
    const nested = doc([paragraph([text('x', [bold, link])])]);
    expect(toHTML(nested)).toBe(
      '<p><a href="https://x.test" rel="noopener noreferrer nofollow" target="_blank"><strong>x</strong></a></p>',
    );
  });

  it('escapes text so a document can never inject markup', () => {
    const hostile = doc([paragraph([text('<script>alert("x")</script>')])]);
    expect(toHTML(hostile)).toBe('<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</p>');
  });

  it('renders an empty block as a line break', () => {
    expect(toHTML(doc([paragraph()]))).toBe('<p><br></p>');
  });
});

describe('toMarkdown', () => {
  it('renders headings, lists and inline marks', () => {
    expect(toMarkdown(sample)).toBe(
      ['## Title', 'plain **bold** and [link](https://x.test)', '- one', '- two', 'after'].join(
        '\n\n',
      ),
    );
  });

  it('numbers ordered items and restarts after a break', () => {
    const ordered = doc([
      { ...paragraph([text('a')]), type: 'ordered_item' as const },
      { ...paragraph([text('b')]), type: 'ordered_item' as const },
      paragraph([text('gap')]),
      { ...paragraph([text('c')]), type: 'ordered_item' as const },
    ]);
    expect(toMarkdown(ordered)).toBe('1. a\n\n2. b\n\ngap\n\n1. c');
  });

  it('wraps inline code', () => {
    expect(toMarkdown(doc([paragraph([text('x', [code])])]))).toBe('`x`');
  });
});

describe('toPlainText', () => {
  it('joins blocks with newlines', () => {
    expect(toPlainText(sample)).toBe('Title\nplain bold and link\none\ntwo\nafter');
  });
});
