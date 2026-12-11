import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useDispatch } from 'react-redux';
import { setSidebarTab } from '@plone/volto/actions/sidebar/sidebar';
import Icon from '@plone/volto/components/theme/Icon/Icon';
import {
  applyBlockDefaults,
  applyBlockInitialValue,
  getBlocksFieldname,
  blockHasValue,
  buildStyleClassNamesFromData,
  buildStyleObjectFromData,
  buildStyleClassNamesExtenders,
} from '@plone/volto/helpers/Blocks/Blocks';
import dragSVG from '@plone/volto/icons/drag.svg';
import { defineMessages, useIntl } from 'react-intl';
import cx from 'classnames';
import config from '@plone/volto/registry';
import BlockChooserButton from '@plone/volto/components/manage/BlockChooser/BlockChooserButton';
import SidebarPortal from '@plone/volto/components/manage/Sidebar/SidebarPortal';
import trashSVG from '@plone/volto/icons/delete.svg';
import {
  splitBlocksIntoRow,
  moveBlockToRoot,
  moveBlockToContainer,
  isLinearContainerBlock,
  isEmptyPlaceholderBlock,
  findBlockById,
  containsBlockId,
} from '../../../../../../components/Blocks/Row/split';
import {
  DecoFormContext,
  useDecoFormContext,
  type DecoFormContextValue,
} from '../../../../../../components/Blocks/Row/DecoFormContext';
import StandaloneRowSettings from '../../../../../../components/Blocks/Row/StandaloneRowSettings';

const messages = defineMessages({
  delete_block: {
    id: 'delete_block',
    defaultMessage: 'delete {type} block',
  },
  drag_block: {
    id: 'drag_block',
    defaultMessage: 'drag {type} block',
  },
});

interface EditBlockWrapperProps {
  blockProps: Record<string, any>;
  draginfo: {
    innerRef?: React.Ref<HTMLDivElement>;
    draggableProps?: Record<string, any>;
    [key: string]: any;
  };
  children?: React.ReactNode;
}

type DropPosition = 'top' | 'bottom' | 'left' | 'right' | 'inside' | null;

const EditBlockWrapper: React.FC<EditBlockWrapperProps> = (props) => {
  const intl = useIntl();
  const { blockProps, draginfo, children } = props;
  const {
    allowedBlocks,
    showRestricted,
    block,
    blocksConfig,
    selected,
    multiSelected,
    type,
    onChangeBlock,
    onChangeFormData,
    onDeleteBlock,
    onInsertBlock,
    onSelectBlock,
    onMutateBlock,
    data: originalData,
    editable,
    properties,
    showBlockChooser,
    navRoot,
    contentType,
  } = blockProps;

  const hideHandler = (data: any) => {
    return (
      !!data.fixed ||
      (!config.experimental?.addBlockButton?.enabled &&
        !(blockHasValue(data) && blockProps.editable))
    );
  };

  const [dropPosition, setDropPosition] = useState<DropPosition>(null);
  const parentContext = useDecoFormContext();

  const data = applyBlockDefaults({ data: originalData, ...blockProps, intl });
  const isSelectedOrMulti = selected || multiSelected;
  const required =
    typeof data.required === 'boolean'
      ? data.required
      : Array.isArray(config.blocks?.requiredBlocks) &&
        config.blocks.requiredBlocks.includes(type);

  let classNames = buildStyleClassNamesFromData(data.styles);
  classNames = buildStyleClassNamesExtenders({
    block,
    content: properties,
    data,
    classNames,
  });
  const style = buildStyleObjectFromData(data);

  const styleMergedWithDragProps = {
    ...draginfo.draggableProps,
    style: { ...style, ...draginfo.draggableProps?.style },
  };

  const isRootLevel = parentContext === null;
  const isInsideRowColumn =
    !!blockProps.isContainer ||
    blockProps.properties?.['@type'] === 'rowColumn' ||
    properties?.['@type'] === 'rowColumn' ||
    String(properties?.id || '').startsWith('col-') ||
    parentContext?.parentContainerType === 'row';
  const isInsideLinearContainer = !isRootLevel && !isInsideRowColumn;
  const isNested =
    !isRootLevel || isInsideRowColumn || blockProps.isMainForm === false;
  const isLinearContainer = isLinearContainerBlock(data);

  if (isNested) {
    classNames = classNames.filter(
      (c: string) => !c.startsWith('has--block-width--') && c !== 'full-width',
    );
  }

  // Ref-backed atomic root form bridge so nested containers (Groups, Rows-inside-Groups)
  // can read the full page tree and emit a single atomic root onChangeFormData.
  const rootControllerRef = useRef({
    properties,
    onChangeFormData,
    onSelectBlock,
  });
  rootControllerRef.current = {
    properties,
    onChangeFormData,
    onSelectBlock,
  };

  const selfSelectRef = useRef(onSelectBlock);
  selfSelectRef.current = onSelectBlock;
  const parentContextRef = useRef(parentContext);
  parentContextRef.current = parentContext;

  const getRootFormData = () =>
    parentContextRef.current
      ? parentContextRef.current.getRootFormData()
      : rootControllerRef.current.properties;

  const emitRootFormData = (nextFormData: any) => {
    if (parentContextRef.current) {
      parentContextRef.current.onChangeRootFormData(nextFormData);
    } else {
      rootControllerRef.current.onChangeFormData?.(nextFormData);
    }
  };

  const childContext: DecoFormContextValue = useMemo(
    () => ({
      getRootFormData: () =>
        parentContextRef.current
          ? parentContextRef.current.getRootFormData()
          : rootControllerRef.current.properties,
      onChangeRootFormData: (nextFormData: any) => {
        if (parentContextRef.current) {
          parentContextRef.current.onChangeRootFormData(nextFormData);
        } else {
          rootControllerRef.current.onChangeFormData?.(nextFormData);
        }
      },
      onSelectRootBlock: (
        id: string | null,
        isMultipleSelection?: boolean,
        event?: any,
      ) => {
        if (parentContextRef.current) {
          parentContextRef.current.onSelectRootBlock(
            id,
            isMultipleSelection,
            event,
          );
        } else {
          rootControllerRef.current.onSelectBlock?.(
            id,
            isMultipleSelection,
            event,
          );
        }
      },
      parentContainerId: block,
      parentContainerType: type,
      ancestorIds: [...(parentContext?.ancestorIds || []), block],
      isInsideRowColumn: type === 'row',
      selectAncestorChain: () => {
        parentContextRef.current?.selectAncestorChain();
        selfSelectRef.current?.(block, false);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [block, type, parentContext?.ancestorIds.join(',')],
  );

  const dispatch = useDispatch();
  const prevSelectedRef = useRef(selected);

  // Volto's Edit.jsx skips setSidebarTab when sidebarTab === 2 (which in stock Volto was Order,
  // but in volto-deco is the Row tab). Ensure selecting a standalone non-row block switches to its tab.
  useEffect(() => {
    if (
      !prevSelectedRef.current &&
      selected &&
      !isNested &&
      type !== 'row' &&
      editable
    ) {
      const tab = blockProps.manage ? 1 : blocksConfig?.[type]?.sidebarTab || 0;
      dispatch(setSidebarTab(tab));
    }
    prevSelectedRef.current = selected;
  }, [
    selected,
    isNested,
    type,
    editable,
    blockProps.manage,
    blocksConfig,
    dispatch,
  ]);

  useEffect(() => {
    const clear = () => {
      setDropPosition(null);
      if (typeof document !== 'undefined') {
        document.body.classList.remove('is-dragging-volto-block');
      }
    };
    window.addEventListener('dragend', clear);
    window.addEventListener('drop', clear);
    return () => {
      window.removeEventListener('dragend', clear);
      window.removeEventListener('drop', clear);
    };
  }, []);

  const ROW_BETWEEN_DROP_ZONE = 14;

  const isAtContainerVerticalEdge = (e: React.DragEvent<HTMLDivElement>) => {
    if ((type !== 'row' && !isLinearContainer) || isInsideRowColumn) {
      return false;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.height < ROW_BETWEEN_DROP_ZONE * 3) return false;
    return (
      e.clientY - rect.top <= ROW_BETWEEN_DROP_ZONE ||
      rect.bottom - e.clientY <= ROW_BETWEEN_DROP_ZONE
    );
  };

  const computeDropPosition = (
    e: React.DragEvent<HTMLDivElement>,
  ): Exclude<DropPosition, null> => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relY = (e.clientY - rect.top) / rect.height;
    if (isInsideRowColumn) {
      return relY < 0.5 ? 'top' : 'bottom';
    }
    if (isLinearContainer) {
      if (isAtContainerVerticalEdge(e)) {
        return relY < 0.5 ? 'top' : 'bottom';
      }
      return 'inside';
    }
    if (type === 'row') {
      return relY < 0.5 ? 'top' : 'bottom';
    }
    const relX = (e.clientX - rect.left) / rect.width;
    if (relX < 0.2) return 'left';
    if (relX > 0.8) return 'right';
    return relY < 0.5 ? 'top' : 'bottom';
  };

  // When the pointer is over a row (except its top/bottom 14px drop zone)
  // or over a descendant block inside a Group container, let the inner
  // RowEdit or inner EditBlockWrapper claim the drop without duplicate indicators.
  const isOverInnerDropZone = (e: React.DragEvent<HTMLDivElement>) => {
    if (isInsideRowColumn) return false;
    if (type === 'row') {
      return !isAtContainerVerticalEdge(e);
    }
    const target = e.target as HTMLElement | null;
    if (!target || typeof target.closest !== 'function') return false;
    if (isLinearContainer) {
      if (isAtContainerVerticalEdge(e)) return false;
      const innerBlock = target.closest('[data-block-id]');
      if (
        innerBlock &&
        innerBlock !== e.currentTarget &&
        e.currentTarget.contains(innerBlock)
      ) {
        return true;
      }
      const innerCol = target.closest('.row-column');
      return !!innerCol && e.currentTarget.contains(innerCol);
    }
    const col = target.closest('.row-column');
    return !!col && e.currentTarget.contains(col);
  };

  const isDragCycle = (draggingId: string): boolean => {
    if (!draggingId || draggingId === block) return true;
    if (parentContext?.ancestorIds.includes(draggingId)) return true;
    const rootData = getRootFormData();
    const draggedNode = findBlockById(rootData, draggingId);
    return !!(draggedNode && containsBlockId(draggedNode, block));
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    const draggingId =
      typeof window !== 'undefined'
        ? (window as any).__volto_dragging_block_id
        : null;
    if (!draggingId || isDragCycle(draggingId)) {
      if (dropPosition !== null) setDropPosition(null);
      return;
    }
    if (isOverInnerDropZone(e)) {
      if (dropPosition !== null) setDropPosition(null);
      return;
    }
    // A column (or another block) inside this one already claimed the event
    if ((e.nativeEvent as any).__voltoDropHandled) {
      if (dropPosition !== null) setDropPosition(null);
      return;
    }

    if (isInsideRowColumn) {
      // Reordering above or below within the same Deco column
      const currentItems: string[] = properties?.blocks_layout?.items || [];
      if (currentItems.includes(draggingId) && currentItems.includes(block)) {
        (e.nativeEvent as any).__voltoDropHandled = true;
        e.preventDefault();
        const rect = e.currentTarget.getBoundingClientRect();
        const relY = (e.clientY - rect.top) / rect.height;
        const pos = relY < 0.5 ? 'top' : 'bottom';
        if (pos !== dropPosition) setDropPosition(pos);
      }
      return;
    }

    (e.nativeEvent as any).__voltoDropHandled = true;
    e.preventDefault();
    const pos = computeDropPosition(e);
    if (pos !== dropPosition) setDropPosition(pos);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDropPosition(null);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if ((e.nativeEvent as any).__voltoDropHandled) return;
    if (!dropPosition && isOverInnerDropZone(e)) {
      return;
    }
    const draggingId =
      e.dataTransfer.getData('text/volto-block-id') ||
      e.dataTransfer.getData('application/x-volto-block-id') ||
      (typeof window !== 'undefined'
        ? (window as any).__volto_dragging_block_id
        : null);
    const pos = dropPosition || computeDropPosition(e);

    if (
      draggingId &&
      !isDragCycle(draggingId) &&
      properties &&
      onChangeFormData
    ) {
      if (isInsideRowColumn) {
        const currentItems: string[] = properties.blocks_layout?.items || [];
        if (currentItems.includes(draggingId) && currentItems.includes(block)) {
          (e.nativeEvent as any).__voltoDropHandled = true;
          e.preventDefault();
          e.stopPropagation();

          const items = currentItems.filter((id) => id !== draggingId);
          const targetIdx = items.indexOf(block);
          const insertIdx = pos === 'top' ? targetIdx : targetIdx + 1;
          items.splice(insertIdx, 0, draggingId);

          onChangeFormData({
            ...properties,
            blocks_layout: { items },
          });

          if (onSelectBlock) {
            onSelectBlock(draggingId);
          }

          setDropPosition(null);
          if (typeof window !== 'undefined') {
            (window as any).__volto_dragging_block_id = null;
          }
          if (typeof document !== 'undefined') {
            document.body.classList.remove('is-dragging-volto-block');
          }
          return;
        }
        // If dragged block is from outside this column, don't claim it here so it bubbles to RowEdit
        setDropPosition(null);
        return;
      }

      (e.nativeEvent as any).__voltoDropHandled = true;
      e.preventDefault();
      e.stopPropagation();

      const rootFormData = getRootFormData();

      if (pos === 'inside' && isLinearContainer) {
        const result = moveBlockToContainer(
          rootFormData,
          draggingId,
          block,
          null,
          'inside',
        );
        emitRootFormData(result);
        onSelectBlock?.(block);
      } else if (pos === 'left' || pos === 'right') {
        const result = splitBlocksIntoRow(rootFormData, block, draggingId, pos);
        emitRootFormData(result);
        parentContext?.selectAncestorChain();
        if (onSelectBlock && result.newRowId) {
          onSelectBlock(result.newRowId);
        }
      } else if (isInsideLinearContainer && parentContext) {
        const edgePos = (pos === 'top' ? 'top' : 'bottom') as 'top' | 'bottom';
        const currentItems: string[] = properties.blocks_layout?.items || [];
        const isOnlyEmptyPlaceholder =
          currentItems.length === 1 &&
          currentItems[0] === block &&
          isEmptyPlaceholderBlock(data);
        const result = isOnlyEmptyPlaceholder
          ? moveBlockToContainer(
              rootFormData,
              draggingId,
              parentContext.parentContainerId,
              null,
              'inside',
            )
          : moveBlockToContainer(
              rootFormData,
              draggingId,
              parentContext.parentContainerId,
              block,
              edgePos,
            );
        emitRootFormData(result);
        parentContext.selectAncestorChain();
        if (onSelectBlock) {
          onSelectBlock(draggingId);
        }
      } else {
        const edgePos = (pos === 'top' ? 'top' : 'bottom') as 'top' | 'bottom';
        const result = moveBlockToRoot(
          rootFormData,
          draggingId,
          block,
          edgePos,
        );
        emitRootFormData(result);
        if (onSelectBlock) {
          onSelectBlock(draggingId);
        }
      }

      setDropPosition(null);
      if (typeof window !== 'undefined') {
        (window as any).__volto_dragging_block_id = null;
      }
      if (typeof document !== 'undefined') {
        document.body.classList.remove('is-dragging-volto-block');
      }
    }
  };

  // When clicking on a block inside a column of a row, let the inner block
  // handle the click / Cmd+click so only that inner block is selected.
  // When clicking on the row itself (outside any inner block), select the row.
  const isInsideInnerBlock = (e: React.SyntheticEvent<HTMLDivElement>) => {
    if (type !== 'row' || isInsideRowColumn) return false;
    const target = e.target as HTMLElement | null;
    if (!target || typeof target.closest !== 'function') return false;
    const innerBlock = target.closest('.row-column [data-block-id]');
    return !!innerBlock && e.currentTarget.contains(innerBlock);
  };

  const notifyRowContainerSelected = (isMulti: boolean) => {
    if (type === 'row' && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('voltoSelectRowContainer', {
          detail: { block, isMultipleSelection: isMulti },
        }),
      );
    }
  };

  const handleModifierClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.target as Node)) return;
    if (isInsideInnerBlock(e)) return;
    const isMultipleSelection = e.shiftKey || e.ctrlKey || e.metaKey;
    if (isMultipleSelection && onSelectBlock) {
      e.preventDefault();
      e.stopPropagation();
      notifyRowContainerSelected(true);
      onSelectBlock(block, type === 'row' && multiSelected ? false : true, e);
    } else if (!selected && onSelectBlock && !e.defaultPrevented) {
      // Allow clicking unselected blocks (like buttons, images, etc.) to select them
      const tag = ((e.target as HTMLElement)?.tagName || '').toLowerCase();
      if (!['button', 'input', 'textarea', 'select', 'a'].includes(tag)) {
        notifyRowContainerSelected(false);
        onSelectBlock(block, false, e);
      }
    }
  };

  return (
    <div
      ref={draginfo.innerRef}
      {...styleMergedWithDragProps}
      data-block-id={block}
      className={cx(
        `block-editor-${data['@type']}`,
        'has-horizontal-drop-zone',
        classNames,
        {
          [data.align]: data.align,
          [`has--block-width--${
            data['@type'] === 'headerTitle'
              ? 'full'
              : data.blockWidth || 'default'
          }`]:
            !isNested &&
            !classNames.some((c: string) => c.startsWith('has--block-width--')),
          'is-nested-block': isNested,
          'is-root-block': !isNested,
          'is-selected': selected,
          'is-multi-selected': multiSelected,
          selected: isSelectedOrMulti,
          multiSelected: multiSelected,
        },
      )}
      onMouseDownCapture={(e) => {
        if (!e.currentTarget.contains(e.target as Node)) return;
        if (isInsideInnerBlock(e)) return;
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
          e.preventDefault();
        }
      }}
      onClickCapture={handleModifierClick}
      onDragOverCapture={handleDragOver}
      onDragLeave={handleDragLeave}
      onDropCapture={handleDrop}
    >
      {/* Mosaic drop indicators: inside container, vertical column split, or horizontal above/below */}
      {!isInsideRowColumn && dropPosition === 'inside' && (
        <div className="mosaic-drop-inside" />
      )}
      {!isInsideRowColumn && dropPosition && dropPosition !== 'inside' && (
        <div
          className={cx(
            'mosaic-drop-line',
            dropPosition === 'left' || dropPosition === 'right'
              ? 'vertical'
              : 'horizontal',
            dropPosition,
          )}
        />
      )}

      <div style={{ position: 'relative' }}>
        {!hideHandler(data) && (
          <div
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              const isMultipleSelection = e.shiftKey || e.ctrlKey || e.metaKey;
              notifyRowContainerSelected(isMultipleSelection);
              if (onSelectBlock) {
                onSelectBlock(
                  block,
                  type === 'row' && multiSelected && isMultipleSelection
                    ? false
                    : isMultipleSelection,
                  e,
                );
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.stopPropagation();
                const isMultipleSelection =
                  e.shiftKey || e.ctrlKey || e.metaKey;
                notifyRowContainerSelected(isMultipleSelection);
                if (onSelectBlock) {
                  onSelectBlock(
                    block,
                    type === 'row' && multiSelected && isMultipleSelection
                      ? false
                      : isMultipleSelection,
                    e,
                  );
                }
              }
            }}
            draggable={true}
            onDragStart={(e) => {
              e.stopPropagation();
              e.dataTransfer.setData('text/volto-block-id', block);
              e.dataTransfer.setData('application/x-volto-block-id', block);
              e.dataTransfer.effectAllowed = 'move';
              if (typeof window !== 'undefined') {
                (window as any).__volto_dragging_block_id = block;
              }
              if (typeof document !== 'undefined') {
                document.body.classList.add('is-dragging-volto-block');
              }
            }}
            onDragEnd={() => {
              if (typeof window !== 'undefined') {
                (window as any).__volto_dragging_block_id = null;
              }
              if (typeof document !== 'undefined') {
                document.body.classList.remove('is-dragging-volto-block');
              }
              setDropPosition(null);
            }}
            className={cx('drag handle wrapper', {
              'is-selected': selected,
              'is-multi-selected': multiSelected,
              'is-nested-handle': isNested,
              'is-root-handle': !isNested,
              'is-row-handle': type === 'row',
            })}
            aria-label={intl.formatMessage(messages.drag_block, { type })}
            title={
              type === 'row'
                ? 'Drag entire Row'
                : 'Drag to reorder or move block'
            }
          >
            <Icon name={dragSVG} size={type === 'row' ? '12px' : '16px'} />
            {type === 'row' && <span className="row-handle-label">Row</span>}
          </div>
        )}
        <div className={`ui drag block inner ${type}`}>
          <DecoFormContext.Provider value={childContext}>
            {children}
          </DecoFormContext.Provider>
          {selected && !required && editable && (
            <button
              type="button"
              onClick={() => onDeleteBlock(block, true)}
              className="block-delete-button delete-button"
              aria-label={intl.formatMessage(messages.delete_block, { type })}
              title={
                intl.formatMessage(messages.delete_block, { type }) ||
                'Delete block'
              }
            >
              <Icon name={trashSVG} size="18px" />
            </button>
          )}
          {config.experimental?.addBlockButton?.enabled && showBlockChooser && (
            <BlockChooserButton
              data={data}
              block={block}
              onInsertBlock={(id: string, value: any) => {
                if (blockHasValue(data)) {
                  onSelectBlock(onInsertBlock(id, value));
                } else {
                  const blocksFieldname = getBlocksFieldname(properties);
                  const newFormData = applyBlockInitialValue({
                    id,
                    value,
                    blocksConfig,
                    formData: {
                      ...properties,
                      [blocksFieldname]: {
                        ...properties[blocksFieldname],
                        [id]: value || null,
                      },
                    },
                    intl,
                  });
                  const newValue = newFormData[blocksFieldname][id];
                  onChangeBlock(id, newValue);
                }
              }}
              onMutateBlock={onMutateBlock}
              allowedBlocks={allowedBlocks}
              showRestricted={showRestricted}
              blocksConfig={blocksConfig}
              size="24px"
              properties={properties}
              navRoot={navRoot}
              contentType={contentType}
            />
          )}
        </div>
      </div>

      {selected &&
        !isNested &&
        type !== 'row' &&
        (!properties?.blocks_layout?.items ||
          properties.blocks_layout.items.includes(block)) && (
          <SidebarPortal selected={selected} tab="sidebar-row">
            <StandaloneRowSettings
              block={block}
              type={type}
              data={data}
              onChangeBlock={onChangeBlock}
              onChangeFormData={onChangeFormData}
              onSelectBlock={onSelectBlock}
              properties={properties}
            />
          </SidebarPortal>
        )}
    </div>
  );
};

export default EditBlockWrapper;
