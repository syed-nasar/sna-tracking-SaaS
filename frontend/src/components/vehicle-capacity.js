const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });

export function describeCapacity({ authorized, utilized }) {
  if (authorized == null) return "No configured limit";
  if (!Number.isSafeInteger(authorized) || authorized < 0 ||
      !Number.isSafeInteger(utilized) || utilized < 0) return "Unavailable";

  if (authorized === 0) {
    return utilized === 0 ? "Zero slots allocated" : "Over allocated capacity";
  }
  const ratio = percent.format(utilized / authorized);
  return utilized > authorized ? ratio + " · Over allocated capacity" : ratio;
}
