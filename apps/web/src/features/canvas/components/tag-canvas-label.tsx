import type { NodeProps } from '@xyflow/react';
import { Handle, Position } from '@xyflow/react';
import type { CSSProperties } from 'react';

import { cn } from '@repo/ui/cn';

import type { TagCanvasLabelNode } from '../tag-canvas.type';
import { TAG_CANVAS_NEUTRAL_GRADIENT } from '../tag-canvas-gradient';

/** A group hub or a tag circle: a gradient disc with its name on a chip, so the name reads on any color. */
export function TagCanvasLabel({ data }: NodeProps<TagCanvasLabelNode>) {
  const isGroup = data.kind === 'group';

  return (
    <div
      style={{ backgroundImage: data.gradient ?? TAG_CANVAS_NEUTRAL_GRADIENT }}
      className={cn(
        'flex size-full items-center justify-center rounded-full shadow-sm ring-1 ring-border ring-inset',
        data.isDimmed && 'opacity-50',
      )}
    >
      {/* React Flow turns pointer events off here, and the title must still show a cut-off name on hover. */}
      <span
        title={data.text}
        className={cn(
          'pointer-events-auto max-w-[92%] truncate rounded-full bg-bg/85 text-fg backdrop-blur-xs',
          isGroup ? 'px-3 py-1.5 t-l-1' : 'px-2 py-0.5 t-l-4',
        )}
      >
        {data.text}
      </span>
      <TagCanvasCenterHandles />
    </div>
  );
}

// *** TagCanvasCenterHandles ***
// Lines end at a handle. Both sit unseen in the middle, so every line points at the center.
const CENTER_HANDLE: CSSProperties = {
  top: '50%',
  left: '50%',
  width: 0,
  height: 0,
  minWidth: 0,
  minHeight: 0,
  border: 0,
  opacity: 0,
};

function TagCanvasCenterHandles() {
  return (
    <>
      <Handle
        type="source"
        position={Position.Top}
        isConnectable={false}
        style={CENTER_HANDLE}
      />
      <Handle
        type="target"
        position={Position.Top}
        isConnectable={false}
        style={CENTER_HANDLE}
      />
    </>
  );
}
