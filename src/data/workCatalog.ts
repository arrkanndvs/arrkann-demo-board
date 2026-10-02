export type DemoWorkCategory = "detail" | "protection";

export interface DemoWorkCatalogItem {
  id: string;
  code: string;
  name: string;
  category: DemoWorkCategory;
  defaultAssigned: boolean;
  displayOrder: number;
}

/**
 * Preview mirror of the future database-managed work catalog.
 * Interior and Exterior Clean are always assigned to every Demo.
 * Protection products are selected per Demo by an Admin/Manager.
 */
export const demoWorkCatalog: DemoWorkCatalogItem[] = [
  { id: "detail-interior-clean", code: "INTERIOR_CLEAN", name: "Interior Clean", category: "detail", defaultAssigned: true, displayOrder: 10 },
  { id: "detail-exterior-clean", code: "EXTERIOR_CLEAN", name: "Exterior Clean", category: "detail", defaultAssigned: true, displayOrder: 20 },
  { id: "protection-paint", code: "PAINT_PROTECTION", name: "Paint Protection", category: "protection", defaultAssigned: false, displayOrder: 100 },
  { id: "protection-mouse", code: "MOUSE_PROTECTION", name: "Mouse Protection", category: "protection", defaultAssigned: false, displayOrder: 110 },
  { id: "protection-fabric", code: "FABRIC_PROTECTION", name: "Fabric Protection", category: "protection", defaultAssigned: false, displayOrder: 120 },
  { id: "protection-ceramic", code: "CERAMIC_PROTECTION", name: "Ceramic Protection", category: "protection", defaultAssigned: false, displayOrder: 130 },
  { id: "protection-rock-guard", code: "ROCK_GUARD", name: "Rock Guard", category: "protection", defaultAssigned: false, displayOrder: 140 },
  { id: "protection-ppf", code: "PAINT_PROTECTION_FILM", name: "Paint Protection Film", category: "protection", defaultAssigned: false, displayOrder: 150 },
];

export const defaultDetailCatalog = demoWorkCatalog
  .filter((item) => item.category === "detail" && item.defaultAssigned)
  .sort((a, b) => a.displayOrder - b.displayOrder);

export const protectionCatalog = demoWorkCatalog
  .filter((item) => item.category === "protection")
  .sort((a, b) => a.displayOrder - b.displayOrder);
