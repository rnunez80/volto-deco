import { describe, it, expect } from 'vitest';
import {
  splitBlocksIntoRow,
  moveBlockIntoColumn,
  insertBlockAsNewColumn,
  moveBlockToContainer,
  moveBlockToRoot,
  isLinearContainerBlock,
  containsBlockId,
} from './split';

describe('splitBlocksIntoRow', () => {
  it('splits two normal blocks into a new Row with 2 columns', () => {
    const formData = {
      blocks: {
        'block-1': { '@type': 'slate', value: ['Title'] },
        'block-2': { '@type': 'image', url: 'https://example.com/logo.png' },
        'block-3': { '@type': 'slate', value: ['Footer'] },
      },
      blocks_layout: {
        items: ['block-1', 'block-2', 'block-3'],
      },
    };

    // Drag block-2 to the right of block-1
    const result = splitBlocksIntoRow(formData, 'block-1', 'block-2', 'right');

    expect(result.blocks_layout.items.length).toBe(2);
    const newRowId = result.newRowId;
    expect(result.blocks_layout.items).toEqual([newRowId, 'block-3']);

    const newRow = result.blocks[newRowId];
    expect(newRow['@type']).toBe('row');
    expect(newRow.blocks_layout.items.length).toBe(2);

    const [col1Id, col2Id] = newRow.blocks_layout.items;
    expect(newRow.blocks[col1Id].blocks['block-1']).toEqual({
      '@type': 'slate',
      value: ['Title'],
    });
    expect(newRow.blocks[col2Id].blocks['block-2']).toEqual({
      '@type': 'image',
      url: 'https://example.com/logo.png',
    });
    expect(newRow.gridTemplate).toBe('1fr 1fr');
  });

  it('splits block to the left correctly', () => {
    const formData = {
      blocks: {
        'block-1': { '@type': 'slate', value: ['Main text'] },
        'block-2': { '@type': 'image', url: 'https://example.com/side.png' },
      },
      blocks_layout: {
        items: ['block-1', 'block-2'],
      },
    };

    // Drag block-2 to the left of block-1
    const result = splitBlocksIntoRow(formData, 'block-1', 'block-2', 'left');

    const newRow = result.blocks[result.newRowId];
    const [col1Id, col2Id] = newRow.blocks_layout.items;

    // Col 1 should be block-2 (dropped on left)
    expect(newRow.blocks[col1Id].blocks['block-2']).toBeDefined();
    // Col 2 should be block-1 (target on right)
    expect(newRow.blocks[col2Id].blocks['block-1']).toBeDefined();
  });

  it('appends a column when target is already a row', () => {
    const formData = {
      blocks: {
        'row-1': {
          '@type': 'row',
          gridTemplate: '1fr 1fr',
          blocks_layout: { items: ['col-a', 'col-b'] },
          blocks: {
            'col-a': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: {},
              blocks_layout: { items: [] },
            },
            'col-b': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: {},
              blocks_layout: { items: [] },
            },
          },
        },
        'block-new': {
          '@type': 'video',
          url: 'https://youtube.com/watch?v=123',
        },
      },
      blocks_layout: {
        items: ['row-1', 'block-new'],
      },
    };

    // Drag block-new to the right of row-1
    const result = splitBlocksIntoRow(formData, 'row-1', 'block-new', 'right');

    expect(result.blocks_layout.items).toEqual(['row-1']);
    const updatedRow = result.blocks['row-1'];
    expect(updatedRow.blocks_layout.items.length).toBe(3);
    expect(updatedRow.gridTemplate).toBe('1fr 1fr 1fr');

    const lastColId = updatedRow.blocks_layout.items[2];
    expect(updatedRow.blocks[lastColId].blocks['block-new']).toBeDefined();
  });

  it('moves block into an existing column via moveBlockIntoColumn', () => {
    const formData = {
      blocks: {
        'row-1': {
          '@type': 'row',
          blocks_layout: { items: ['col-1'] },
          blocks: {
            'col-1': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: {},
              blocks_layout: { items: [] },
            },
          },
        },
        'card-1': { '@type': 'teaser', title: 'Teaser' },
      },
      blocks_layout: {
        items: ['row-1', 'card-1'],
      },
    };

    const moved = moveBlockIntoColumn(formData, 'card-1', 'row-1', 'col-1');

    expect(moved.blocks_layout.items).toEqual(['row-1']);
    expect(moved.blocks['card-1']).toBeUndefined();
    expect(moved.blocks['row-1'].blocks['col-1'].blocks['card-1']).toEqual({
      '@type': 'teaser',
      title: 'Teaser',
    });
    expect(moved.blocks['row-1'].blocks['col-1'].blocks_layout.items).toEqual([
      'card-1',
    ]);
  });

  it('reorders blocks within the same column above and below', () => {
    const formData = {
      blocks: {
        'row-1': {
          '@type': 'row',
          blocks_layout: { items: ['col-1'] },
          blocks: {
            'col-1': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: {
                'block-a': { '@type': 'slate', value: ['A'] },
                'block-b': { '@type': 'slate', value: ['B'] },
                'block-c': { '@type': 'slate', value: ['C'] },
              },
              blocks_layout: { items: ['block-a', 'block-b', 'block-c'] },
            },
          },
        },
      },
      blocks_layout: { items: ['row-1'] },
    };

    // Move block-c before block-a (to the very top)
    const movedToTop = moveBlockIntoColumn(
      formData,
      'block-c',
      'row-1',
      'col-1',
      'block-a',
    );
    expect(
      movedToTop.blocks['row-1'].blocks['col-1'].blocks_layout.items,
    ).toEqual(['block-c', 'block-a', 'block-b']);

    // Move block-a after block-b (to the end, beforeId = null)
    const movedToEnd = moveBlockIntoColumn(
      formData,
      'block-a',
      'row-1',
      'col-1',
      null,
    );
    expect(
      movedToEnd.blocks['row-1'].blocks['col-1'].blocks_layout.items,
    ).toEqual(['block-b', 'block-c', 'block-a']);
  });

  it('adds a 3rd column when dragging a block into a 2-column row', () => {
    const formData = {
      blocks: {
        'row-1': {
          '@type': 'row',
          gridTemplate: '1fr 1fr',
          blocks_layout: { items: ['col-1', 'col-2'] },
          blocks: {
            'col-1': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'block-1': { '@type': 'slate' } },
              blocks_layout: { items: ['block-1'] },
            },
            'col-2': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'block-2': { '@type': 'slate' } },
              blocks_layout: { items: ['block-2'] },
            },
          },
        },
        'block-3': { '@type': 'image' },
      },
      blocks_layout: { items: ['row-1', 'block-3'] },
    };

    // Insert block-3 as new column after col-2
    const result = insertBlockAsNewColumn(
      formData,
      'block-3',
      'row-1',
      'col-2',
      'after',
    );

    const row = result.blocks['row-1'];
    expect(row.blocks_layout.items.length).toBe(3);
    expect(row.gridTemplate).toBe('1fr 1fr 1fr');
    expect(result.blocks['block-3']).toBeUndefined();
  });

  it('preserves existing 3 columns when adding a 4th column via splitBlocksIntoRow', () => {
    const formData = {
      blocks: {
        'row-1': {
          '@type': 'row',
          gridTemplate: '1fr 1fr 1fr',
          blocks_layout: { items: ['col-1', 'col-2', 'col-3'] },
          blocks: {
            'col-1': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'block-1': { '@type': 'slate' } },
              blocks_layout: { items: ['block-1'] },
            },
            'col-2': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'block-2': { '@type': 'slate' } },
              blocks_layout: { items: ['block-2'] },
            },
            'col-3': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'block-3': { '@type': 'slate' } },
              blocks_layout: { items: ['block-3'] },
            },
          },
        },
        'block-4': { '@type': 'image' },
      },
      blocks_layout: { items: ['row-1', 'block-4'] },
    };

    const result = splitBlocksIntoRow(formData, 'row-1', 'block-4', 'right');
    const row = result.blocks['row-1'];
    expect(row.blocks_layout.items.length).toBe(4);
    expect(row.gridTemplate).toBe('1fr 1fr 1fr 1fr');
    expect(row.layoutPreset).toBe('4-col-equal');
  });

  it('does not remove source column when moving block between columns in same row', () => {
    const formData = {
      blocks: {
        'row-1': {
          '@type': 'row',
          blocks_layout: { items: ['col-1', 'col-2', 'col-3'] },
          blocks: {
            'col-1': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'block-1': { '@type': 'slate' } },
              blocks_layout: { items: ['block-1'] },
            },
            'col-2': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: {},
              blocks_layout: { items: [] },
            },
            'col-3': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'block-3': { '@type': 'slate' } },
              blocks_layout: { items: ['block-3'] },
            },
          },
        },
      },
      blocks_layout: { items: ['row-1'] },
    };

    const result = moveBlockIntoColumn(
      formData,
      'block-1',
      'row-1',
      'col-2',
      null,
    );
    const row = result.blocks['row-1'];
    expect(row.blocks_layout.items.length).toBe(3);
    expect(row.blocks['col-1']).toBeDefined();
    expect(row.blocks['col-2'].blocks_layout.items).toEqual(['block-1']);
  });

  it('moves a block from root above an existing item in a column', () => {
    const formData = {
      title: 'My Page',
      description: 'A test page',
      blocks: {
        'row-1': {
          '@type': 'row',
          blocks_layout: { items: ['col-1'] },
          blocks: {
            'col-1': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'existing-item': { '@type': 'image' } },
              blocks_layout: { items: ['existing-item'] },
            },
          },
        },
        'dragged-item': { '@type': 'slate', value: ['New heading'] },
      },
      blocks_layout: { items: ['row-1', 'dragged-item'] },
    };

    // Move dragged-item before existing-item (above)
    const result = moveBlockIntoColumn(
      formData,
      'dragged-item',
      'row-1',
      'col-1',
      'existing-item',
    );

    expect(result.title).toBe('My Page');
    expect(result.description).toBe('A test page');
    expect(result.blocks_layout.items).toEqual(['row-1']);
    expect(result.blocks['dragged-item']).toBeUndefined();

    const col = result.blocks['row-1'].blocks['col-1'];
    expect(col.blocks_layout.items).toEqual(['dragged-item', 'existing-item']);
    expect(col.blocks['dragged-item']).toBeDefined();
  });

  it('moves a block from root below an existing item in a column', () => {
    const formData = {
      title: 'My Page',
      blocks: {
        'row-1': {
          '@type': 'row',
          blocks_layout: { items: ['col-1'] },
          blocks: {
            'col-1': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'existing-item': { '@type': 'image' } },
              blocks_layout: { items: ['existing-item'] },
            },
          },
        },
        'dragged-item': { '@type': 'slate', value: ['New text'] },
      },
      blocks_layout: { items: ['row-1', 'dragged-item'] },
    };

    // Move dragged-item after existing-item (below, beforeBlockId = null)
    const result = moveBlockIntoColumn(
      formData,
      'dragged-item',
      'row-1',
      'col-1',
      null,
    );

    const col = result.blocks['row-1'].blocks['col-1'];
    expect(col.blocks_layout.items).toEqual(['existing-item', 'dragged-item']);
    expect(col.blocks['dragged-item']).toBeDefined();
  });

  it('appends a column to a 2-column row where data is inside targetBlock.data', () => {
    const formData = {
      blocks: {
        'row-1': {
          '@type': 'row',
          data: {
            blocks_layout: { items: ['col-1', 'col-2'] },
            blocks: {
              'col-1': {
                '@type': 'rowColumn',
                width: '1fr',
                blocks: { 'block-1': { '@type': 'slate' } },
                blocks_layout: { items: ['block-1'] },
              },
              'col-2': {
                '@type': 'rowColumn',
                width: '1fr',
                blocks: { 'block-2': { '@type': 'slate' } },
                blocks_layout: { items: ['block-2'] },
              },
            },
          },
        },
        'block-3': { '@type': 'image' },
      },
      blocks_layout: { items: ['row-1', 'block-3'] },
    };

    const result = splitBlocksIntoRow(formData, 'row-1', 'block-3', 'right');
    const updatedRow = result.blocks['row-1'];
    expect(updatedRow.blocks_layout.items.length).toBe(3);
    expect(updatedRow.gridTemplate).toBe('1fr 1fr 1fr');
    expect(updatedRow.data.blocks_layout.items.length).toBe(3);
    const newColId = updatedRow.blocks_layout.items[2];
    expect(updatedRow.blocks[newColId].blocks['block-3']).toBeDefined();
    expect(updatedRow.data.blocks[newColId].blocks['block-3']).toBeDefined();
  });

  it('inserts a column to the right of column 2 when formData has data object', () => {
    const formData = {
      data: {
        blocks: {
          'row-1': {
            '@type': 'row',
            blocks_layout: { items: ['col-1', 'col-2'] },
            blocks: {
              'col-1': {
                '@type': 'rowColumn',
                width: '1fr',
                blocks: { 'block-1': { '@type': 'slate' } },
                blocks_layout: { items: ['block-1'] },
              },
              'col-2': {
                '@type': 'rowColumn',
                width: '1fr',
                blocks: { 'block-2': { '@type': 'slate' } },
                blocks_layout: { items: ['block-2'] },
              },
            },
          },
          'block-outside': { '@type': 'video' },
        },
        blocks_layout: { items: ['row-1', 'block-outside'] },
      },
      blocks: {},
      blocks_layout: { items: [] },
    };

    const result = insertBlockAsNewColumn(
      formData,
      'block-outside',
      'row-1',
      'col-2',
      'after',
    );

    const row = result.blocks['row-1'];
    expect(row.blocks_layout.items.length).toBe(3);
    expect(row.blocks_layout.items[0]).toBe('col-1');
    expect(row.blocks_layout.items[1]).toBe('col-2');
    const thirdColId = row.blocks_layout.items[2];
    expect(row.blocks[thirdColId].blocks['block-outside']).toBeDefined();
    expect(result.data.blocks['row-1'].blocks_layout.items.length).toBe(3);
  });
});

describe('Bidirectional DnD between volto-deco and Group blocks', () => {
  it('detects both direct (volto-groupblock) and .data-nested (eea group) containers', () => {
    expect(
      isLinearContainerBlock({
        '@type': 'group',
        blocks: {},
        blocks_layout: { items: [] },
      }),
    ).toBe(true);
    expect(
      isLinearContainerBlock({
        '@type': 'group',
        data: { blocks: {}, blocks_layout: { items: [] } },
      }),
    ).toBe(true);
    expect(
      isLinearContainerBlock({
        '@type': 'decoGroup',
        blocks: {},
        blocks_layout: { items: [] },
      }),
    ).toBe(true);
    expect(
      isLinearContainerBlock({
        '@type': 'row',
        blocks: {},
        blocks_layout: { items: [] },
      }),
    ).toBe(false);
    expect(
      isLinearContainerBlock({
        '@type': 'rowColumn',
        blocks: {},
        blocks_layout: { items: [] },
      }),
    ).toBe(false);
  });

  it('moves a block from a Deco column into an empty EEA group (replacing default empty slate) and cleans up empty source column', () => {
    const formData = {
      blocks: {
        'row-1': {
          '@type': 'row',
          gridTemplate: '1fr 1fr',
          blocks_layout: { items: ['col-1', 'col-2'] },
          blocks: {
            'col-1': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'b-1': { '@type': 'slate', value: ['Keep'] } },
              blocks_layout: { items: ['b-1'] },
            },
            'col-2': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'b-move': { '@type': 'image', url: 'pic.jpg' } },
              blocks_layout: { items: ['b-move'] },
            },
          },
        },
        'group-1': {
          '@type': 'group',
          data: {
            blocks: {
              'empty-placeholder': {
                '@type': 'slate',
                value: [{ type: 'p', children: [{ text: '' }] }],
                plaintext: '',
              },
            },
            blocks_layout: { items: ['empty-placeholder'] },
          },
        },
      },
      blocks_layout: { items: ['row-1', 'group-1'] },
    };

    const result = moveBlockToContainer(
      formData,
      'b-move',
      'group-1',
      null,
      'inside',
    );

    // Empty placeholder replaced; b-move inserted cleanly
    const groupData = result.blocks['group-1'].data;
    expect(groupData.blocks_layout.items).toEqual(['b-move']);
    expect(groupData.blocks['b-move']).toEqual({
      '@type': 'image',
      url: 'pic.jpg',
    });
    expect(groupData.blocks['empty-placeholder']).toBeUndefined();

    // Emptied col-2 removed from row-1
    expect(result.blocks['row-1'].blocks_layout.items).toEqual(['col-1']);
    expect(result.blocks['row-1'].blocks['col-2']).toBeUndefined();
  });

  it('moves a block from a Deco column into a non-empty direct volto-groupblock and removes emptied single-col row', () => {
    const formData = {
      blocks: {
        'row-1': {
          '@type': 'row',
          blocks_layout: { items: ['col-1'] },
          blocks: {
            'col-1': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'b-only': { '@type': 'slate', value: ['Moving'] } },
              blocks_layout: { items: ['b-only'] },
            },
          },
        },
        'group-1': {
          '@type': 'group',
          blocks: {
            'g-existing': { '@type': 'slate', value: ['Inside group'] },
          },
          blocks_layout: { items: ['g-existing'] },
        },
      },
      blocks_layout: { items: ['row-1', 'group-1'] },
    };

    const result = moveBlockToContainer(
      formData,
      'b-only',
      'group-1',
      'g-existing',
      'top',
    );

    expect(result.blocks_layout.items).toEqual(['group-1']);
    expect(result.blocks['row-1']).toBeUndefined();
    expect(result.blocks['group-1'].blocks_layout.items).toEqual([
      'b-only',
      'g-existing',
    ]);
    expect(result.blocks['group-1'].blocks['b-only']).toEqual({
      '@type': 'slate',
      value: ['Moving'],
    });
  });

  it('drags a block from a Group next to a Deco column to create a new column, preserving non-deleted empty Group', () => {
    const formData = {
      blocks: {
        'row-1': {
          '@type': 'row',
          gridTemplate: '1fr 1fr',
          blocks_layout: { items: ['col-1', 'col-2'] },
          blocks: {
            'col-1': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'b-1': { '@type': 'slate' } },
              blocks_layout: { items: ['b-1'] },
            },
            'col-2': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'b-2': { '@type': 'slate' } },
              blocks_layout: { items: ['b-2'] },
            },
          },
        },
        'group-1': {
          '@type': 'group',
          data: {
            blocks: { 'g-block': { '@type': 'teaser', title: 'From Group' } },
            blocks_layout: { items: ['g-block'] },
          },
        },
      },
      blocks_layout: { items: ['row-1', 'group-1'] },
    };

    const result = insertBlockAsNewColumn(
      formData,
      'g-block',
      'row-1',
      'col-2',
      'after',
    );

    expect(result.blocks['row-1'].blocks_layout.items.length).toBe(3);
    const col3 = result.blocks['row-1'].blocks_layout.items[2];
    expect(result.blocks['row-1'].blocks[col3].blocks['g-block']).toEqual({
      '@type': 'teaser',
      title: 'From Group',
    });
    // Group container still exists even though it is now empty
    expect(result.blocks['group-1']).toBeDefined();
    expect(result.blocks['group-1'].data.blocks_layout.items).toEqual([]);
    expect(result.blocks['group-1'].data.blocks['g-block']).toBeUndefined();
  });

  it('moves an entire Deco row into a Group, supports inner column edits & nested DnD, then drags the row back to Root', () => {
    const initial = {
      blocks: {
        'row-1': {
          '@type': 'row',
          style_name: 'grayBox',
          blockWidth: 'wide',
          gridTemplate: '1fr 1fr',
          blocks_layout: { items: ['col-1', 'col-2'] },
          blocks: {
            'col-1': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'r-b1': { '@type': 'slate', value: ['Col 1'] } },
              blocks_layout: { items: ['r-b1'] },
            },
            'col-2': {
              '@type': 'rowColumn',
              width: '1fr',
              blocks: { 'r-b2': { '@type': 'slate', value: ['Col 2'] } },
              blocks_layout: { items: ['r-b2'] },
            },
          },
        },
        'group-1': {
          '@type': 'group',
          data: {
            blocks: {
              'g-top': { '@type': 'slate', value: ['Header in Group'] },
            },
            blocks_layout: { items: ['g-top'] },
          },
        },
        'root-extra': { '@type': 'image', url: 'extra.png' },
      },
      blocks_layout: { items: ['row-1', 'group-1', 'root-extra'] },
    };

    // 1. Drag entire row-1 into group-1
    const inGroup = moveBlockToContainer(
      initial,
      'row-1',
      'group-1',
      'g-top',
      'bottom',
    );
    expect(inGroup.blocks_layout.items).toEqual(['group-1', 'root-extra']);
    expect(inGroup.blocks['row-1']).toBeUndefined();
    const nestedRow = inGroup.blocks['group-1'].data.blocks['row-1'];
    expect(nestedRow['@type']).toBe('row');
    expect(nestedRow.style_name).toBe('grayBox');
    expect(nestedRow.blockWidth).toBe('wide');
    expect(inGroup.blocks['group-1'].data.blocks_layout.items).toEqual([
      'g-top',
      'row-1',
    ]);

    // 2. While row-1 is nested inside group-1, drag root-extra into row-1's col-1
    const editedInsideGroup = moveBlockIntoColumn(
      inGroup,
      'root-extra',
      'row-1',
      'col-1',
      null,
    );
    expect(editedInsideGroup.blocks_layout.items).toEqual(['group-1']);
    expect(editedInsideGroup.blocks['root-extra']).toBeUndefined();
    expect(
      editedInsideGroup.blocks['group-1'].data.blocks['row-1'].blocks['col-1']
        .blocks_layout.items,
    ).toEqual(['r-b1', 'root-extra']);

    // 3. Drag r-b2 out of the nested row into the enclosing group-1 (triggers nested col cleanup!)
    const extractedToGroup = moveBlockToContainer(
      editedInsideGroup,
      'r-b2',
      'group-1',
      'g-top',
      'bottom',
    );
    const groupAfterExtract = extractedToGroup.blocks['group-1'].data;
    expect(groupAfterExtract.blocks_layout.items).toEqual([
      'g-top',
      'r-b2',
      'row-1',
    ]);
    expect(groupAfterExtract.blocks['row-1'].blocks_layout.items).toEqual([
      'col-1',
    ]);

    // 4. Drag entire row-1 back out to Root below group-1
    const backAtRoot = moveBlockToRoot(
      extractedToGroup,
      'row-1',
      'group-1',
      'bottom',
    );
    expect(backAtRoot.blocks_layout.items).toEqual(['group-1', 'row-1']);
    expect(backAtRoot.blocks['group-1'].data.blocks['row-1']).toBeUndefined();
    expect(backAtRoot.blocks['row-1'].blocks['col-1'].blocks_layout.items).toEqual([
      'r-b1',
      'root-extra',
    ]);
  });

  it('prevents cyclic drops (dragging a Group into itself or into a Row nested inside it)', () => {
    const formData = {
      blocks: {
        'group-outer': {
          '@type': 'group',
          data: {
            blocks: {
              'group-inner': {
                '@type': 'group',
                data: {
                  blocks: { 'b-1': { '@type': 'slate' } },
                  blocks_layout: { items: ['b-1'] },
                },
              },
              'row-inner': {
                '@type': 'row',
                blocks_layout: { items: ['col-1'] },
                blocks: {
                  'col-1': {
                    '@type': 'rowColumn',
                    blocks: {},
                    blocks_layout: { items: [] },
                  },
                },
              },
            },
            blocks_layout: { items: ['group-inner', 'row-inner'] },
          },
        },
      },
      blocks_layout: { items: ['group-outer'] },
    };

    expect(
      containsBlockId(formData.blocks['group-outer'], 'group-inner'),
    ).toBe(true);
    expect(containsBlockId(formData.blocks['group-outer'], 'b-1')).toBe(true);

    // Self drop
    expect(
      moveBlockToContainer(formData, 'group-outer', 'group-outer', null, 'inside'),
    ).toBe(formData);
    // Drop outer group into inner group
    expect(
      moveBlockToContainer(formData, 'group-outer', 'group-inner', null, 'inside'),
    ).toBe(formData);
    // Drop outer group into its own nested row column
    expect(
      moveBlockIntoColumn(formData, 'group-outer', 'row-inner', 'col-1', null),
    ).toBe(formData);
    // Split outer group with its own child
    expect(
      splitBlocksIntoRow(formData, 'b-1', 'group-outer', 'right').blocks,
    ).toBe(formData.blocks);
  });
});
