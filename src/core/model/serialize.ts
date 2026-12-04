import { normalizeDoc } from './normalize';
import { TEXTUAL_BLOCKS } from './types';
import type { Block, BlockAttrs, BlockType, Doc, Mark, TextNode } from './types';

export const SCHEMA_VERSION = 1;

export interface SerializedDocument {
  readonly version: number;
  readonly doc: unknown;
}

export class DocParseError extends Error {
  constructor(
    message: string,
    readonly path: string,
  ) {
    super(`${message} (at ${path})`);
    this.name = 'DocParseError';
  }
}

/**
 * Keys are emitted in a fixed order and empty attrs are omitted, so
 * stringify(parse(stringify(d))) is byte-identical to stringify(d).
 */
export function toJSON(document: Doc): SerializedDocument {
  return { version: SCHEMA_VERSION, doc: encodeDoc(document) };
}

export function serialize(document: Doc, space?: number): string {
  return JSON.stringify(toJSON(document), null, space);
}

export function fromJSON(value: unknown): Doc {
  const root = requireObject(value, '$');
  const version = root['version'];
  if (version !== SCHEMA_VERSION) {
    throw new DocParseError(`Unsupported schema version: ${String(version)}`, '$.version');
  }
  return normalizeDoc(decodeDoc(root['doc'], '$.doc'));
}

export function deserialize(json: string): Doc {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    throw new DocParseError(`Invalid JSON: ${(error as Error).message}`, '$');
  }
  return fromJSON(parsed);
}

function encodeDoc(document: Doc) {
  return { type: 'doc', blocks: document.blocks.map(encodeBlock) };
}

function encodeBlock(value: Block) {
  const encoded: Record<string, unknown> = { id: value.id, type: value.type };
  if (value.attrs.level !== undefined) encoded['attrs'] = { level: value.attrs.level };
  encoded['children'] = value.children.map(encodeText);
  return encoded;
}

function encodeText(node: TextNode) {
  const encoded: Record<string, unknown> = { text: node.text };
  if (node.marks.length > 0) encoded['marks'] = node.marks.map(encodeMark);
  return encoded;
}

function encodeMark(mark: Mark) {
  return mark.type === 'link'
    ? { type: 'link', attrs: { href: mark.attrs.href } }
    : { type: mark.type };
}

function decodeDoc(value: unknown, path: string): Doc {
  const root = requireObject(value, path);
  if (root['type'] !== 'doc') throw new DocParseError('Expected a doc node', `${path}.type`);
  const blocks = requireArray(root['blocks'], `${path}.blocks`);
  const seen = new Set<string>();
  return {
    type: 'doc',
    blocks: blocks.map((entry, i) => {
      const decoded = decodeBlock(entry, `${path}.blocks[${i}]`);
      if (seen.has(decoded.id)) {
        throw new DocParseError(`Duplicate block id: ${decoded.id}`, `${path}.blocks[${i}].id`);
      }
      seen.add(decoded.id);
      return decoded;
    }),
  };
}

function decodeBlock(value: unknown, path: string): Block {
  const raw = requireObject(value, path);
  const id = raw['id'];
  if (typeof id !== 'string' || id.length === 0) {
    throw new DocParseError('Block id must be a non-empty string', `${path}.id`);
  }
  const type = raw['type'];
  if (typeof type !== 'string' || !TEXTUAL_BLOCKS.includes(type as BlockType)) {
    throw new DocParseError(`Unknown block type: ${String(type)}`, `${path}.type`);
  }
  const children = requireArray(raw['children'], `${path}.children`).map((entry, i) =>
    decodeText(entry, `${path}.children[${i}]`),
  );
  return {
    id,
    type: type as BlockType,
    attrs: decodeAttrs(raw['attrs'], `${path}.attrs`),
    children,
  };
}

function decodeAttrs(value: unknown, path: string): BlockAttrs {
  if (value === undefined) return {};
  const raw = requireObject(value, path);
  const level = raw['level'];
  if (level === undefined) return {};
  if (level !== 1 && level !== 2 && level !== 3) {
    throw new DocParseError(`Heading level must be 1, 2 or 3`, `${path}.level`);
  }
  return { level };
}

function decodeText(value: unknown, path: string): TextNode {
  const raw = requireObject(value, path);
  const content = raw['text'];
  if (typeof content !== 'string') throw new DocParseError('text must be a string', `${path}.text`);
  const marks = raw['marks'] === undefined ? [] : requireArray(raw['marks'], `${path}.marks`);
  return {
    text: content,
    marks: marks.map((entry, i) => decodeMark(entry, `${path}.marks[${i}]`)),
  };
}

function decodeMark(value: unknown, path: string): Mark {
  const raw = requireObject(value, path);
  const type = raw['type'];
  switch (type) {
    case 'bold':
    case 'italic':
    case 'code':
      return { type };
    case 'link': {
      const attrs = requireObject(raw['attrs'], `${path}.attrs`);
      const href = attrs['href'];
      if (typeof href !== 'string')
        throw new DocParseError('link href must be a string', `${path}.attrs.href`);
      return { type: 'link', attrs: { href } };
    }
    default:
      throw new DocParseError(`Unknown mark type: ${String(type)}`, `${path}.type`);
  }
}

function requireObject(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new DocParseError('Expected an object', path);
  }
  return value as Record<string, unknown>;
}

function requireArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw new DocParseError('Expected an array', path);
  return value;
}
