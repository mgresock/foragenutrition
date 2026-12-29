import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";

export const runtime = "edge";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ size: string }> }) {
  const { size: sizeParam } = await params;
  const size = sizeParam === "512" ? 512 : 192;
  const radius = size === 512 ? 120 : 46;
  const s = size / 32; // scale factor

  return new ImageResponse(
    (
      <div
        style={{
          width: size,
          height: size,
          background: "#174e3a",
          borderRadius: radius,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg
          width={size * 0.58}
          height={size * 0.58}
          viewBox="0 0 36 36" fill="#fff7dc">
          <path d="M3 17C3 7 9 2 19 2h15c-1 9-7 15-17 15H3Z"/>
          <path d="M3 34V20h23c-2 6-7 9-13 9H9l-2 5Z"/>
        </svg>
      </div>
    ),
    { width: size, height: size }
  );
}
