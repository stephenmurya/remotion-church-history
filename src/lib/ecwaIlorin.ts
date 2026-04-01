import {
  ChurchNode,
  ECWA_CHURCH_NODES,
  ECWA_ROOT_ID,
  ECWA_SCENES,
  StoryScene,
} from "../data/ecwaIlorin";

export const TREE_NODE_WIDTH = 300;
export const TREE_NODE_HEIGHT = 96;
export const TREE_HORIZONTAL_GAP = 220;
export const TREE_VERTICAL_GAP = 126;
export const TREE_MARGIN_X = 180;
export const TREE_MARGIN_Y = 180;

export type TreeLayoutNode = ChurchNode & {
  depth: number;
  x: number;
  y: number;
};

export type TreeLayoutEdge = {
  id: string;
  parentId: string;
  childId: string;
  path: string;
};

export type TreeLayout = {
  nodes: TreeLayoutNode[];
  edges: TreeLayoutEdge[];
  nodeMap: Record<string, TreeLayoutNode>;
  virtualWidth: number;
  virtualHeight: number;
  maxDepth: number;
};

export type SceneTiming = StoryScene & {
  index: number;
  startFrame: number;
  endFrame: number;
};

export type SceneState = {
  scene: SceneTiming;
  previousScene: SceneTiming | null;
  sceneIndex: number;
  sceneFrame: number;
  sceneProgress: number;
};

export type Camera = {
  x: number;
  y: number;
  scale: number;
};

const childrenByParent = createChildrenLookup(ECWA_CHURCH_NODES);

const depthById = assignDepths(childrenByParent, ECWA_ROOT_ID);
const yById = assignVerticalPositions(childrenByParent, ECWA_ROOT_ID);

export const ECWA_TREE_LAYOUT = createTreeLayout();
export const ECWA_SCENE_TIMINGS = createSceneTimings(ECWA_SCENES);
export const ECWA_TOTAL_DURATION_IN_FRAMES =
  ECWA_SCENE_TIMINGS[ECWA_SCENE_TIMINGS.length - 1].endFrame;
export const ECWA_NODE_SCENE_INDEX = createNodeSceneIndex();
export const ECWA_ANCESTORS_BY_NODE = createAncestorLookup();

function createChildrenLookup(nodes: ChurchNode[]) {
  const lookup: Record<string, ChurchNode[]> = {};

  for (const node of nodes) {
    if (!node.parentId) {
      continue;
    }

    if (!lookup[node.parentId]) {
      lookup[node.parentId] = [];
    }

    lookup[node.parentId].push(node);
  }

  for (const parentId in lookup) {
    lookup[parentId].sort((a, b) => a.order - b.order);
  }

  return lookup;
}

function assignDepths(
  lookup: Record<string, ChurchNode[]>,
  rootId: string,
): Record<string, number> {
  const depths: Record<string, number> = {};

  const walk = (nodeId: string, depth: number) => {
    depths[nodeId] = depth;

    const children = lookup[nodeId] || [];
    for (const child of children) {
      walk(child.id, depth + 1);
    }
  };

  walk(rootId, 0);

  return depths;
}

function assignVerticalPositions(
  lookup: Record<string, ChurchNode[]>,
  rootId: string,
): Record<string, number> {
  const positions: Record<string, number> = {};
  let leafIndex = 0;

  const walk = (nodeId: string): number => {
    const children = lookup[nodeId] || [];

    if (children.length === 0) {
      const y = TREE_MARGIN_Y + leafIndex * TREE_VERTICAL_GAP;
      positions[nodeId] = y;
      leafIndex += 1;
      return y;
    }

    let total = 0;
    for (const child of children) {
      total += walk(child.id);
    }

    const y = total / children.length;
    positions[nodeId] = y;
    return y;
  };

  walk(rootId);
  return positions;
}

function createTreeLayout(): TreeLayout {
  const nodes: TreeLayoutNode[] = [];
  const nodeMap: Record<string, TreeLayoutNode> = {};
  let maxDepth = 0;
  let maxBottom = 0;

  for (const node of ECWA_CHURCH_NODES) {
    const depth = depthById[node.id];
    if (depth > maxDepth) {
      maxDepth = depth;
    }

    const layoutNode: TreeLayoutNode = {
      ...node,
      depth,
      x: TREE_MARGIN_X + depth * (TREE_NODE_WIDTH + TREE_HORIZONTAL_GAP),
      y: yById[node.id],
    };

    const bottom = layoutNode.y + TREE_NODE_HEIGHT / 2;
    if (bottom > maxBottom) {
      maxBottom = bottom;
    }

    nodes.push(layoutNode);
    nodeMap[node.id] = layoutNode;
  }

  const edges: TreeLayoutEdge[] = [];
  for (const node of nodes) {
    if (!node.parentId) {
      continue;
    }

    const parent = nodeMap[node.parentId];
    const startX = parent.x + TREE_NODE_WIDTH;
    const startY = parent.y;
    const endX = node.x;
    const endY = node.y;
    const distance = endX - startX;
    const controlA = startX + distance * 0.35;
    const controlB = endX - distance * 0.35;

    edges.push({
      id: `${parent.id}-${node.id}`,
      parentId: parent.id,
      childId: node.id,
      path: `M ${startX} ${startY} C ${controlA} ${startY}, ${controlB} ${endY}, ${endX} ${endY}`,
    });
  }

  return {
    nodes,
    edges,
    nodeMap,
    virtualWidth:
      TREE_MARGIN_X * 2 +
      (maxDepth + 1) * TREE_NODE_WIDTH +
      maxDepth * TREE_HORIZONTAL_GAP,
    virtualHeight: maxBottom + TREE_MARGIN_Y,
    maxDepth,
  };
}

function createSceneTimings(scenes: StoryScene[]): SceneTiming[] {
  const timings: SceneTiming[] = [];
  let cursor = 0;

  for (let index = 0; index < scenes.length; index += 1) {
    const scene = scenes[index];
    const startFrame = cursor;
    const endFrame = startFrame + scene.durationInFrames;

    timings.push({
      ...scene,
      index,
      startFrame,
      endFrame,
    });

    cursor = endFrame;
  }

  return timings;
}

function createNodeSceneIndex() {
  const sceneIndex: Record<string, number> = {};

  for (const node of ECWA_CHURCH_NODES) {
    for (let index = 0; index < ECWA_SCENE_TIMINGS.length; index += 1) {
      if (ECWA_SCENE_TIMINGS[index].id === node.revealScene) {
        sceneIndex[node.id] = index;
        break;
      }
    }
  }

  return sceneIndex;
}

function createAncestorLookup() {
  const ancestors: Record<string, string[]> = {};

  for (const node of ECWA_CHURCH_NODES) {
    const chain: string[] = [];
    let currentParentId = node.parentId;

    while (currentParentId) {
      chain.unshift(currentParentId);
      currentParentId = ECWA_TREE_LAYOUT.nodeMap[currentParentId].parentId;
    }

    ancestors[node.id] = chain;
  }

  return ancestors;
}

export const getSceneState = (frame: number): SceneState => {
  for (let index = 0; index < ECWA_SCENE_TIMINGS.length; index += 1) {
    const scene = ECWA_SCENE_TIMINGS[index];

    if (frame < scene.endFrame || index === ECWA_SCENE_TIMINGS.length - 1) {
      const previousScene = index > 0 ? ECWA_SCENE_TIMINGS[index - 1] : null;
      const sceneFrame = Math.max(0, frame - scene.startFrame);
      const totalFrames = Math.max(1, scene.durationInFrames - 1);
      const sceneProgress = clamp(sceneFrame / totalFrames, 0, 1);

      return {
        scene,
        previousScene,
        sceneIndex: index,
        sceneFrame,
        sceneProgress,
      };
    }
  }

  const fallbackScene = ECWA_SCENE_TIMINGS[ECWA_SCENE_TIMINGS.length - 1];
  return {
    scene: fallbackScene,
    previousScene: fallbackScene,
    sceneIndex: fallbackScene.index,
    sceneFrame: fallbackScene.durationInFrames - 1,
    sceneProgress: 1,
  };
};

export const getVisibleNodeCount = (sceneIndex: number) => {
  let count = 0;

  for (const node of ECWA_CHURCH_NODES) {
    if (ECWA_NODE_SCENE_INDEX[node.id] <= sceneIndex) {
      count += 1;
    }
  }

  return count;
};

export const getVisibleGenerationCount = (sceneIndex: number) => {
  let maxDepth = 0;

  for (const node of ECWA_TREE_LAYOUT.nodes) {
    if (ECWA_NODE_SCENE_INDEX[node.id] <= sceneIndex && node.depth > maxDepth) {
      maxDepth = node.depth;
    }
  }

  return maxDepth + 1;
};

export const getVisibleRootBranches = (sceneIndex: number) => {
  let count = 0;

  for (const node of ECWA_CHURCH_NODES) {
    if (
      node.parentId === ECWA_ROOT_ID &&
      ECWA_NODE_SCENE_INDEX[node.id] <= sceneIndex
    ) {
      count += 1;
    }
  }

  return count;
};

export const createNodeIdSet = (ids: string[]) => {
  const result = new Set<string>();
  for (const id of ids) {
    result.add(id);
  }
  return result;
};

export const extendWithAncestors = (ids: string[]) => {
  const result = new Set<string>();

  for (const id of ids) {
    result.add(id);

    const ancestors = ECWA_ANCESTORS_BY_NODE[id] || [];
    for (const ancestorId of ancestors) {
      result.add(ancestorId);
    }
  }

  return result;
};

export const getCameraForNodes = (
  ids: string[],
  viewportWidth: number,
  viewportHeight: number,
  padding = 160,
): Camera => {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const targetIds =
    ids.length > 0 ? ids : ECWA_CHURCH_NODES.map((node) => node.id);

  for (const id of targetIds) {
    const node = ECWA_TREE_LAYOUT.nodeMap[id];
    if (!node) {
      continue;
    }

    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y - TREE_NODE_HEIGHT / 2);
    maxX = Math.max(maxX, node.x + TREE_NODE_WIDTH);
    maxY = Math.max(maxY, node.y + TREE_NODE_HEIGHT / 2);
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = ECWA_TREE_LAYOUT.virtualWidth;
    maxY = ECWA_TREE_LAYOUT.virtualHeight;
  }

  const contentWidth = Math.max(1, maxX - minX);
  const contentHeight = Math.max(1, maxY - minY);
  const scaleX = viewportWidth / (contentWidth + padding * 2);
  const scaleY = viewportHeight / (contentHeight + padding * 2);
  const scale = Math.min(scaleX, scaleY, 1.24);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  return {
    x: viewportWidth / 2 - centerX * scale,
    y: viewportHeight / 2 - centerY * scale,
    scale,
  };
};

export const interpolateCamera = (
  from: Camera,
  to: Camera,
  progress: number,
): Camera => {
  return {
    x: from.x + (to.x - from.x) * progress,
    y: from.y + (to.y - from.y) * progress,
    scale: from.scale + (to.scale - from.scale) * progress,
  };
};

export const clamp = (value: number, min: number, max: number) => {
  return Math.min(max, Math.max(min, value));
};
