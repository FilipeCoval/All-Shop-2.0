export type FloatingAssistantPosition = { x: number; y: number };
export type FloatingAssistantViewport = { width: number; height: number };

const finiteOrZero = (value: number) => Number.isFinite(value) ? value : 0;

export function clampFloatingAssistantPosition(
  position: FloatingAssistantPosition,
  viewport: FloatingAssistantViewport,
  size: number,
  edgeGap = 8,
): FloatingAssistantPosition {
  const safeSize = Math.max(0, finiteOrZero(size));
  const safeGap = Math.max(0, finiteOrZero(edgeGap));
  const maxX = Math.max(safeGap, finiteOrZero(viewport.width) - safeSize - safeGap);
  const maxY = Math.max(safeGap, finiteOrZero(viewport.height) - safeSize - safeGap);
  return {
    x: Math.min(maxX, Math.max(safeGap, finiteOrZero(position.x))),
    y: Math.min(maxY, Math.max(safeGap, finiteOrZero(position.y))),
  };
}

export function defaultFloatingAssistantPosition(
  viewport: FloatingAssistantViewport,
  size: number,
  reserveBottom = 0,
  edgeGap = 8,
): FloatingAssistantPosition {
  const safeGap = Math.max(0, finiteOrZero(edgeGap));
  return clampFloatingAssistantPosition({
    x: finiteOrZero(viewport.width) - size - safeGap,
    y: finiteOrZero(viewport.height) - size - Math.max(safeGap, finiteOrZero(reserveBottom)),
  }, viewport, size, safeGap);
}

