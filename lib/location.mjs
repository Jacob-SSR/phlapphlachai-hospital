export function hospitalLocation(latitude, longitude) {
  if (
    typeof latitude !== "string" ||
    typeof longitude !== "string" ||
    !latitude.trim() ||
    !longitude.trim()
  )
    return null;
  const lat = Number(latitude),
    lng = Number(longitude);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  )
    return null;
  return {
    lat,
    lng,
    directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`,
  };
}
