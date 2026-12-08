import type { ReactNode } from 'react';
import { AnimatedList } from './animated-list';

interface AnimatedMarkdownTableProps {
  children?: ReactNode;
}

/** Keeps content-table semantics while highlighting the row being inspected. */
export const AnimatedMarkdownTable = ({ children }: AnimatedMarkdownTableProps) => (
  <AnimatedList itemSelector="tbody > tr" followPointer className="my-2.5 overflow-x-auto">
    <table className="relative z-10 min-w-full border-collapse text-left [&_td]:border-b [&_td]:border-(--app-border) [&_td]:px-2.5 [&_td]:py-2.5 [&_th]:border-b [&_th]:border-(--app-border) [&_th]:px-2.5 [&_th]:py-2.5">
      {children}
    </table>
  </AnimatedList>
);
