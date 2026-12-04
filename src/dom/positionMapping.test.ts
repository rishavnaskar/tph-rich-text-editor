// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  domPointToModel,
  modelPointToDom,
  readDomSelection,
  writeDomSelection,
} from './positionMapping';
import { pos } from '@core/selection';

let root: HTMLDivElement;

// The shape BlockView renders: block elements carrying data-block-id, inline
// runs wrapped in mark elements, an empty block holding a <br>.
const HTML = `
<p data-block-id="b1">plain<strong>BOLD</strong><a href="https://x.test"><strong>link</strong></a></p>
<p data-block-id="b2"><br></p>
<h2 data-block-id="b3">Title</h2>
`;

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  root = document.querySelector<HTMLDivElement>('#root')!;
  root.innerHTML = HTML.trim();
});

const blockEl = (id: string) => root.querySelector(`[data-block-id="${id}"]`)!;

describe('domPointToModel', () => {
  it('measures an offset inside the first run', () => {
    const textNode = blockEl('b1').firstChild!;
    expect(domPointToModel(root, { node: textNode, offset: 3 })).toEqual(pos('b1', 3));
  });

  it('accumulates text from earlier runs', () => {
    const boldText = blockEl('b1').querySelector('strong')!.firstChild!;
    expect(domPointToModel(root, { node: boldText, offset: 2 })).toEqual(pos('b1', 7));
  });

  it('handles a run nested two marks deep', () => {
    const linkText = blockEl('b1').querySelector('a strong')!.firstChild!;
    expect(domPointToModel(root, { node: linkText, offset: 4 })).toEqual(pos('b1', 13));
  });

  it('handles an element point rather than a text point', () => {
    expect(domPointToModel(root, { node: blockEl('b1'), offset: 1 })).toEqual(pos('b1', 5));
  });

  it('reads an empty block as offset zero', () => {
    expect(domPointToModel(root, { node: blockEl('b2'), offset: 0 })).toEqual(pos('b2', 0));
  });

  it('returns null for a point outside the editor', () => {
    const outside = document.createElement('p');
    document.body.append(outside);
    expect(domPointToModel(root, { node: outside, offset: 0 })).toBeNull();
  });
});

describe('modelPointToDom', () => {
  it('resolves into the correct text node', () => {
    const point = modelPointToDom(root, pos('b1', 7))!;
    expect(point.node.textContent).toBe('BOLD');
    expect(point.offset).toBe(2);
  });

  it('uses left bias at a run boundary so the caret keeps the earlier run', () => {
    const point = modelPointToDom(root, pos('b1', 5))!;
    expect(point.node.textContent).toBe('plain');
    expect(point.offset).toBe(5);
  });

  it('falls back to the block element for an empty block', () => {
    const point = modelPointToDom(root, pos('b2', 0))!;
    expect((point.node as HTMLElement).getAttribute('data-block-id')).toBe('b2');
    expect(point.offset).toBe(0);
  });

  it('clamps past the end of a block', () => {
    const point = modelPointToDom(root, pos('b3', 99))!;
    expect(point.node.textContent).toBe('Title');
    expect(point.offset).toBe(5);
  });

  it('returns null for an unknown block', () => {
    expect(modelPointToDom(root, pos('nope', 0))).toBeNull();
  });
});

describe('points on a container that owns no block id', () => {
  // Lists render into a <ul> the model knows nothing about, and a click below
  // the last block lands on the editor root. Browsers produce both.
  beforeEach(() => {
    root.innerHTML = `
      <p data-block-id="p1">before</p>
      <ul><li data-block-id="l1">one</li><li data-block-id="l2">two</li></ul>
      <p data-block-id="p2">after</p>
    `.trim();
  });

  it('resolves a point on the list wrapper to the item at that offset', () => {
    const list = root.querySelector('ul')!;
    expect(domPointToModel(root, { node: list, offset: 1 })).toEqual(pos('l2', 0));
  });

  it('resolves a point at the start of the wrapper to its first item', () => {
    const list = root.querySelector('ul')!;
    expect(domPointToModel(root, { node: list, offset: 0 })).toEqual(pos('l1', 0));
  });

  it('resolves a point past the last child to the end of that block', () => {
    const list = root.querySelector('ul')!;
    expect(domPointToModel(root, { node: list, offset: 2 })).toEqual(pos('l2', 3));
  });

  it('resolves a point on the editor root itself', () => {
    expect(domPointToModel(root, { node: root, offset: 0 })).toEqual(pos('p1', 0));
  });

  it('reads a browser selection collapsed on the wrapper', () => {
    const list = root.querySelector('ul')!;
    const range = document.createRange();
    range.setStart(list, 1);
    range.collapse(true);
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    expect(readDomSelection(root)).toEqual({ anchor: pos('l2', 0), head: pos('l2', 0) });
  });

  it('still returns null for a container outside the editor', () => {
    const outside = document.createElement('ul');
    outside.innerHTML = '<li data-block-id="x">x</li>';
    document.body.append(outside);
    expect(domPointToModel(root, { node: outside, offset: 0 })).toBeNull();
  });
});

describe('round trip', () => {
  it.each([
    ['b1', 0],
    ['b1', 3],
    ['b1', 5],
    ['b1', 9],
    ['b1', 13],
    ['b2', 0],
    ['b3', 2],
  ])('maps %s:%s out to the DOM and back unchanged', (blockId, offset) => {
    const point = modelPointToDom(root, pos(blockId, offset))!;
    expect(domPointToModel(root, point)).toEqual(pos(blockId, offset));
  });
});

describe('selection sync', () => {
  it('writes a model selection out and reads the same one back', () => {
    const selection = { anchor: pos('b1', 2), head: pos('b1', 9) };
    expect(writeDomSelection(root, selection)).toBe(true);
    expect(readDomSelection(root)).toEqual(selection);
  });

  it('reports no write needed when the DOM already matches', () => {
    const selection = { anchor: pos('b3', 1), head: pos('b3', 4) };
    writeDomSelection(root, selection);
    expect(writeDomSelection(root, selection)).toBe(false);
  });

  it('spans blocks', () => {
    const selection = { anchor: pos('b1', 1), head: pos('b3', 2) };
    writeDomSelection(root, selection);
    expect(readDomSelection(root)).toEqual(selection);
  });

  it('ignores a selection that sits outside the editor', () => {
    const outside = document.createElement('p');
    outside.textContent = 'elsewhere';
    document.body.append(outside);
    const range = document.createRange();
    range.selectNodeContents(outside);
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    expect(readDomSelection(root)).toBeNull();
  });
});
