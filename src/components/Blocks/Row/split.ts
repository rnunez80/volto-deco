import { generateId } from '../../../helpers/generateId';
import { type RowBlockData, deriveGridTemplate } from './normalize';

function cloneDeep<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  return JSON.parse(JSON.stringify(obj));
}

type FormData = {
  blocks: Record<string, any>;
  blocks_layout: { items: string[] };
  data?: {
    blocks?: Record<string, any>;
    blocks_layout?: { items: string[] };
    [key: string]: any;
  };
  [key: string]: any;
};

export interface SplitResult extends FormData {
  newRowId: string;
}

export interface ContainerContent {
  blocks: Record<string, any>;
  blocks_layout: { items: string[] };
  nestedInData: boolean;
}

interface SourceLocation {
  rowId: string;
  colId: string;
}

export const isRowType = (b: any): boolean =>
  !!b &&
  (b['@type'] === 'row' ||
    b['@type'] === 'columnsBlock' ||
    b['@type'] === 'gridBlock');

/**
 * Extracts child blocks & layout from any non-row container block.
 * Supports both direct `{ blocks, blocks_layout }` (e.g. `@plone/volto-groupblock`,
 * `rowColumn`, tabs/sections) and nested `{ data: { blocks, blocks_layout } }`
 * (e.g. `@eeacms/volto-group-block`).
 */
export function getContainerContent(block: any): ContainerContent | null {
  if (!block || typeof block !== 'object' || isRowType(block)) {
    return null;
  }

  if (
    block.blocks &&
    typeof block.blocks === 'object' &&
    Array.isArray(block.blocks_layout?.items)
  ) {
    return {
      blocks: block.blocks,
      blocks_layout: block.blocks_layout,
      nestedInData: false,
    };
  }

  if (
    block.data &&
    typeof block.data === 'object' &&
    block.data.blocks &&
    typeof block.data.blocks === 'object' &&
    Array.isArray(block.data.blocks_layout?.items)
  ) {
    return {
      blocks: block.data.blocks,
      blocks_layout: block.data.blocks_layout,
      nestedInData: true,
    };
  }

  if (block['@type'] === 'group' && block.data && typeof block.data === 'object') {
    return {
      blocks: block.data.blocks || {},
      blocks_layout: block.data.blocks_layout || { items: [] },
      nestedInData: true,
    };
  }

  return null;
}

/**
 * Returns true for container blocks such as `group` / `decoGroup` / sections
 * that store a linear sequence of blocks (as opposed to multi-column `row`s
 * or individual `rowColumn` wrappers).
 */
export function isLinearContainerBlock(block: any): boolean {
  if (!block || typeof block !== 'object' || block['@type'] === 'rowColumn') {
    return false;
  }
  return getContainerContent(block) !== null;
}

/**
 * Immutably sets child `blocks` and `blocks_layout.items` on either a direct
 * or `.data`-nested container block.
 */
export function setContainerContent(
  block: any,
  blocks: Record<string, any>,
  items: string[],
): any {
  const existing = getContainerContent(block);
  if (existing?.nestedInData || (!block?.blocks && block?.data && typeof block.data === 'object')) {
    return {
      ...block,
      data: {
        ...(block.data || {}),
        blocks,
        blocks_layout: { items },
      },
    };
  }
  return {
    ...block,
    blocks,
    blocks_layout: { items },
  };
}

/**
 * Detects an untouched empty placeholder block (such as the default empty slate
 * block initialized inside an empty `@eeacms/volto-group-block`).
 */
export function isEmptyPlaceholderBlock(block: any): boolean {
  if (!block || typeof block !== 'object') return false;
  const type = block['@type'];
  if (type === 'empty') return true;
  if (type === 'slate') {
    if (typeof block.plaintext === 'string' && block.plaintext.trim() !== '') {
      return false;
    }
    if (!Array.isArray(block.value) || block.value.length === 0) return true;
    return block.value.every(
      (node: any) =>
        (!node?.children ||
          (Array.isArray(node.children) &&
            node.children.every(
              (child: any) =>
                typeof child?.text === 'string' && child.text === '' && !child.type,
            ))) &&
        (!node?.type || node.type === 'p'),
    );
  }
  if (type === 'text') {
    return !block.text?.blocks?.some((b: any) => b?.text && b.text.trim() !== '');
  }
  return false;
}

const getRowColumns = (row: any): Record<string, any> | null =>
  row?.blocks || row?.data?.blocks || row?.columnsBlocks || null;

const getRowColumnIds = (row: any, colContainers: Record<string, any>): string[] =>
  row?.blocks_layout?.items ||
  row?.data?.blocks_layout?.items ||
  Object.keys(colContainers || {});

const updateRowColumnsData = (
  row: any,
  nextCols: Record<string, any>,
  nextColIds?: string[],
  extraFields: Record<string, any> = {},
): any => {
  const updated: any = {
    ...row,
    blocks: nextCols,
    ...extraFields,
  };
  if (nextColIds) {
    updated.blocks_layout = { items: nextColIds };
  }
  if (row.data && typeof row.data === 'object') {
    updated.data = {
      ...row.data,
      blocks: nextCols,
      ...(nextColIds ? { blocks_layout: { items: nextColIds } } : {}),
    };
  }
  return updated;
};

const getRootBlocksAndLayout = (formData: any) => {
  const rawBlocks =
    formData?.blocks && Object.keys(formData.blocks).length > 0
      ? formData.blocks
      : formData?.data?.blocks;
  const rawLayout =
    formData?.blocks_layout?.items && formData.blocks_layout.items.length > 0
      ? formData.blocks_layout
      : formData?.data?.blocks_layout;
  return { rawBlocks, rawLayout };
};

const buildFormResult = (
  baseFormData: any,
  nextBlocks: Record<string, any>,
  nextLayoutItems: string[],
) => {
  const result: any = {
    ...baseFormData,
    blocks: nextBlocks,
    blocks_layout: { items: nextLayoutItems },
  };
  if (baseFormData?.data && typeof baseFormData.data === 'object') {
    result.data = {
      ...baseFormData.data,
      blocks: nextBlocks,
      blocks_layout: { items: nextLayoutItems },
    };
  }
  return result;
};

/**
 * Recursively locates a block by ID anywhere in `formData` (root, Deco rows/columns,
 * or linear container blocks such as `group`).
 */
export function findBlockById(formData: any, blockId: string): any | null {
  if (!formData || !blockId) return null;
  const { rawBlocks } = getRootBlocksAndLayout(formData);
  const blocksToSearch = rawBlocks || formData.blocks;
  if (!blocksToSearch || typeof blocksToSearch !== 'object') return null;

  const searchMap = (blocksMap: Record<string, any>): any | null => {
    if (!blocksMap || typeof blocksMap !== 'object') return null;
    if (blocksMap[blockId]) return blocksMap[blockId];

    for (const id of Object.keys(blocksMap)) {
      const node = blocksMap[id];
      if (!node || typeof node !== 'object') continue;

      if (isRowType(node)) {
        const cols = getRowColumns(node);
        if (cols) {
          for (const cid of Object.keys(cols)) {
            const col = cols[cid];
            const colBlocks = col?.blocks || col?.data?.blocks;
            const found = searchMap(colBlocks);
            if (found) return found;
          }
        }
      } else {
        const container = getContainerContent(node);
        if (container) {
          const found = searchMap(container.blocks);
          if (found) return found;
        }
      }
    }
    return null;
  };

  return searchMap(blocksToSearch);
}

/**
 * Returns true if `candidateId` exists anywhere inside `node`'s subtree
 * (used for cycle prevention when dragging rows or group containers).
 */
export function containsBlockId(node: any, candidateId: string): boolean {
  if (!node || typeof node !== 'object' || !candidateId) return false;

  if (isRowType(node)) {
    const cols = getRowColumns(node);
    if (!cols) return false;
    for (const cid of Object.keys(cols)) {
      if (cid === candidateId) return true;
      const col = cols[cid];
      const colBlocks = col?.blocks || col?.data?.blocks;
      if (colBlocks && typeof colBlocks === 'object') {
        if (colBlocks[candidateId]) return true;
        for (const innerId of Object.keys(colBlocks)) {
          if (containsBlockId(colBlocks[innerId], candidateId)) return true;
        }
      }
    }
    return false;
  }

  const container = getContainerContent(node);
  if (container) {
    if (container.blocks[candidateId]) return true;
    for (const childId of Object.keys(container.blocks)) {
      if (containsBlockId(container.blocks[childId], candidateId)) return true;
    }
  }

  return false;
}

const isCycleMove = (
  formData: any,
  sourceBlockId: string,
  targetIds: (string | null | undefined)[],
): boolean => {
  const filteredTargets = targetIds.filter((t): t is string => !!t);
  if (filteredTargets.includes(sourceBlockId)) return true;
  const sourceBlock = findBlockById(formData, sourceBlockId);
  if (!sourceBlock) return false;
  return filteredTargets.some((tid) => containsBlockId(sourceBlock, tid));
};

const cleanInnerBlockData = (blockData: any) => {
  if (!blockData || isRowType(blockData)) return blockData;
  if (
    !blockData.style_name &&
    !blockData.styles?.style_name &&
    !blockData.styles?.customClass
  ) {
    return blockData;
  }
  const cleaned = { ...blockData };
  delete cleaned.style_name;
  if (cleaned.styles) {
    cleaned.styles = { ...cleaned.styles };
    delete cleaned.styles.style_name;
    delete cleaned.styles.customClass;
  }
  return cleaned;
};

const makeColumn = (blockId: string, blockData: any) => {
  const id = generateId();
  return {
    id,
    col: {
      '@type': 'rowColumn',
      id,
      width: '1fr',
      blocks: { [blockId]: cleanInnerBlockData(blockData) },
      blocks_layout: { items: [blockId] },
    },
  };
};

const buildPreset = (count: number) =>
  count === 2
    ? '2-col-equal'
    : count === 3
      ? '3-col-equal'
      : count === 4
        ? '4-col-equal'
        : 'custom';

/**
 * Recursively extracts `blockId` from a (blocksMap, layoutItems) level.
 */
function extractFromMap(
  blocksMap: Record<string, any>,
  layoutItems: string[],
  blockId: string,
): { blockData: any | null; source: SourceLocation | null } {
  if (!blocksMap || typeof blocksMap !== 'object') {
    return { blockData: null, source: null };
  }

  // 1. Direct child at this level
  if (blocksMap[blockId]) {
    const blockData = blocksMap[blockId];
    delete blocksMap[blockId];
    const idx = layoutItems.indexOf(blockId);
    if (idx > -1) layoutItems.splice(idx, 1);
    return { blockData, source: null };
  }

  // 2. Recurse into row columns and linear container blocks (e.g. group)
  for (const id of Object.keys(blocksMap)) {
    const node = blocksMap[id];
    if (!node || typeof node !== 'object') continue;

    if (isRowType(node)) {
      const colContainers = getRowColumns(node);
      if (!colContainers || typeof colContainers !== 'object') continue;

      for (const cId of Object.keys(colContainers)) {
        const col = colContainers[cId];
        if (!col) continue;

        const innerBlocks = col.blocks || col.data?.blocks;
        if (!innerBlocks || typeof innerBlocks !== 'object') continue;

        const colLayout = col.blocks_layout ||
          col.data?.blocks_layout || { items: Object.keys(innerBlocks) };
        const colItems = [...(colLayout.items || [])];

        if (innerBlocks[blockId]) {
          const blockData = innerBlocks[blockId];
          const newColBlocks = { ...innerBlocks };
          delete newColBlocks[blockId];
          const newColItems = colItems.filter((itemId) => itemId !== blockId);

          const updatedCol = {
            ...col,
            blocks: newColBlocks,
            blocks_layout: { items: newColItems },
          };
          if (col.data && typeof col.data === 'object') {
            updatedCol.data = {
              ...col.data,
              blocks: newColBlocks,
              blocks_layout: { items: newColItems },
            };
          }

          blocksMap[id] = updateRowColumnsData(node, {
            ...colContainers,
            [cId]: updatedCol,
          });
          return { blockData, source: { rowId: id, colId: cId } };
        }

        // Deeper container inside this column
        const deeper = extractFromMap(innerBlocks, colItems, blockId);
        if (deeper.blockData) {
          const updatedCol = {
            ...col,
            blocks: innerBlocks,
            blocks_layout: { items: colItems },
          };
          if (col.data && typeof col.data === 'object') {
            updatedCol.data = {
              ...col.data,
              blocks: innerBlocks,
              blocks_layout: { items: colItems },
            };
          }
          blocksMap[id] = updateRowColumnsData(node, {
            ...colContainers,
            [cId]: updatedCol,
          });
          return deeper;
        }
      }
    } else {
      const container = getContainerContent(node);
      if (!container) continue;

      const childItems = [...container.blocks_layout.items];
      const deeper = extractFromMap(container.blocks, childItems, blockId);
      if (deeper.blockData) {
        blocksMap[id] = setContainerContent(node, container.blocks, childItems);
        return deeper;
      }
    }
  }

  return { blockData: null, source: null };
}

/**
 * Searches the form data tree (root blocks, nested row columns, and linear container
 * blocks such as `group`) for a block, removes it from its original position and
 * returns the block data, the updated (deep-cloned) form data and where it came from.
 */
export function extractBlockFromFormData(
  formData: FormData,
  blockId: string,
): {
  blockData: any | null;
  newFormData: FormData;
  source: SourceLocation | null;
} {
  if (!formData) {
    return { blockData: null, newFormData: formData, source: null };
  }

  const { rawBlocks, rawLayout } = getRootBlocksAndLayout(formData);
  if (!rawBlocks) {
    return { blockData: null, newFormData: formData, source: null };
  }

  const nextBlocks = cloneDeep(rawBlocks);
  const nextLayoutItems = [...(rawLayout?.items || Object.keys(nextBlocks))];

  const { blockData, source } = extractFromMap(
    nextBlocks,
    nextLayoutItems,
    blockId,
  );
  if (!blockData) {
    return { blockData: null, newFormData: formData, source: null };
  }

  return {
    blockData,
    newFormData: buildFormResult(formData, nextBlocks, nextLayoutItems),
    source,
  };
}

/**
 * Mosaic behaviour: when a block is dragged out of a column and that column
 * is left empty, the column is removed (as long as the row keeps at least one).
 * If all columns in the source row become empty, the row is removed from its parent
 * container's layout (Root or enclosing Group). Never deletes a non-row Group container.
 */
function removeEmptySourceColumnInMap(
  blocksMap: Record<string, any>,
  layoutItems: string[] | undefined,
  source: SourceLocation,
): boolean {
  const row = blocksMap[source.rowId];
  if (row && isRowType(row)) {
    const colContainers = getRowColumns(row);
    if (!colContainers) return true;

    const col = colContainers[source.colId];
    if (!col) return true;

    const colItems: string[] =
      col.blocks_layout?.items || col.data?.blocks_layout?.items || [];
    if (colItems.length > 0) return true;

    const rowItems = getRowColumnIds(row, colContainers);

    let totalBlocks = 0;
    rowItems.forEach((cid) => {
      const c = colContainers[cid];
      const items =
        c?.blocks_layout?.items || c?.data?.blocks_layout?.items || [];
      totalBlocks += items.length;
    });

    if (totalBlocks === 0 && layoutItems) {
      delete blocksMap[source.rowId];
      const rIdx = layoutItems.indexOf(source.rowId);
      if (rIdx > -1) layoutItems.splice(rIdx, 1);
      return true;
    }

    if (rowItems.length <= 1) return true;

    const newItems = rowItems.filter((i) => i !== source.colId);
    const newCols = { ...colContainers };
    delete newCols[source.colId];

    blocksMap[source.rowId] = updateRowColumnsData(row, newCols, newItems, {
      gridTemplate: deriveGridTemplate({ items: newItems }, newCols),
      layoutPreset: undefined,
    });
    return true;
  }

  // Recurse into nested rows / groups
  for (const id of Object.keys(blocksMap)) {
    const node = blocksMap[id];
    if (!node || typeof node !== 'object') continue;

    if (isRowType(node)) {
      const cols = getRowColumns(node);
      if (!cols) continue;
      for (const cid of Object.keys(cols)) {
        const col = cols[cid];
        const colBlocks = col?.blocks || col?.data?.blocks;
        if (!colBlocks) continue;
        const colItems = [
          ...(col.blocks_layout?.items || col.data?.blocks_layout?.items || []),
        ];
        if (removeEmptySourceColumnInMap(colBlocks, colItems, source)) {
          const updatedCol = {
            ...col,
            blocks: colBlocks,
            blocks_layout: { items: colItems },
          };
          if (col.data && typeof col.data === 'object') {
            updatedCol.data = {
              ...col.data,
              blocks: colBlocks,
              blocks_layout: { items: colItems },
            };
          }
          blocksMap[id] = updateRowColumnsData(node, {
            ...cols,
            [cid]: updatedCol,
          });
          return true;
        }
      }
    } else {
      const container = getContainerContent(node);
      if (!container) continue;
      const childItems = [...container.blocks_layout.items];
      if (removeEmptySourceColumnInMap(container.blocks, childItems, source)) {
        blocksMap[id] = setContainerContent(node, container.blocks, childItems);
        return true;
      }
    }
  }

  return false;
}

function removeEmptySourceColumn(
  blocks: Record<string, any>,
  source: SourceLocation | null,
  layoutItems?: string[],
) {
  if (!source) return;
  removeEmptySourceColumnInMap(blocks, layoutItems, source);
}

/**
 * Recursively updates a target node by ID anywhere in `blocksMap`.
 */
function updateBlockInTree(
  blocksMap: Record<string, any>,
  targetId: string,
  updater: (node: any) => any,
): boolean {
  if (!blocksMap || typeof blocksMap !== 'object') return false;

  if (blocksMap[targetId]) {
    blocksMap[targetId] = updater(blocksMap[targetId]);
    return true;
  }

  for (const id of Object.keys(blocksMap)) {
    const node = blocksMap[id];
    if (!node || typeof node !== 'object') continue;

    if (isRowType(node)) {
      const cols = getRowColumns(node);
      if (!cols) continue;
      for (const cid of Object.keys(cols)) {
        const col = cols[cid];
        const colBlocks = col?.blocks || col?.data?.blocks;
        if (!colBlocks) continue;
        if (updateBlockInTree(colBlocks, targetId, updater)) {
          const updatedCol = {
            ...col,
            blocks: colBlocks,
          };
          if (col.data && typeof col.data === 'object') {
            updatedCol.data = {
              ...col.data,
              blocks: colBlocks,
            };
          }
          blocksMap[id] = updateRowColumnsData(node, {
            ...cols,
            [cid]: updatedCol,
          });
          return true;
        }
      }
    } else {
      const container = getContainerContent(node);
      if (!container) continue;
      if (updateBlockInTree(container.blocks, targetId, updater)) {
        blocksMap[id] = setContainerContent(
          node,
          container.blocks,
          container.blocks_layout.items,
        );
        return true;
      }
    }
  }

  return false;
}

/**
 * Recursively locates the container (blocksMap + layoutItems) that directly
 * holds `targetBlockId` and invokes `mutator(containerBlocks, containerItems)`.
 */
function mutateParentOfBlock(
  blocksMap: Record<string, any>,
  layoutItems: string[],
  targetBlockId: string,
  mutator: (
    parentBlocks: Record<string, any>,
    parentItems: string[],
  ) => { blocks: Record<string, any>; items: string[] } | null,
): boolean {
  if (!blocksMap || typeof blocksMap !== 'object') return false;

  if (blocksMap[targetBlockId]) {
    const res = mutator(blocksMap, layoutItems);
    if (res) {
      // Mutate in place at current level
      Object.keys(blocksMap).forEach((k) => {
        if (!(k in res.blocks)) delete blocksMap[k];
      });
      Object.assign(blocksMap, res.blocks);
      layoutItems.splice(0, layoutItems.length, ...res.items);
    }
    return true;
  }

  for (const id of Object.keys(blocksMap)) {
    const node = blocksMap[id];
    if (!node || typeof node !== 'object') continue;

    if (isRowType(node)) {
      const cols = getRowColumns(node);
      if (!cols) continue;
      for (const cid of Object.keys(cols)) {
        const col = cols[cid];
        const colBlocks = col?.blocks || col?.data?.blocks;
        if (!colBlocks) continue;
        const colItems = [
          ...(col.blocks_layout?.items || col.data?.blocks_layout?.items || []),
        ];
        if (mutateParentOfBlock(colBlocks, colItems, targetBlockId, mutator)) {
          const updatedCol = {
            ...col,
            blocks: colBlocks,
            blocks_layout: { items: colItems },
          };
          if (col.data && typeof col.data === 'object') {
            updatedCol.data = {
              ...col.data,
              blocks: colBlocks,
              blocks_layout: { items: colItems },
            };
          }
          blocksMap[id] = updateRowColumnsData(node, {
            ...cols,
            [cid]: updatedCol,
          });
          return true;
        }
      }
    } else {
      const container = getContainerContent(node);
      if (!container) continue;
      const childItems = [...container.blocks_layout.items];
      if (
        mutateParentOfBlock(container.blocks, childItems, targetBlockId, mutator)
      ) {
        blocksMap[id] = setContainerContent(node, container.blocks, childItems);
        return true;
      }
    }
  }

  return false;
}

/**
 * Drops `sourceBlockId` to the left/right of `targetBlockId` (at root OR inside a Group):
 * - target is a regular block -> both are wrapped in a new 2-column row
 * - target is a row -> a new column is prepended/appended to it
 */
export function splitBlocksIntoRow(
  formData: FormData,
  targetBlockId: string,
  sourceBlockId: string,
  position: 'left' | 'right' = 'right',
): SplitResult {
  const { rawBlocks, rawLayout } = getRootBlocksAndLayout(formData);
  const unchanged: SplitResult = {
    blocks: rawBlocks || formData?.blocks,
    blocks_layout: rawLayout || formData?.blocks_layout,
    newRowId: targetBlockId,
  };
  if (
    !rawBlocks ||
    isCycleMove(formData, sourceBlockId, [targetBlockId])
  ) {
    return unchanged;
  }

  const {
    blockData: sourceBlock,
    newFormData,
    source,
  } = extractBlockFromFormData(formData, sourceBlockId);
  if (!sourceBlock) return unchanged;

  const nextBlocks = newFormData.blocks;
  const nextLayoutItems = [...newFormData.blocks_layout.items];
  const targetBlock = findBlockById(newFormData, targetBlockId);
  if (!targetBlock) return unchanged;

  // Case A: target is already a row -> add a column at the edge
  if (isRowType(targetBlock)) {
    const colContainers = getRowColumns(targetBlock);
    const rowLayout = targetBlock.blocks_layout ||
      targetBlock.data?.blocks_layout || { items: [] };

    const { id: newColId, col } = makeColumn(sourceBlockId, sourceBlock);
    const colIds = [...(rowLayout.items || Object.keys(colContainers || {}))];
    const colBlocks: Record<string, any> = { ...(colContainers || {}) };
    colBlocks[newColId] = col;
    if (position === 'left') colIds.unshift(newColId);
    else colIds.push(newColId);
    colIds.forEach((cid) => {
      if (colBlocks[cid]) colBlocks[cid] = { ...colBlocks[cid], width: '1fr' };
    });

    const updatedRow = updateRowColumnsData(targetBlock, colBlocks, colIds, {
      '@type': 'row',
      gridTemplate: deriveGridTemplate({ items: colIds }, colBlocks),
      layoutPreset: buildPreset(colIds.length),
    });

    updateBlockInTree(nextBlocks, targetBlockId, () => updatedRow);

    if (source && source.rowId !== targetBlockId) {
      removeEmptySourceColumn(nextBlocks, source, nextLayoutItems);
    }

    return {
      ...buildFormResult(formData, nextBlocks, nextLayoutItems),
      newRowId: targetBlockId,
    };
  }

  // Case A2: source is already a row and target is a normal block -> add target into source row
  if (isRowType(sourceBlock) && !isRowType(targetBlock)) {
    const srcCols = getRowColumns(sourceBlock) || {};
    const { id: newColId, col } = makeColumn(targetBlockId, targetBlock);
    const colIds = [...getRowColumnIds(sourceBlock, srcCols)];
    const colBlocks: Record<string, any> = { ...srcCols, [newColId]: col };
    if (position === 'left') colIds.push(newColId);
    else colIds.unshift(newColId);
    colIds.forEach((cid) => {
      if (colBlocks[cid]) colBlocks[cid] = { ...colBlocks[cid], width: '1fr' };
    });

    const newRowBlock = updateRowColumnsData(sourceBlock, colBlocks, colIds, {
      '@type': 'row',
      gridTemplate: deriveGridTemplate({ items: colIds }, colBlocks),
      layoutPreset: buildPreset(colIds.length),
    });

    mutateParentOfBlock(
      nextBlocks,
      nextLayoutItems,
      targetBlockId,
      (parentBlocks, parentItems) => {
        const updatedParentBlocks = { ...parentBlocks };
        const targetIdx = parentItems.indexOf(targetBlockId);
        delete updatedParentBlocks[targetBlockId];
        updatedParentBlocks[sourceBlockId] = newRowBlock;
        const updatedParentItems = [...parentItems];
        if (targetIdx > -1) {
          updatedParentItems.splice(targetIdx, 1, sourceBlockId);
        } else {
          updatedParentItems.push(sourceBlockId);
        }
        return { blocks: updatedParentBlocks, items: updatedParentItems };
      },
    );

    return {
      ...buildFormResult(formData, nextBlocks, nextLayoutItems),
      newRowId: sourceBlockId,
    };
  }

  // Case B: wrap target + source in a new row (inside target's parent container)
  const left =
    position === 'left'
      ? makeColumn(sourceBlockId, sourceBlock)
      : makeColumn(targetBlockId, targetBlock);
  const right =
    position === 'left'
      ? makeColumn(targetBlockId, targetBlock)
      : makeColumn(sourceBlockId, sourceBlock);

  const newRowId = generateId();
  const newRow: RowBlockData = {
    '@type': 'row',
    blockWidth: targetBlock.blockWidth || 'default',
    gridGap: '1.5rem',
    gridTemplate: '1fr 1fr',
    layoutPreset: '2-col-equal',
    blocks_layout: { items: [left.id, right.id] },
    blocks: {
      [left.id]: left.col as any,
      [right.id]: right.col as any,
    },
  };

  mutateParentOfBlock(
    nextBlocks,
    nextLayoutItems,
    targetBlockId,
    (parentBlocks, parentItems) => {
      const updatedParentBlocks = { ...parentBlocks };
      const targetIndex = parentItems.indexOf(targetBlockId);
      delete updatedParentBlocks[targetBlockId];
      updatedParentBlocks[newRowId] = newRow;
      const updatedParentItems = [...parentItems];
      if (targetIndex > -1) updatedParentItems.splice(targetIndex, 1, newRowId);
      else updatedParentItems.push(newRowId);
      return { blocks: updatedParentBlocks, items: updatedParentItems };
    },
  );

  removeEmptySourceColumn(nextBlocks, source, nextLayoutItems);

  return {
    ...buildFormResult(formData, nextBlocks, nextLayoutItems),
    newRowId,
  };
}

/**
 * Moves any block (from Root, a Deco column, or a Group) into `targetContainerId`
 * (or to Root when `targetContainerId` is null).
 * - If `targetBlockId` is provided, inserts above (`'top'`) or below (`'bottom'`) it.
 * - If `position === 'inside'` (or `targetBlockId` is null), inserts into the container
 *   and replaces an untouched lone empty placeholder block if present.
 */
export function moveBlockToContainer(
  formData: FormData,
  sourceBlockId: string,
  targetContainerId: string | null,
  targetBlockId: string | null = null,
  position: 'top' | 'bottom' | 'inside' = 'inside',
): FormData {
  const { rawBlocks } = getRootBlocksAndLayout(formData);
  if (
    !rawBlocks ||
    isCycleMove(formData, sourceBlockId, [targetContainerId, targetBlockId])
  ) {
    return formData;
  }

  const {
    blockData: sourceBlock,
    newFormData,
    source,
  } = extractBlockFromFormData(formData, sourceBlockId);
  if (!sourceBlock) return formData;

  const nextBlocks = newFormData.blocks;
  const nextLayoutItems = [...newFormData.blocks_layout.items];

  if (targetContainerId === null) {
    nextBlocks[sourceBlockId] = sourceBlock;
    const targetIdx = targetBlockId
      ? nextLayoutItems.indexOf(targetBlockId)
      : -1;
    if (targetIdx > -1) {
      nextLayoutItems.splice(
        position === 'top' ? targetIdx : targetIdx + 1,
        0,
        sourceBlockId,
      );
    } else {
      nextLayoutItems.push(sourceBlockId);
    }

    removeEmptySourceColumn(nextBlocks, source, nextLayoutItems);
    return buildFormResult(formData, nextBlocks, nextLayoutItems);
  }

  let foundTarget = false;
  updateBlockInTree(nextBlocks, targetContainerId, (containerBlock) => {
    const content = getContainerContent(containerBlock);
    if (!content) return containerBlock;
    foundTarget = true;

    let nextContainerBlocks = { ...content.blocks };
    let nextContainerItems = [...content.blocks_layout.items];

    if (
      position === 'inside' &&
      !targetBlockId &&
      nextContainerItems.length === 1 &&
      isEmptyPlaceholderBlock(nextContainerBlocks[nextContainerItems[0]])
    ) {
      const placeholderId = nextContainerItems[0];
      delete nextContainerBlocks[placeholderId];
      nextContainerItems = [];
    }

    nextContainerBlocks[sourceBlockId] = sourceBlock;

    const targetIdx = targetBlockId
      ? nextContainerItems.indexOf(targetBlockId)
      : -1;
    if (targetIdx > -1) {
      nextContainerItems.splice(
        position === 'top' ? targetIdx : targetIdx + 1,
        0,
        sourceBlockId,
      );
    } else {
      nextContainerItems.push(sourceBlockId);
    }

    return setContainerContent(
      containerBlock,
      nextContainerBlocks,
      nextContainerItems,
    );
  });

  if (!foundTarget) return formData;

  removeEmptySourceColumn(nextBlocks, source, nextLayoutItems);
  return buildFormResult(formData, nextBlocks, nextLayoutItems);
}

/**
 * Moves any block (root, column, or group) to the root level above/below `targetBlockId`.
 */
export function moveBlockToRoot(
  formData: FormData,
  sourceBlockId: string,
  targetBlockId: string,
  position: 'top' | 'bottom' = 'bottom',
): FormData {
  return moveBlockToContainer(
    formData,
    sourceBlockId,
    null,
    targetBlockId,
    position,
  );
}

/**
 * Moves any block into a column of a row (at root or inside a Group), before
 * `beforeBlockId` (or at the end of the column when `beforeBlockId` is null).
 */
export function moveBlockIntoColumn(
  formData: FormData,
  sourceBlockId: string,
  targetRowId: string,
  targetColId: string,
  beforeBlockId: string | null = null,
): FormData {
  if (isCycleMove(formData, sourceBlockId, [targetRowId, targetColId, beforeBlockId])) {
    return formData;
  }

  const {
    blockData: sourceBlock,
    newFormData,
    source,
  } = extractBlockFromFormData(formData, sourceBlockId);
  if (!sourceBlock) return formData;

  const nextBlocks = { ...(newFormData.blocks || {}) };
  const nextLayoutItems = [...(newFormData.blocks_layout?.items || [])];
  const row = findBlockById({ blocks: nextBlocks, blocks_layout: { items: nextLayoutItems } }, targetRowId);
  if (!row) return formData;

  const colContainers = getRowColumns(row);
  const targetCol = colContainers?.[targetColId];
  if (!targetCol) return formData;

  const targetColBlocks = targetCol.blocks || targetCol.data?.blocks || {};
  const targetColLayout = targetCol.blocks_layout ||
    targetCol.data?.blocks_layout || { items: [] };

  const newTargetBlocks = {
    ...targetColBlocks,
    [sourceBlockId]: cleanInnerBlockData(sourceBlock),
  };
  const items: string[] = [...(targetColLayout.items || [])];
  const beforeIdx = beforeBlockId ? items.indexOf(beforeBlockId) : -1;
  if (beforeIdx > -1) items.splice(beforeIdx, 0, sourceBlockId);
  else items.push(sourceBlockId);

  const updatedTargetCol = {
    ...targetCol,
    blocks: newTargetBlocks,
    blocks_layout: { items },
  };
  if (targetCol.data && typeof targetCol.data === 'object') {
    updatedTargetCol.data = {
      ...targetCol.data,
      blocks: newTargetBlocks,
      blocks_layout: { items },
    };
  }

  const updatedRow = updateRowColumnsData(row, {
    ...colContainers,
    [targetColId]: updatedTargetCol,
  });

  updateBlockInTree(nextBlocks, targetRowId, () => updatedRow);

  if (source && source.rowId !== targetRowId) {
    removeEmptySourceColumn(nextBlocks, source, nextLayoutItems);
  }

  return buildFormResult(formData, nextBlocks, nextLayoutItems);
}

/**
 * Inserts a new column containing `sourceBlockId` to the left/right of
 * an existing column `refColId` inside row `targetRowId` (at root or inside a Group).
 */
export function insertBlockAsNewColumn(
  formData: FormData,
  sourceBlockId: string,
  targetRowId: string,
  refColId: string,
  side: 'before' | 'after',
): FormData {
  if (isCycleMove(formData, sourceBlockId, [targetRowId, refColId])) {
    return formData;
  }

  const {
    blockData: sourceBlock,
    newFormData,
    source,
  } = extractBlockFromFormData(formData, sourceBlockId);
  if (!sourceBlock) return formData;

  const nextBlocks = { ...(newFormData.blocks || {}) };
  const nextLayoutItems = [...(newFormData.blocks_layout?.items || [])];
  const row = findBlockById({ blocks: nextBlocks, blocks_layout: { items: nextLayoutItems } }, targetRowId);
  if (!row) return formData;

  const colContainers = getRowColumns(row);
  if (!colContainers) return formData;

  const { id: newColId, col } = makeColumn(sourceBlockId, sourceBlock);
  const colIds: string[] = [...getRowColumnIds(row, colContainers)];
  const refIdx = colIds.indexOf(refColId);
  const insertAt =
    refIdx < 0 ? colIds.length : side === 'before' ? refIdx : refIdx + 1;
  colIds.splice(insertAt, 0, newColId);

  const colBlocks: Record<string, any> = { ...colContainers, [newColId]: col };
  colIds.forEach((cid) => {
    if (colBlocks[cid]) colBlocks[cid] = { ...colBlocks[cid], width: '1fr' };
  });

  const updatedRow = updateRowColumnsData(row, colBlocks, colIds, {
    gridTemplate: deriveGridTemplate({ items: colIds }, colBlocks),
    layoutPreset: buildPreset(colIds.length),
  });

  updateBlockInTree(nextBlocks, targetRowId, () => updatedRow);

  if (source && source.rowId !== targetRowId) {
    removeEmptySourceColumn(nextBlocks, source, nextLayoutItems);
  }

  return buildFormResult(formData, nextBlocks, nextLayoutItems);
}
