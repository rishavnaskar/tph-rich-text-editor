import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  DocParseError,
  SCHEMA_VERSION,
  deserialize,
  fromJSON,
  serialize,
  toJSON,
} from './serialize';
import { doc, heading, paragraph, text } from './doc';
import { arbDoc } from '../../test/arbitraries';

const bold = { type: 'bold' } as const;
const link = { type: 'link', attrs: { href: 'https://example.test/a' } } as const;

const sample = doc([
  heading(2, [text('Title')]),
  paragraph([text('plain '), text('bold', [bold]), text(' and a '), text('link', [link])]),
]);

describe('serialization', () => {
  it('round-trips a document exactly', () => {
    expect(deserialize(serialize(sample))).toEqual(sample);
  });

  it('is stable at the byte level across a round trip', () => {
    const once = serialize(sample);
    expect(serialize(deserialize(once))).toBe(once);
  });

  it('stamps the schema version', () => {
    expect(toJSON(sample).version).toBe(SCHEMA_VERSION);
  });

  it('omits empty attrs and empty mark arrays', () => {
    const json = JSON.parse(serialize(doc([paragraph([text('x')])]))) as {
      doc: { blocks: { attrs?: unknown; children: { marks?: unknown }[] }[] };
    };
    expect(json.doc.blocks[0]).not.toHaveProperty('attrs');
    expect(json.doc.blocks[0]!.children[0]).not.toHaveProperty('marks');
  });

  it('round-trips any canonical document', () => {
    fc.assert(
      fc.property(arbDoc, (d) => {
        expect(deserialize(serialize(d))).toEqual(d);
      }),
    );
  });
});

describe('parse validation', () => {
  const cases: [string, unknown, string][] = [
    ['a wrong version', { version: 99, doc: {} }, '$.version'],
    ['a non-doc root', { version: 1, doc: { type: 'paragraph', blocks: [] } }, '$.doc.type'],
    [
      'an unknown block type',
      { version: 1, doc: { type: 'doc', blocks: [{ id: 'a', type: 'table', children: [] }] } },
      '$.doc.blocks[0].type',
    ],
    [
      'an unknown mark',
      {
        version: 1,
        doc: {
          type: 'doc',
          blocks: [
            { id: 'a', type: 'paragraph', children: [{ text: 'x', marks: [{ type: 'blink' }] }] },
          ],
        },
      },
      '$.doc.blocks[0].children[0].marks[0].type',
    ],
    [
      'a link without an href',
      {
        version: 1,
        doc: {
          type: 'doc',
          blocks: [
            {
              id: 'a',
              type: 'paragraph',
              children: [{ text: 'x', marks: [{ type: 'link', attrs: {} }] }],
            },
          ],
        },
      },
      '$.doc.blocks[0].children[0].marks[0].attrs.href',
    ],
    [
      'duplicate block ids',
      {
        version: 1,
        doc: {
          type: 'doc',
          blocks: [
            { id: 'a', type: 'paragraph', children: [] },
            { id: 'a', type: 'paragraph', children: [] },
          ],
        },
      },
      '$.doc.blocks[1].id',
    ],
  ];

  it.each(cases)('rejects %s and reports the path', (_label, value, path) => {
    let thrown: unknown;
    try {
      fromJSON(value);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(DocParseError);
    expect((thrown as DocParseError).path).toBe(path);
  });

  it('reports invalid JSON rather than throwing a SyntaxError', () => {
    expect(() => deserialize('{ not json')).toThrow(DocParseError);
  });

  it('normalizes untrusted input on the way in', () => {
    const parsed = fromJSON({
      version: 1,
      doc: {
        type: 'doc',
        blocks: [
          {
            id: 'a',
            type: 'paragraph',
            children: [
              { text: 'a', marks: [{ type: 'bold' }] },
              { text: '' },
              { text: 'b', marks: [{ type: 'bold' }] },
            ],
          },
        ],
      },
    });
    expect(parsed.blocks[0]!.children).toEqual([text('ab', [bold])]);
  });
});
