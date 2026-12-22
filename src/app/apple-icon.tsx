import { ImageResponse } from "next/og";
import { FramedBrandMark } from "@/lib/framed-brand-mark";

export const size = {
  width: 180,
  height: 180,
};

export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(<FramedBrandMark size={size.width} />, size);
}
