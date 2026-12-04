import type { Mark, MarkType } from './types';

const MARK_ORDER: Record<MarkType, number> = { bold: 0, italic: 1, code: 2, link: 3 };

/**
 * Identity of a mark for equality purposes. Links include their href, so runs
 * pointing at different URLs never compare equal and therefore never merge.
 */
export function markKey(mark: Mark): string {
  return mark.type === 'link' ? `link:${mark.attrs.href}` : mark.type;
}

export function sameMark(a: Mark, b: Mark): boolean {
  return markKey(a) === markKey(b);
}

export function findMark(marks: readonly Mark[], type: MarkType): Mark | undefined {
  return marks.find((m) => m.type === type);
}

export function hasMark(marks: readonly Mark[], type: MarkType): boolean {
  return marks.some((m) => m.type === type);
}

export function hasExactMark(marks: readonly Mark[], mark: Mark): boolean {
  return marks.some((m) => sameMark(m, mark));
}

export function sortMarks(marks: readonly Mark[]): readonly Mark[] {
  let sorted = true;
  for (let i = 1; i < marks.length; i += 1) {
    if (MARK_ORDER[marks[i - 1]!.type] > MARK_ORDER[marks[i]!.type]) {
      sorted = false;
      break;
    }
  }
  if (sorted) return marks;
  return [...marks].sort((a, b) => MARK_ORDER[a.type] - MARK_ORDER[b.type]);
}

/** Set semantics: at most one mark of any given type on a run. */
export function withMark(marks: readonly Mark[], mark: Mark): readonly Mark[] {
  const existing = findMark(marks, mark.type);
  if (existing && sameMark(existing, mark)) return marks;
  const next = marks.filter((m) => m.type !== mark.type);
  next.push(mark);
  return sortMarks(next);
}

export function withoutMark(marks: readonly Mark[], type: MarkType): readonly Mark[] {
  if (!hasMark(marks, type)) return marks;
  return marks.filter((m) => m.type !== type);
}

export function sameMarkSet(a: readonly Mark[], b: readonly Mark[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  const sa = sortMarks(a);
  const sb = sortMarks(b);
  for (let i = 0; i < sa.length; i += 1) {
    if (markKey(sa[i]!) !== markKey(sb[i]!)) return false;
  }
  return true;
}
