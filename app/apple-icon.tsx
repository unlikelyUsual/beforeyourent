import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon. Same mark as public/logo-mark.svg. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "#1F4D3A",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width="180" height="180" viewBox="0 0 64 64">
          <rect width="64" height="64" rx="14" fill="#1F4D3A" />
          <circle cx="28" cy="28" r="17" fill="#FBF7EE" />
          <circle cx="28" cy="28" r="17" fill="none" stroke="#E2A33B" strokeWidth="4" />
          <path d="M40.5 40.5 L52 52" stroke="#E2A33B" strokeWidth="6" strokeLinecap="round" />
          <path d="M20 40 V21 L28 16 L36 21 V40 Z" fill="#1F4D3A" />
        </svg>
      </div>
    ),
    { ...size },
  );
}
