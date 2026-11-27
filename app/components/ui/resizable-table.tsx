import * as React from "react";
import { useLocation } from "react-router";
import { useResizableColumns } from "~/hooks/useResizableColumns";

interface ResizableTableProps extends React.TableHTMLAttributes<HTMLTableElement> {
  /** Distinguishes tables on the same page; saved widths are stored per page + key. */
  resizeKey?: string;
}

/** Plain <table> whose header columns can be resized by dragging the column border. */
export const ResizableTable = React.forwardRef<HTMLTableElement, ResizableTableProps>(
  ({ resizeKey = "table", ...props }, forwardedRef) => {
    const innerRef = React.useRef<HTMLTableElement | null>(null);
    const { pathname } = useLocation();
    useResizableColumns(innerRef, `${pathname}::${resizeKey}`);

    const setRefs = React.useCallback(
      (node: HTMLTableElement | null) => {
        innerRef.current = node;
        if (typeof forwardedRef === "function") forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      },
      [forwardedRef],
    );

    return <table ref={setRefs} {...props} />;
  },
);
ResizableTable.displayName = "ResizableTable";
