// C8 / VEH-ICON-01: the single list of vehicle categories shared by map icons, the image catalog and
// onboarding. Keys match migration 038 and frontend/src/components/vehicle-icon-catalog.js. "truck" is the
// general truck key kept for existing records; "car" is the passenger car.
const CATEGORIES = Object.freeze(["car", "sedan", "hatchback", "suv", "crossover", "pickup", "van", "minibus", "bus",
  "light_truck", "truck", "heavy_truck", "tractor_trailer", "motorcycle", "scooter", "rickshaw", "tractor", "construction",
  "trailer", "generic"]);

// Keyword suggestions from make and model, most specific first. A suggestion is labelled as such and never
// stored; the operator or customer confirms or overrides it.
const KEYWORDS = [
  ["scooter", /\b(scooter|vespa|activa|scooty)\b/],
  ["motorcycle", /\b(cd ?70|cg ?125|ybr|gs ?150|motorcycle|motorbike|bike)\b/],
  ["rickshaw", /\b(rickshaw|qingqi|tuk)\b/],
  ["construction", /\b(excavator|backhoe|bulldozer|loader|crane|jcb|grader|roller|forklift|komatsu|caterpillar)\b/],
  ["tractor_trailer", /\b(prime mover|tractor[- ]trailer|trailer head|tractor head|semi[- ]truck|articulated)\b/],
  ["tractor", /\b(tractor|massey|fiat 480|belarus)\b/],
  ["trailer", /\b(trailer|semi)\b/],
  ["heavy_truck", /\b(actros|fvr|frr|hino ?500|dumper|tanker|10[- ]wheeler|heavy truck)\b/],
  ["light_truck", /\b(canter|npr|nkr|shehzore|light truck|mazda t3500|master)\b/],
  ["truck", /\b(truck|lorry|hino|isuzu)\b/],
  ["minibus", /\b(coaster|rosa|minibus|grand cabin|hiace commuter)\b/],
  ["bus", /\b(bus|civilian|coach)\b/],
  ["van", /\b(hiace|bolan|every|van|carry)\b/],
  ["pickup", /\b(hilux|revo|vigo|d-?max|pick ?up|ravi|navara|ranger|bt-?50)\b/],
  ["suv", /\b(fortuner|land cruiser|prado|sportage|tucson|sorento|suv|pajero|haval h6|h6)\b/],
  ["crossover", /\b(crossover|hr-?v|yaris cross|corolla cross|kicks|jolion|rav4|crv|cr-v|cx-?3|cx-?5|qashqai)\b/],
  ["hatchback", /\b(mehran|alto|cultus|swift|wagon ?r|vitz|hatchback|picanto|i10|aqua|march|mira)\b/],
  ["sedan", /\b(corolla|civic|city|sedan|yaris|elantra|sonata|camry|accord|sunny|ciaz|altis)\b/],
];

function suggest(make, model) {
  const text = `${make ?? ""} ${model ?? ""}`.toLowerCase();
  return KEYWORDS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

module.exports = { CATEGORIES, KEYWORDS, suggest };
