import { ImageResponse } from "next/og";
import { FramedBrandMark } from "@/lib/framed-brand-mark";

export const size = {
  width: 64,
  height: 64,
};

export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(<FramedBrandMark size={size.width} />, size);
}
