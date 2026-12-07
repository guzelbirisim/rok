import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { ShellFrame, type ShellFrameProps } from './ShellFrame';

const page = createElement('section', null, 'quest');
const summary = createElement('aside', null, 'who is here');

function frame(compact: boolean, withSummary: boolean): ReactNode {
  const chrome = (name: string) => createElement('nav', null, name);
  const props: ShellFrameProps = {
    compact,
    inGame: false,
    page,
    summary: compact && withSummary ? summary : null,
    topBar: chrome('top'),
    banner: chrome('banner'),
    bottomTabs: chrome('tabs'),
    note: chrome('note'),
    overlay: chrome('overlay'),
  };
  return ShellFrame(props);
}

type Props = { children?: ReactNode; hidden?: boolean };

/** The ancestors of `target` with its slot in each, which is what React matches to keep a component mounted. */
function pathTo(node: ReactNode, target: ReactElement): { el: ReactElement<Props>; slot: number }[] | null {
  if (node === target) return [];
  if (!isValidElement<Props>(node)) return null;
  const kids = node.props.children;
  for (const [slot, kid] of (Array.isArray(kids) ? kids : [kids]).entries()) {
    const rest = pathTo(kid, target);
    if (rest) return [{ el: node, slot }, ...rest];
  }
  return null;
}

const shape = (tree: ReactNode) => pathTo(tree, page)?.map(({ el, slot }) => [el.type, slot]);

describe('ShellFrame', () => {
  it('keeps the page in place when the window switches to picture-in-picture, so its state survives', () => {
    expect(shape(frame(false, false))).not.toBeUndefined();
    expect(shape(frame(true, false))).toEqual(shape(frame(false, false)));
    expect(shape(frame(true, true))).toEqual(shape(frame(false, true)));
  });

  it('hides a page with no compact view behind the summary instead of dropping it', () => {
    const tree = frame(true, true);
    expect(pathTo(tree, summary)).not.toBeNull();
    expect(pathTo(tree, page)?.some(({ el }) => el.props.hidden)).toBe(true);
    expect(pathTo(frame(true, false), page)?.some(({ el }) => el.props.hidden)).toBe(false);
  });
});
