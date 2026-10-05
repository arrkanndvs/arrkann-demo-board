// Use dealership time even when the TV computer uses a different timezone.
// America/Edmonton handles both MST and MDT for Calgary East.
const dealershipTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Edmonton",
  weekday: "short",
  hour: "numeric",
  hourCycle: "h23",
});

export const BOARD_POLL_INTERVAL_MS = 20_000;

export function isDisplayPollingTime(now = new Date()) {
  const parts = dealershipTime.formatToParts(now);
  const hour = Number(parts.find(part => part.type === "hour")?.value);
  const weekday = parts.find(part => part.type === "weekday")?.value;
  return weekday !== "Sun" && hour >= 6 && hour < 20;
}
