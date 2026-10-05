// Use dealership time even when the TV computer uses a different timezone.
// America/Edmonton handles both MST and MDT for Calgary East.
const dealershipHour = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Edmonton",
  hour: "numeric",
  hourCycle: "h23",
});

export const BOARD_POLL_INTERVAL_MS = 20_000;

export function isDisplayPollingTime(now = new Date()) {
  const hour = Number(dealershipHour.format(now));
  return hour >= 6 && hour < 20;
}
