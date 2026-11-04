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
    id: "demo-1", scheduledAt: at(0, 10), customer: "Mrochuk", unit: "2026 Sprinter 826 Thrive",
    stockNumber: "186027", vinLast6: "ABA10284", demoTech: "John", pdiTech: "Martin",
    stage: "complete",
    service: "complete", detail: "complete", protection: "complete",
    sublet: { type: "Paint Protection Film (3M)", status: "complete", scheduledAt: at(-1, 14) },
  },
  {
    id: "demo-2", scheduledAt: at(0, 12), customer: "Smith", unit: "2026 Rockwood 2608BS",
    stockNumber: "184922", vinLast6: "ABB77410", demoTech: "Mike", pdiTech: "Alex",
    stage: "in-detail",
    service: "complete", detail: "in-progress", protection: "complete",
  },
  {
    id: "demo-3", scheduledAt: at(0, 14, 30), customer: "Jones", unit: "2026 Cougar 29RLI",
    stockNumber: "183672", vinLast6: "ABC20844", demoTech: "Chris", pdiTech: "Sam",
    stage: "in-pdi",
    service: "in-progress", detail: "complete", protection: "complete",
    blocker: "Waiting parts — thermostat ETA 1:00 PM",
  },
  {
    id: "demo-4", scheduledAt: at(0, 16), customer: "Lee", unit: "2026 Imagine 2670MK",
    stockNumber: "185104", vinLast6: "ABD63109", demoTech: "John", pdiTech: "Martin",
    stage: "queued",
    service: "not-started", detail: "in-progress", protection: "na",
  },

  {
    id: "demo-5", scheduledAt: at(1, 9), customer: "Brown", unit: "2026 Reflection 303RLS",
    stockNumber: "184408", vinLast6: "ABE45611", demoTech: "Mike", pdiTech: "Alex",
    stage: "ready-detail",
    service: "complete", detail: "in-progress", protection: "in-progress",
    sublet: { type: "Rock Guard", status: "scheduled", scheduledAt: at(0, 15) },
  },
  {
    id: "demo-23", scheduledAt: at(1, 9), customer: "Parker", unit: "2026 Rockwood Mini Lite 2516S",
    stockNumber: "186500", vinLast6: "ABZ51234", demoTech: "John", pdiTech: "Martin",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "not-started",
  },
  {
    id: "demo-6", scheduledAt: at(1, 11, 30), customer: "Wilson", unit: "2026 Rockwood 2906BS",
    stockNumber: "185722", vinLast6: "ABF89042", demoTech: "Chris", pdiTech: "Sam",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "complete",
  },
  {
    id: "demo-7", scheduledAt: at(1, 13), customer: "Patel", unit: "2026 Transcend 265BH",
    stockNumber: "186044", vinLast6: "ABG14207", demoTech: "John", pdiTech: "Martin",
    stage: "in-pdi",
    service: "in-progress", detail: "not-started", protection: "not-started",
  },
  {
    id: "demo-8", scheduledAt: at(1, 15, 30), customer: "Garcia", unit: "2026 Wildwood 28VIEW",
    stockNumber: "184665", vinLast6: "ABH99214", demoTech: "Mike", pdiTech: "—",
    stage: "unscheduled",
    service: "not-started", detail: "not-started", protection: "na",
  },

  {
    id: "demo-9", scheduledAt: at(2, 9, 30), customer: "Nguyen", unit: "2026 Salem 27RK",
    stockNumber: "186112", vinLast6: "ABJ31904", demoTech: "Chris", pdiTech: "Sam",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "not-started",
    sublet: { type: "Floor Repair", status: "required" },
  },
  {
    id: "demo-10", scheduledAt: at(2, 11), customer: "Anderson", unit: "2026 Montana 3121RL",
    stockNumber: "185721", vinLast6: "ABK50983", demoTech: "John", pdiTech: "Martin",
    stage: "ready-detail",
    service: "complete", detail: "not-started", protection: "not-started",
  },
  {
    id: "demo-11", scheduledAt: at(2, 13, 30), customer: "Robinson", unit: "2026 Jayco Eagle 317RLOK",
    stockNumber: "185903", vinLast6: "ABL44102", demoTech: "Mike", pdiTech: "Alex",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "na",
  },
  {
    id: "demo-12", scheduledAt: at(2, 16), customer: "Campbell", unit: "2026 Cougar 316RLS",
    stockNumber: "186203", vinLast6: "ABM72861", demoTech: "Chris", pdiTech: "Sam",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "not-started",
  },

  {
    id: "demo-13", scheduledAt: at(3, 10), customer: "Taylor", unit: "2026 Rockwood 2614BS",
    stockNumber: "185844", vinLast6: "ABN28143", demoTech: "John", pdiTech: "Martin",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "not-started",
  },
  {
    id: "demo-14", scheduledAt: at(3, 12, 30), customer: "Martin", unit: "2026 Imagine XLS 22MLE",
    stockNumber: "185612", vinLast6: "ABP64388", demoTech: "Mike", pdiTech: "Alex",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "na",
  },
  {
    id: "demo-15", scheduledAt: at(3, 14), customer: "Clark", unit: "2026 Sprinter 35BH",
    stockNumber: "186315", vinLast6: "ABQ82174", demoTech: "Chris", pdiTech: "Sam",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "not-started",
  },

  {
    id: "demo-16", scheduledAt: at(4, 9), customer: "Lewis", unit: "2026 Reflection 315RLTS",
    stockNumber: "185330", vinLast6: "ABR71022", demoTech: "John", pdiTech: "Martin",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "not-started",
  },
  {
    id: "demo-17", scheduledAt: at(4, 11, 30), customer: "Walker", unit: "2026 Rockwood 2515S",
    stockNumber: "186155", vinLast6: "ABS90317", demoTech: "Mike", pdiTech: "Alex",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "na",
  },
  {
    id: "demo-18", scheduledAt: at(4, 14, 30), customer: "Hall", unit: "2026 Cougar 24RDS",
    stockNumber: "184992", vinLast6: "ABT48201", demoTech: "Chris", pdiTech: "Sam",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "not-started",
  },

  {
    id: "demo-19", scheduledAt: at(5, 10), customer: "Young", unit: "2026 Salem Hemisphere 310BHI",
    stockNumber: "186401", vinLast6: "ABU77128", demoTech: "John", pdiTech: "Martin",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "not-started",
  },
  {
    id: "demo-20", scheduledAt: at(5, 13), customer: "King", unit: "2026 Imagine 2800BH",
    stockNumber: "185976", vinLast6: "ABV33470", demoTech: "Mike", pdiTech: "Alex",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "na",
  },

  {
    id: "demo-21", scheduledAt: at(6, 9, 30), customer: "Wright", unit: "2026 Rockwood 2912BS",
    stockNumber: "186089", vinLast6: "ABW55109", demoTech: "Chris", pdiTech: "Sam",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "not-started",
  },
  {
    id: "demo-22", scheduledAt: at(6, 13, 30), customer: "Scott", unit: "2026 Cougar 33RLI",
    stockNumber: "185509", vinLast6: "ABX11834", demoTech: "John", pdiTech: "Martin",
    stage: "queued",
    service: "not-started", detail: "not-started", protection: "not-started",
  },
];
