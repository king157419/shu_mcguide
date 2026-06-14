import { describe, expect, it } from "vitest";
import { geoToMc, type ArnisMetadata } from "../src/osm-to-graph";

const meta: ArnisMetadata = {
  minMcX: 0,
  maxMcX: 1997,
  minMcZ: 0,
  maxMcZ: 1818,
  minGeoLat: 31.308915,
  maxGeoLat: 31.325267,
  minGeoLon: 121.377296,
  maxGeoLon: 121.398325
};

describe("geoToMc", () => {
  it("maps the bbox corners to the Minecraft bounds (north -> small z)", () => {
    expect(geoToMc(meta.maxGeoLat, meta.minGeoLon, meta)).toEqual({ x: 0, z: 0 }); // 西北
    expect(geoToMc(meta.maxGeoLat, meta.maxGeoLon, meta)).toEqual({ x: 1997, z: 0 }); // 东北
    expect(geoToMc(meta.minGeoLat, meta.minGeoLon, meta)).toEqual({ x: 0, z: 1818 }); // 西南
    expect(geoToMc(meta.minGeoLat, meta.maxGeoLon, meta)).toEqual({ x: 1997, z: 1818 }); // 东南
  });

  it("places the bbox center at the middle of the world", () => {
    const midLat = (meta.minGeoLat + meta.maxGeoLat) / 2;
    const midLon = (meta.minGeoLon + meta.maxGeoLon) / 2;
    expect(geoToMc(midLat, midLon, meta)).toEqual({ x: 999, z: 909 });
  });
});
