import { useEffect, type RefObject } from "react";

const MIN_COLUMN_WIDTH = 50;
const STORAGE_PREFIX = "colwidths:";
const HANDLE_CLASS = "col-resize-handle";
const ACTIVE_CLASS = "col-resizing";

type WidthsByLabel = Record<string, number>;

function readStored(key: string): WidthsByLabel {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: WidthsByLabel = {};
    for (const [label, width] of Object.entries(parsed)) {
      if (typeof width === "number" && Number.isFinite(width) && width >= MIN_COLUMN_WIDTH) {
        result[label] = width;
      }
    }
    return result;
  } catch {
    // storage unavailable or corrupt value: fall back to automatic widths
    return {};
  }
}

function writeStored(key: string, widths: WidthsByLabel): void {
  try {
    if (Object.keys(widths).length === 0) {
      window.localStorage.removeItem(STORAGE_PREFIX + key);
    } else {
      window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(widths));
    }
  } catch {
    // storage unavailable: widths simply won't persist
  }
}

function getHeaderCells(table: HTMLTableElement): HTMLTableCellElement[] {
  const row = table.tHead?.rows[0];
  if (!row) return [];
  const cells = Array.from(row.cells);
  // colspans break column-index mapping; leave such tables alone
  return cells.some((c) => c.colSpan > 1) ? [] : cells;
}

/** Stable per-column identity: header text, de-duplicated, falling back to position. */
function getLabels(cells: HTMLTableCellElement[]): string[] {
  const seen = new Map<string, number>();
  return cells.map((cell, index) => {
    // sort indicators change with sort state, so they can't be part of the identity
    const text = (cell.textContent ?? "").replace(/[▲▼⇅↑↓]/g, "").replace(/\s+/g, " ").trim() || `#${index}`;
    const count = (seen.get(text) ?? 0) + 1;
    seen.set(text, count);
    return count > 1 ? `${text}~${count}` : text;
  });
}

function applyWidths(table: HTMLTableElement, cells: HTMLTableCellElement[], widths: number[]): void {
  cells.forEach((cell, i) => {
    cell.style.width = `${widths[i]}px`;
  });
  table.style.tableLayout = "fixed";
  table.style.width = `${widths.reduce((sum, w) => sum + w, 0)}px`;
  table.dataset.colResized = "true";
}

function clearWidths(table: HTMLTableElement, cells: HTMLTableCellElement[]): void {
  cells.forEach((cell) => {
    cell.style.width = "";
  });
  table.style.tableLayout = "";
  table.style.width = "";
  delete table.dataset.colResized;
}

function measureNatural(table: HTMLTableElement, cells: HTMLTableCellElement[]): number[] {
  clearWidths(table, cells);
  return cells.map((cell) => Math.round(cell.getBoundingClientRect().width));
}

/**
 * Adds drag-to-resize handles to every header cell of the table behind `ref`.
 * Widths persist in localStorage under `storageKey`, keyed by column label so they
 * survive column reordering and show/hide. Double-click a handle to reset the table.
 */
export function useResizableColumns(ref: RefObject<HTMLTableElement | null>, storageKey: string): void {
  useEffect(() => {
    const table = ref.current;
    if (!table) return;

    let stored = readStored(storageKey);
    let lastSignature = "";

    function startDrag(event: PointerEvent, cell: HTMLTableCellElement): void {
      const current = ref.current;
      if (!current) return;
      const cells = getHeaderCells(current);
      const index = cells.indexOf(cell);
      if (index < 0) return;
      const labels = getLabels(cells);

      event.preventDefault();
      event.stopPropagation();

      // Freeze every column at its current rendered width, then move only this one
      const widths = cells.map((c) => Math.round(c.getBoundingClientRect().width));
      applyWidths(current, cells, widths);

      const handle = event.currentTarget as HTMLElement;
      handle.setPointerCapture(event.pointerId);
      handle.classList.add(ACTIVE_CLASS);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      const startX = event.clientX;
      const startWidth = widths[index];

      const onMove = (e: PointerEvent) => {
        widths[index] = Math.max(MIN_COLUMN_WIDTH, Math.round(startWidth + e.clientX - startX));
        applyWidths(current, cells, widths);
      };
      const onEnd = () => {
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onEnd);
        handle.removeEventListener("pointercancel", onEnd);
        handle.classList.remove(ACTIVE_CLASS);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        stored = { ...stored, [labels[index]]: widths[index] };
        writeStored(storageKey, stored);
      };
      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onEnd);
      handle.addEventListener("pointercancel", onEnd);
    }

    function resetWidths(): void {
      const current = ref.current;
      if (!current) return;
      stored = {};
      clearWidths(current, getHeaderCells(current));
      writeStored(storageKey, stored);
    }

    function restoreWidths(current: HTMLTableElement, cells: HTMLTableCellElement[]): void {
      const labels = getLabels(cells);
      if (!labels.some((label) => label in stored)) {
        clearWidths(current, cells);
        return;
      }
      const natural = measureNatural(current, cells);
      applyWidths(
        current,
        cells,
        labels.map((label, i) => stored[label] ?? natural[i]),
      );
    }

    function addHandle(cell: HTMLTableCellElement): void {
      if (cell.querySelector(`:scope > .${HANDLE_CLASS}`)) return;
      if (getComputedStyle(cell).position === "static") {
        cell.style.position = "relative";
      }
      const handle = document.createElement("span");
      handle.className = HANDLE_CLASS;
      handle.setAttribute("role", "separator");
      handle.setAttribute("aria-orientation", "vertical");
      handle.title = "Drag to resize. Double-click to reset.";
      handle.addEventListener("pointerdown", (e) => startDrag(e, cell));
      handle.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        resetWidths();
      });
      handle.addEventListener("click", (e) => e.stopPropagation());
      cell.appendChild(handle);
    }

    function sync(): void {
      const current = ref.current;
      if (!current) return;
      const cells = getHeaderCells(current);
      cells.forEach(addHandle);

      // Header set or order changed (column picker, re-render): re-map saved widths
      const signature = getLabels(cells).join("|");
      if (signature !== lastSignature && cells.length > 0) {
        lastSignature = signature;
        restoreWidths(current, cells);
      }
    }

    sync();

    // React can re-create header cells (sorting, column toggles, data loads)
    const observer = new MutationObserver(sync);
    observer.observe(table, { childList: true, subtree: true });

    return () => observer.disconnect();
  }, [ref, storageKey]);
}
