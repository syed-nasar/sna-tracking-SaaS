export function isCoordinate(point) {
  return Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) &&
    Math.abs(point[0]) <= 90 && Math.abs(point[1]) <= 180;
}

const orientation = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const onSegment = (a, b, point) => orientation(a, b, point) === 0 && a.every((value, index) =>
  point[index] >= Math.min(value, b[index]) && point[index] <= Math.max(value, b[index]));

function intersects(a, b, c, d) {
  return onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b) ||
    (orientation(a, b, c) * orientation(a, b, d) < 0 && orientation(c, d, a) * orientation(c, d, b) < 0);
}

export function geometryProblem(geometry) {
  if (geometry?.type === "circle") {
    if (!isCoordinate(geometry.center)) return "Enter a valid center latitude and longitude.";
    if (!Number.isInteger(geometry.radius) || geometry.radius < 10 || geometry.radius > 100000) {
      return "Radius must be an integer from 10 to 100,000 metres.";
    }
    return "";
  }
  if (geometry?.type !== "polygon" || !Array.isArray(geometry.vertices)) return "Choose a supported geofence shape.";

  const vertices = geometry.vertices;
  if (vertices.length < 3) return "A polygon needs at least 3 vertices.";
  if (vertices.length > 100) return "A polygon can have no more than 100 vertices.";
  if (!vertices.every(isCoordinate)) return "Every vertex must have a valid latitude and longitude.";
  if (new Set(vertices.map(point => point.join(","))).size !== vertices.length) {
    return "Polygon vertices must be distinct.";
  }
  const longitudes = vertices.map(point => point[1]);
  if (Math.max(...longitudes) - Math.min(...longitudes) >= 180) {
    return "Polygon vertices must span less than 180 degrees of longitude.";
  }
  if (vertices.every(point => orientation(vertices[0], vertices[1], point) === 0)) {
    return "Polygon vertices cannot all be collinear.";
  }
  for (let first = 0; first < vertices.length; first++) {
    for (let second = first + 2; second < vertices.length; second++) {
      if (first === 0 && second === vertices.length - 1) continue;
      if (intersects(vertices[first], vertices[(first + 1) % vertices.length],
        vertices[second], vertices[(second + 1) % vertices.length])) {
        return "Polygon edges cannot cross or overlap.";
      }
    }
  }
  return "";
}
