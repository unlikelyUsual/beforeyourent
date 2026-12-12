/**
 * A fixed grid over Bangkok. The scheduled import finishes one square, saves
 * the square number, and continues on the next run. The grid does not
 * change between runs, so the checkpoint stays valid.
 */

import { BANGKOK_BOUNDS } from "@/lib/osm/normalize";

export type MapTile = {
  south: number;
  west: number;
  north: number;
  east: number;
  row: number;
  col: number;
  lastRow: boolean;
  lastCol: boolean;
  label: string;
};

const STEP = 0.1;

function round(value: number) {
  return Math.round(value * 1e6) / 1e6;
}

/** About 11 km squares. Bangkok is 42 of them at 0.1 degree. */
export function bangkokTiles(): MapTile[] {
  const { south, west, north, east } = BANGKOK_BOUNDS;
  const rowCount = Math.ceil((north - south) / STEP);
  const colCount = Math.ceil((east - west) / STEP);
  const tiles: MapTile[] = [];
  for (let row = 0; row < rowCount; row += 1) {
    for (let col = 0; col < colCount; col += 1) {
      const tileSouth = round(south + row * STEP);
      const tileWest = round(west + col * STEP);
      tiles.push({
        south: tileSouth,
        west: tileWest,
        north: round(Math.min(north, tileSouth + STEP)),
        east: round(Math.min(east, tileWest + STEP)),
        row,
        col,
        lastRow: row === rowCount - 1,
        lastCol: col === colCount - 1,
        label: `r${row}c${col}`,
      });
    }
  }
  return tiles;
}

/**
 * A building on the shared edge of two squares belongs to the square on
 * the south or west side, so the next square does not import it again.
 * The last row and column keep the outer edge.
 */
export function tileOwnsPoint(tile: MapTile, lat: number, lng: number) {
  const latInside = lat >= tile.south && (tile.lastRow ? lat <= tile.north : lat < tile.north);
  const lngInside = lng >= tile.west && (tile.lastCol ? lng <= tile.east : lng < tile.east);
  return latInside && lngInside;
}
