import { doc, heading, paragraph, text } from '@core';
import type { Doc } from '@core';

const bold = { type: 'bold' } as const;
const italic = { type: 'italic' } as const;
const code = { type: 'code' } as const;
const link = (href: string) => ({ type: 'link', attrs: { href } }) as const;

const item = (children: Parameters<typeof paragraph>[0]) => ({
  ...paragraph(children),
  type: 'bullet_item' as const,
});

export function sampleDoc(): Doc {
  return doc([
    heading(1, [text('Rich-text editor core')]),
    paragraph([
      text('The document model is the source of truth. The DOM is a '),
      text('projection', [italic]),
      text(
        ' of it, and nothing else. Open the panel on the right and watch the JSON change as you type.',
      ),
    ]),
    heading(2, [text('Things worth trying')]),
    item([
      text('Select across '),
      text('this bold run', [bold]),
      text(' and plain text, then press Bold twice.'),
    ]),
    item([
      text('Type '),
      text('**like this**', [code]),
      text(' and watch the markdown rule fire.'),
    ]),
    item([text('Type '), text('/', [code]), text(' at the start of a line for the block menu.')]),
    item([text('Type fast, then undo - it removes a word, not a keystroke.')]),
    item([
      text('Drag the scrubber in the panel to replay the document, or visit '),
      text('a link', [link('https://example.test')]),
      text(' and type right after it.'),
    ]),
    paragraph(),
  ]);
}
