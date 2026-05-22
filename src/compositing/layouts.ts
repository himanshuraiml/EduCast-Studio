import type { Layout, LayoutId } from "../types";

export const LAYOUTS: Layout[] = [
  {
    id: 1,
    name: "Picture-in-Picture",
    icon: "⊞",
    description: "Webcam in corner, slides fullscreen",
  },
  {
    id: 2,
    name: "Side-by-Side",
    icon: "⊟",
    description: "50/50 split between webcam and slides",
  },
  {
    id: 3,
    name: "Spotlight",
    icon: "◉",
    description: "Webcam enlarged (70%), slides thumbnail",
  },
  {
    id: 4,
    name: "Slides Focus",
    icon: "▣",
    description: "Fullscreen slides, webcam thumbnail",
  },
  {
    id: 5,
    name: "Webcam Only",
    icon: "◎",
    description: "Fullscreen webcam, slides hidden",
  },
  {
    id: 6,
    name: "Whiteboard",
    icon: "✏",
    description: "Blank whiteboard canvas with webcam PiP",
  },
];

export function getLayout(id: LayoutId): Layout {
  return LAYOUTS.find((l) => l.id === id) ?? LAYOUTS[0];
}
