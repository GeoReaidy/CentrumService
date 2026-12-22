import { centrumBrandMarkDataUri } from "@/lib/brand-mark-data";

export function FramedBrandMark({
  size,
  borderRadius = 0,
}: {
  size: number;
  borderRadius?: number;
}) {
  // Frame the middle 450 pixels of the 512-pixel source without stretching it.
  const artworkSize = (size * 512) / 450;
  const offset = (size - artworkSize) / 2;

  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        width: size,
        height: size,
        flexShrink: 0,
        overflow: "hidden",
        backgroundColor: "#050b1b",
        borderRadius,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse requires a plain image element. */}
      <img
        src={centrumBrandMarkDataUri}
        alt=""
        width={artworkSize}
        height={artworkSize}
        style={{ position: "absolute", top: offset, left: offset }}
      />
    </div>
  );
}
