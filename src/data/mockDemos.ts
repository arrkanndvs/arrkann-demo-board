import type { DemoRecord } from "../types";

function at(dayOffset: number, hour: number, minute = 0): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d;
}

export const mockDemos: DemoRecord[] = [
  {
    id: "demo-1",
    scheduledAt: at(0, 10),
    customer: "Mrochuk",
    unit: "2026 Sprinter 826 Thrive",
    stockNumber: "186027",
    vinLast6: "A10284",
    demoTech: "John",
    pdiTech: "Martin",
    service: "complete",
    detail: "complete",
    protection: "complete",
  },
  {
    id: "demo-2",
    scheduledAt: at(0, 12),
    customer: "Smith",
    unit: "2026 Rockwood 2608BS",
    stockNumber: "184922",
    vinLast6: "B77410",
    demoTech: "Mike",
    pdiTech: "Alex",
    service: "in-progress",
    detail: "complete",
    protection: "complete",
  },
  {
    id: "demo-3",
    scheduledAt: at(0, 14, 30),
    customer: "Jones",
    unit: "2026 Cougar 29RLI",
    stockNumber: "183672",
    vinLast6: "C20844",
    demoTech: "Chris",
    pdiTech: "Sam",
    service: "in-progress",
    detail: "complete",
    protection: "complete",
    blocker: "Waiting parts — thermostat ETA 1:00 PM",
  },
  {
    id: "demo-4",
    scheduledAt: at(0, 16),
    customer: "Lee",
    unit: "2026 Imagine 2670MK",
    stockNumber: "185104",
    vinLast6: "D63109",
    demoTech: "John",
    pdiTech: "Martin",
    service: "not-started",
    detail: "in-progress",
    protection: "na",
  },
  {
    id: "demo-5",
    scheduledAt: at(1, 9),
    customer: "Brown",
    unit: "2026 Reflection 303RLS",
    stockNumber: "184408",
    vinLast6: "E45611",
    demoTech: "Mike",
    pdiTech: "Alex",
    service: "complete",
    detail: "in-progress",
    protection: "in-progress",
  },
  {
    id: "demo-6",
    scheduledAt: at(1, 11, 30),
    customer: "Wilson",
    unit: "2026 Rockwood 2906BS",
    stockNumber: "185722",
    vinLast6: "F89042",
    demoTech: "Chris",
    pdiTech: "Sam",
    service: "not-started",
    detail: "not-started",
    protection: "complete",
  }
];
