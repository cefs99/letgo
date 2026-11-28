// Location-privacy: coarsen every captured coordinate to 3 decimal
// places (~100 m) before it is stored as the public location.
// Never store or return an exact home coordinate in any field another
// user can read. Round to 3 decimals and keep null for denied geo.
export function coarsenCoordinate(value) {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.round(value * 1000) / 1000;
}

export function coarsenPosition(position) {
  if (!position) return { lat: null, lon: null };
  return {
    lat: coarsenCoordinate(position.lat),
    lon: coarsenCoordinate(position.lon),
  };
}
