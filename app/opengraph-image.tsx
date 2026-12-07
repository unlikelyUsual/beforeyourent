import { ImageResponse } from "next/og";

export const alt = "BeforeYouRent";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Share card. Colours match the logo mark: green #1F4D3A and amber #E2A33B. */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#F7F4EC",
        }}
      >
        <div style={{ display: "flex", alignItems: "center" }}>
          <svg width="160" height="160" viewBox="0 0 64 64">
            <rect width="64" height="64" rx="14" fill="#1F4D3A" />
            <circle cx="28" cy="28" r="17" fill="#FBF7EE" />
            <circle cx="28" cy="28" r="17" fill="none" stroke="#E2A33B" strokeWidth="4" />
            <path d="M40.5 40.5 L52 52" stroke="#E2A33B" strokeWidth="6" strokeLinecap="round" />
            <path d="M20 40 V21 L28 16 L36 21 V40 Z" fill="#1F4D3A" />
          </svg>
          <div
            style={{
              display: "flex",
              marginLeft: 28,
              fontSize: 84,
              fontWeight: 700,
              color: "#1F4D3A",
              letterSpacing: -1,
            }}
          >
            Before<span style={{ color: "#E2A33B" }}>You</span>Rent
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
