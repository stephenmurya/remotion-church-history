import { loadFont } from "@remotion/google-fonts/BreeSerif";
import { Audio } from "@remotion/media";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { z } from "zod";
import { ECWA_ROOT_ID } from "../data/ecwaIlorin";
import {
  ECWA_VOICEOVER_AUDIO_PATH,
  ECWA_VOICEOVER_CUES,
  VoiceoverCue,
} from "../data/ecwaIlorinVoiceover";
import {
  createNodeIdSet,
  ECWA_TREE_LAYOUT,
  extendWithAncestors,
  getCameraForNodes,
  interpolateCamera,
  TREE_NODE_HEIGHT,
  TREE_NODE_WIDTH,
  TreeLayoutNode,
} from "../lib/ecwaIlorin";

export const ecwaIlorinTreeSchema = z.object({});

const { fontFamily: headingFontFamily } = loadFont();

const BODY_FONT = '"Trebuchet MS", "Gill Sans", sans-serif';

const palette = {
  bg: "#05100d",
  surface: "rgba(7, 20, 16, 0.82)",
  surfaceStrong: "rgba(10, 28, 22, 0.92)",
  surfaceSoft: "rgba(12, 34, 26, 0.55)",
  border: "rgba(207, 176, 121, 0.22)",
  text: "#f5eedf",
  textMuted: "#d0c3a3",
  textSoft: "#9fa78f",
  gold: "#e5be77",
  goldSoft: "rgba(229, 190, 119, 0.18)",
  green: "#204237",
  greenSoft: "#123126",
  current: "#6f4a1f",
  currentSoft: "#81561f",
  line: "rgba(214, 171, 98, 0.4)",
  lineSoft: "rgba(97, 123, 108, 0.14)",
  neutral: "#8e9b94",
};

const cueFocusIds = ECWA_VOICEOVER_CUES.map((cue) => {
  if (cue.focusNodeIds.length === 0) {
    return [];
  }

  return Array.from(extendWithAncestors(cue.focusNodeIds));
});

const nodeRevealCueIndex: Record<string, number> = {};
for (let cueIndex = 0; cueIndex < ECWA_VOICEOVER_CUES.length; cueIndex += 1) {
  for (const nodeId of ECWA_VOICEOVER_CUES[cueIndex].revealNodeIds) {
    if (typeof nodeRevealCueIndex[nodeId] === "undefined") {
      nodeRevealCueIndex[nodeId] = cueIndex;
    }
  }
}

const revealedNodeIdsByCue: string[][] = [];
const revealedNodeSetsByCue: Set<string>[] = [];

for (let cueIndex = 0; cueIndex < ECWA_VOICEOVER_CUES.length; cueIndex += 1) {
  const ids: string[] = [];
  for (const node of ECWA_TREE_LAYOUT.nodes) {
    const revealCue = nodeRevealCueIndex[node.id];
    if (typeof revealCue !== "undefined" && revealCue <= cueIndex) {
      ids.push(node.id);
    }
  }

  revealedNodeIdsByCue[cueIndex] = ids;
  revealedNodeSetsByCue[cueIndex] = createNodeIdSet(ids);
}

const cueCameraTargets = ECWA_VOICEOVER_CUES.map((cue, cueIndex) => {
  if (cue.wideView) {
    return revealedNodeIdsByCue[cueIndex];
  }

  if (cueFocusIds[cueIndex].length > 0) {
    return cueFocusIds[cueIndex];
  }

  return [];
});

const cueCameras = cueCameraTargets.map((targetIds, cueIndex) => {
  if (targetIds.length === 0) {
    return {
      x: 0,
      y: 0,
      scale: 1,
    };
  }

  return getCameraForNodes(
    targetIds,
    1920,
    1080,
    cueCameraTargets[cueIndex].length > 8 ? 80 : 250,
  );
});

const getCueState = (seconds: number) => {
  for (let index = 0; index < ECWA_VOICEOVER_CUES.length; index += 1) {
    const cue = ECWA_VOICEOVER_CUES[index];

    if (seconds < cue.endSec || index === ECWA_VOICEOVER_CUES.length - 1) {
      const duration = Math.max(0.001, cue.endSec - cue.startSec);
      const progress = Math.min(1, Math.max(0, (seconds - cue.startSec) / duration));

      return {
        cue,
        cueIndex: index,
        previousCue: index > 0 ? ECWA_VOICEOVER_CUES[index - 1] : null,
        progress,
      };
    }
  }

  const lastCue = ECWA_VOICEOVER_CUES[ECWA_VOICEOVER_CUES.length - 1];
  return {
    cue: lastCue,
    cueIndex: ECWA_VOICEOVER_CUES.length - 1,
    previousCue:
      ECWA_VOICEOVER_CUES.length > 1
        ? ECWA_VOICEOVER_CUES[ECWA_VOICEOVER_CUES.length - 2]
        : null,
    progress: 1,
  };
};

const getCueTransition = (progress: number) => {
  return interpolate(progress, [0, 0.22], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
};

const getNodeRevealProgress = (
  nodeId: string,
  cueIndex: number,
  cueProgress: number,
) => {
  const revealCueIndex = nodeRevealCueIndex[nodeId];

  if (typeof revealCueIndex === "undefined") {
    return 0;
  }

  if (revealCueIndex < cueIndex) {
    return 1;
  }

  if (revealCueIndex > cueIndex) {
    return 0;
  }

  const revealIds = ECWA_VOICEOVER_CUES[cueIndex].revealNodeIds;
  const total = Math.max(1, revealIds.length);
  let rank = 0;

  for (let i = 0; i < revealIds.length; i += 1) {
    if (revealIds[i] === nodeId) {
      rank = i;
      break;
    }
  }

  const lane = 0.34 / total;
  const slotStart = 0.06 + rank * lane;
  const slotEnd = slotStart + Math.max(0.16, lane * 1.6);

  return interpolate(cueProgress, [slotStart, slotEnd], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.circle),
  });
};

const getNodeFontSize = (name: string) => {
  if (name.length > 26) {
    return 22;
  }

  if (name.length > 20) {
    return 24;
  }

  return 27;
};

const getBreadcrumbIds = (cue: VoiceoverCue) => {
  return cue.focusNodeIds.slice();
};

const getFocusedPositions = (cue: VoiceoverCue) => {
  const ids = cue.focusNodeIds;
  const count = ids.length;
  const positions: Record<string, { x: number; y: number }> = {};

  if (count === 0) {
    return positions;
  }

  if (count === 1) {
    positions[ids[0]] = {
      x: (1920 - TREE_NODE_WIDTH) / 2,
      y: 430,
    };
    return positions;
  }

  let left = 0;
  let gap = 0;
  let baseY = 0;
  let stepY = 0;

  if (count === 2) {
    left = 430;
    gap = 760;
    baseY = 590;
    stepY = -170;
  } else if (count === 3) {
    left = 190;
    gap = 565;
    baseY = 640;
    stepY = -140;
  } else {
    left = 110;
    gap = 450;
    baseY = 680;
    stepY = -118;
  }

  for (let index = 0; index < ids.length; index += 1) {
    positions[ids[index]] = {
      x: left + gap * index,
      y: baseY + stepY * index,
    };
  }

  return positions;
};

const TreeNodeCard: React.FC<{
  node: TreeLayoutNode;
  isCurrent: boolean;
  isPath: boolean;
  revealProgress: number;
  visibility: number;
  pulse: number;
}> = ({ node, isCurrent, isPath, revealProgress, visibility, pulse }) => {
  const isRoot = node.id === ECWA_ROOT_ID;
  const opacity = visibility * revealProgress;
  const scale =
    (0.84 + revealProgress * 0.16) * (isCurrent ? pulse : isPath ? 1.02 : 0.98);

  const background = isCurrent
    ? `linear-gradient(135deg, ${palette.current}, ${palette.currentSoft})`
    : isPath || isRoot
      ? `linear-gradient(135deg, ${palette.green}, rgba(24, 59, 45, 0.92))`
      : `linear-gradient(135deg, ${palette.greenSoft}, rgba(10, 24, 19, 0.88))`;

  return (
    <div
      style={{
        position: "absolute",
        left: node.x,
        top: node.y - TREE_NODE_HEIGHT / 2,
        width: TREE_NODE_WIDTH,
        height: TREE_NODE_HEIGHT,
        opacity,
        transform: `scale(${scale})`,
        transformOrigin: "center center",
        borderRadius: 32,
        padding: "14px 18px",
        background,
        border: `1px solid ${isCurrent || isPath ? palette.gold : palette.border}`,
        boxShadow: isCurrent
          ? `0 26px 40px rgba(0, 0, 0, 0.28), 0 0 22px ${palette.goldSoft}`
          : "0 16px 28px rgba(0, 0, 0, 0.18)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(circle at 15% 20%, rgba(255, 255, 255, 0.12), transparent 28%)",
        }}
      />

      <div
        style={{
          position: "relative",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div
          style={{
            padding: "6px 12px",
            borderRadius: 999,
            background: "rgba(255, 255, 255, 0.08)",
            color: palette.text,
            fontFamily: BODY_FONT,
            fontSize: 13,
            fontWeight: 700,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
          }}
        >
          {node.yearLabel}
        </div>

        {isRoot ? (
          <div
            style={{
              fontFamily: BODY_FONT,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: palette.textMuted,
            }}
          >
            Mother church
          </div>
        ) : null}
      </div>

      <div
        style={{
          position: "relative",
          fontFamily: headingFontFamily,
          fontSize: getNodeFontSize(node.name),
          lineHeight: 1.04,
          color: palette.text,
        }}
      >
        {node.name}
      </div>
    </div>
  );
};

const InfoCard: React.FC<{
  cue: VoiceoverCue;
  opacity: number;
}> = ({ cue, opacity }) => {
  const breadcrumbIds = getBreadcrumbIds(cue);
  const breadcrumbLabels = breadcrumbIds.map(
    (nodeId) => ECWA_TREE_LAYOUT.nodeMap[nodeId].name,
  );

  return (
    <div
      style={{
        position: "absolute",
        left: 50,
        right: 50,
        bottom: 48,
        display: "flex",
        justifyContent: "center",
        opacity,
        transform: `translateY(${(1 - opacity) * 18}px)`,
      }}
    >
      <div
        style={{
          minWidth: 620,
          maxWidth: 980,
          borderRadius: 30,
          padding: "22px 28px",
          background:
            "linear-gradient(180deg, rgba(7, 19, 15, 0.9), rgba(7, 22, 17, 0.82))",
          border: `1px solid ${palette.border}`,
          boxShadow: "0 22px 50px rgba(0, 0, 0, 0.26)",
          backdropFilter: "blur(8px)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 18,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div
              style={{
                padding: "8px 14px",
                borderRadius: 999,
                background: palette.goldSoft,
                border: `1px solid ${palette.border}`,
                fontFamily: BODY_FONT,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                color: palette.gold,
              }}
            >
              {cue.chapter}
            </div>
            <div
              style={{
                fontFamily: BODY_FONT,
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: palette.textSoft,
              }}
            >
              {cue.yearLabel}
            </div>
          </div>

          {cue.relation ? (
            <div
              style={{
                fontFamily: BODY_FONT,
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: palette.textMuted,
                textAlign: "right",
              }}
            >
              {cue.relation}
            </div>
          ) : null}
        </div>

        {breadcrumbLabels.length > 0 ? (
          <div
            style={{
              marginTop: 18,
              fontFamily: BODY_FONT,
              fontSize: 15,
              lineHeight: 1.25,
              color: palette.textSoft,
            }}
          >
            {breadcrumbLabels.join(" / ")}
          </div>
        ) : null}

        <div
          style={{
            marginTop: 10,
            fontFamily: headingFontFamily,
            fontSize: 42,
            lineHeight: 1.03,
            color: palette.text,
          }}
        >
          {cue.label}
        </div>

        {cue.note ? (
          <div
            style={{
              marginTop: 12,
              fontFamily: BODY_FONT,
              fontSize: 20,
              lineHeight: 1.28,
              color: palette.textMuted,
            }}
          >
            {cue.note}
          </div>
        ) : null}
      </div>
    </div>
  );
};

const TitleCard: React.FC<{
  cue: VoiceoverCue;
  opacity: number;
}> = ({ cue, opacity }) => {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        opacity,
        transform: `scale(${0.96 + opacity * 0.04})`,
      }}
    >
      <div
        style={{
          width: 1120,
          borderRadius: 42,
          padding: "42px 54px",
          background:
            "linear-gradient(180deg, rgba(7, 18, 14, 0.92), rgba(7, 24, 18, 0.84))",
          border: `1px solid ${palette.border}`,
          boxShadow: "0 36px 80px rgba(0, 0, 0, 0.32)",
          textAlign: "center",
        }}
      >
        <div
          style={{
            fontFamily: BODY_FONT,
            fontSize: 14,
            fontWeight: 700,
            letterSpacing: "0.24em",
            textTransform: "uppercase",
            color: palette.gold,
          }}
        >
          {cue.yearLabel}
        </div>
        <div
          style={{
            marginTop: 18,
            fontFamily: headingFontFamily,
            fontSize: 80,
            lineHeight: 1,
            color: palette.text,
          }}
        >
          {cue.label}
        </div>
        <div
          style={{
            marginTop: 18,
            fontFamily: BODY_FONT,
            fontSize: 24,
            lineHeight: 1.35,
            color: palette.textMuted,
          }}
        >
          {cue.note}
        </div>
      </div>
    </div>
  );
};

export const EcwaIlorinTreeVideo: React.FC = () => {
  const frame = useCurrentFrame();
  const seconds = frame / 30;
  const { cue, cueIndex, previousCue, progress } = getCueState(seconds);
  const transition = previousCue ? getCueTransition(progress) : 1;
  const cameraFrom = previousCue ? cueCameras[cueIndex - 1] : cueCameras[cueIndex];
  const cameraTo = cueCameras[cueIndex];
  const camera = previousCue
    ? interpolateCamera(cameraFrom, cameraTo, transition)
    : cameraTo;
  const treeOffsetY = cue.id === "title" ? 0 : cue.wideView ? -70 : -120;

  const revealedNodes = revealedNodeSetsByCue[cueIndex];
  const breadcrumbIds = getBreadcrumbIds(cue);
  const breadcrumbSet = createNodeIdSet(breadcrumbIds);
  const currentNodeId = cue.currentNodeId;
  const pulse = 1.01 + ((Math.sin(frame / 16) + 1) / 2) * 0.04;
  const backgroundShift = (Math.sin(frame / 84) + 1) * 2;
  const backgroundShiftAlt = (Math.cos(frame / 96) + 1) * 2;
  const focusedPositions = getFocusedPositions(cue);

  return (
    <AbsoluteFill
      style={{
        background: palette.bg,
        color: palette.text,
      }}
    >
      <Audio src={staticFile(ECWA_VOICEOVER_AUDIO_PATH)} />

      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(circle at ${18 + backgroundShift}% ${
            18 + backgroundShiftAlt
          }%, rgba(229, 190, 119, 0.12), transparent 28%), radial-gradient(circle at ${
            82 - backgroundShiftAlt
          }% ${24 + backgroundShift}%, rgba(49, 93, 71, 0.14), transparent 34%), linear-gradient(180deg, rgba(4, 12, 10, 0.98), rgba(7, 18, 14, 0.98))`,
        }}
      />

      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.02), rgba(255, 255, 255, 0.02) 1px, transparent 1px, transparent 7px)",
          opacity: 0.08,
        }}
      />

      <div
        style={{
          position: "absolute",
          left: 40,
          top: 34,
          padding: "10px 16px",
          borderRadius: 999,
          background: "rgba(255, 255, 255, 0.04)",
          border: `1px solid ${palette.border}`,
          fontFamily: BODY_FONT,
          fontSize: 13,
          fontWeight: 700,
          letterSpacing: "0.18em",
          textTransform: "uppercase",
          color: palette.gold,
        }}
      >
        ECWA Ilorin 1946-2026
      </div>

      <div
        style={{
          position: "absolute",
          right: 40,
          top: 34,
          padding: "10px 16px",
          borderRadius: 999,
          background: palette.surface,
          border: `1px solid ${palette.border}`,
          fontFamily: BODY_FONT,
          fontSize: 13,
          fontWeight: 700,
          letterSpacing: "0.16em",
          textTransform: "uppercase",
          color: palette.textMuted,
        }}
      >
        {cue.yearLabel}
      </div>

      {cue.wideView ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            transform: `translate(${camera.x}px, ${camera.y + treeOffsetY}px) scale(${camera.scale})`,
            transformOrigin: "0 0",
          }}
        >
          <svg
            width={ECWA_TREE_LAYOUT.virtualWidth}
            height={ECWA_TREE_LAYOUT.virtualHeight}
            viewBox={`0 0 ${ECWA_TREE_LAYOUT.virtualWidth} ${ECWA_TREE_LAYOUT.virtualHeight}`}
            style={{
              position: "absolute",
              inset: 0,
              overflow: "visible",
            }}
          >
            <defs>
              <filter
                id="ecwa-voiceover-glow"
                x="-50%"
                y="-50%"
                width="200%"
                height="200%"
              >
                <feGaussianBlur stdDeviation="8" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {ECWA_TREE_LAYOUT.edges.map((edge) => {
              const childNode = ECWA_TREE_LAYOUT.nodeMap[edge.childId];
              if (!revealedNodes.has(edge.childId)) {
                const revealProgress = getNodeRevealProgress(
                  edge.childId,
                  cueIndex,
                  progress,
                );
                if (revealProgress <= 0) {
                  return null;
                }
              }

              const revealProgress = getNodeRevealProgress(
                edge.childId,
                cueIndex,
                progress,
              );
              const isPath = breadcrumbSet.has(edge.childId);
              const isCurrent = currentNodeId === edge.childId;

              return (
                <path
                  key={edge.id}
                  d={edge.path}
                  fill="none"
                  pathLength={1}
                  stroke={isPath ? palette.gold : palette.line}
                  strokeWidth={isCurrent ? 8 : isPath ? 7 : 3.8}
                  strokeLinecap="round"
                  strokeOpacity={isPath ? 0.86 : 0.3}
                  strokeDasharray={
                    childNode.relationship === "direct" ? "1" : "0.05 0.03"
                  }
                  strokeDashoffset={1 - revealProgress}
                  filter={isPath ? "url(#ecwa-voiceover-glow)" : undefined}
                />
              );
            })}
          </svg>

          {ECWA_TREE_LAYOUT.nodes.map((node) => {
            const revealProgress = getNodeRevealProgress(node.id, cueIndex, progress);
            const isRevealed = revealedNodes.has(node.id) || revealProgress > 0;

            if (!isRevealed) {
              return null;
            }

            const isCurrent = currentNodeId === node.id;
            const isPath = breadcrumbSet.has(node.id);

            return (
              <TreeNodeCard
                key={node.id}
                node={node}
                isCurrent={isCurrent}
                isPath={isPath}
                revealProgress={revealProgress}
                visibility={isPath ? 1 : 0.3}
                pulse={pulse}
              />
            );
          })}
        </div>
      ) : (
        <div
          style={{
            position: "absolute",
            inset: 0,
          }}
        >
          <svg
            width="1920"
            height="1080"
            viewBox="0 0 1920 1080"
            style={{
              position: "absolute",
              inset: 0,
              overflow: "visible",
            }}
          >
            <defs>
              <filter
                id="ecwa-path-glow"
                x="-50%"
                y="-50%"
                width="200%"
                height="200%"
              >
                <feGaussianBlur stdDeviation="8" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {cue.focusNodeIds.slice(1).map((nodeId, index) => {
              const parentId = cue.focusNodeIds[index];
              const parentPos = focusedPositions[parentId];
              const childPos = focusedPositions[nodeId];
              const revealProgress = getNodeRevealProgress(nodeId, cueIndex, progress);
              const childNode = ECWA_TREE_LAYOUT.nodeMap[nodeId];

              const startX = parentPos.x + TREE_NODE_WIDTH;
              const startY = parentPos.y + TREE_NODE_HEIGHT / 2;
              const endX = childPos.x;
              const endY = childPos.y + TREE_NODE_HEIGHT / 2;
              const distance = endX - startX;
              const controlA = startX + distance * 0.34;
              const controlB = endX - distance * 0.34;

              return (
                <path
                  key={`${parentId}-${nodeId}-focus`}
                  d={`M ${startX} ${startY} C ${controlA} ${startY}, ${controlB} ${endY}, ${endX} ${endY}`}
                  fill="none"
                  pathLength={1}
                  stroke={palette.gold}
                  strokeWidth={childNode.id === currentNodeId ? 8 : 7}
                  strokeLinecap="round"
                  strokeOpacity="0.88"
                  strokeDasharray={
                    childNode.relationship === "direct" ? "1" : "0.05 0.03"
                  }
                  strokeDashoffset={1 - revealProgress}
                  filter="url(#ecwa-path-glow)"
                />
              );
            })}
          </svg>

          {cue.focusNodeIds.map((nodeId) => {
            const node = ECWA_TREE_LAYOUT.nodeMap[nodeId];
            const revealProgress = getNodeRevealProgress(nodeId, cueIndex, progress);
            const position = focusedPositions[nodeId];
            const isCurrent = currentNodeId === nodeId;
            const isPath = true;

            return (
              <TreeNodeCard
                key={`${nodeId}-focus-card`}
                node={{
                  ...node,
                  x: position.x,
                  y: position.y + TREE_NODE_HEIGHT / 2,
                }}
                isCurrent={isCurrent}
                isPath={isPath}
                revealProgress={revealProgress}
                visibility={1}
                pulse={pulse}
              />
            );
          })}
        </div>
      )}

      {cue.id === "title" ? (
        <TitleCard cue={cue} opacity={transition} />
      ) : (
        <>
          {previousCue && previousCue.id !== "title" ? (
            <InfoCard cue={previousCue} opacity={1 - transition} />
          ) : null}
          <InfoCard cue={cue} opacity={transition} />
        </>
      )}
    </AbsoluteFill>
  );
};
