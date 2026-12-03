import { useState } from "react";
import {
  Deck,
  FrameRail,
  Gutter,
  SidePanel,
  Tally,
  Meter,
  Key,
  Tag,
  SegmentedControl,
  Card,
  Track,
  Block,
  Playhead,
  StepBar,
  Stage,
} from "./components/primitives";

/**
 * Phase 0b primitive gallery — mock data only, no libobs/store wiring.
 * Reachable at ?design-preview during development; delete once Phase 3's
 * real screen 02 supersedes it.
 */
export default function DesignPreview() {
  const [mode, setMode] = useState<"quick" | "refine">("quick");
  const [selectedTag, setSelectedTag] = useState<1 | 2 | 3>(1);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--g0)] text-[var(--t0)] font-[var(--font-ui)]">
      <Deck>
        <Tally state="live" />
        <Key variant="stop">Stop</Key>
        <Gutter />
        <SegmentedControl
          ariaLabel="Editing mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: "quick", label: "Quick" },
            { value: "refine", label: "Refine" },
          ]}
        />
        <Gutter />
        {[1, 2, 3].map((n) => (
          <Tag key={n} on={selectedTag === n} onClick={() => setSelectedTag(n as 1 | 2 | 3)}>
            Layout {n}
          </Tag>
        ))}
        <div className="flex-1" />
        <div className="w-40">
          <Meter label="Mic" level={0.62} db={-8.2} />
        </div>
      </Deck>

      <div className="flex-1 flex min-h-0">
        <div className="flex-1 flex flex-col min-h-0">
          <div className="relative flex-1 min-h-0">
            <Stage onRegionChange={() => {}} placeholder={<div className="flex items-center justify-center h-full text-[var(--t3)] font-[var(--font-mono)] text-xs">stage surface — native preview attaches here</div>} />
          </div>
          <FrameRail>
            <Key>Camera</Key>
            <Key>Draw</Key>
            <Key>Zoom</Key>
          </FrameRail>
        </div>
        <SidePanel title="Sources">
          <div className="p-3 flex flex-col gap-2">
            <Card selected>Screen</Card>
            <Card>Camera</Card>
            <Card>Microphone</Card>
          </div>
        </SidePanel>
      </div>

      <div className="h-32 border-t border-[var(--ln)]">
        <Track label="Layout">
          <Block kind="layout" leftPct={5} widthPct={30} />
          <Block kind="zoom" leftPct={40} widthPct={15} selected />
          <Block kind="kept" leftPct={60} widthPct={20} />
          <Block kind="removed" leftPct={82} widthPct={12} />
          <Playhead leftPct={45} />
        </Track>
      </div>

      <div className="p-4 border-t border-[var(--ln)]">
        <StepBar steps={[{ label: "Sources" }, { label: "Audio" }, { label: "Effects" }, { label: "Record" }]} current={1} />
      </div>
    </div>
  );
}
