export type DemoGroup<T> = { key: string; date: Date; demos: T[] };

// Portrait cards have a fixed readable minimum; repeat the day heading on each
// continuation page rather than letting one busy day overflow the display.
export function paginatePortraitGroups<T>(groups: DemoGroup<T>[], height: number, cardHeight: number, heightForDemo = (_demo: T) => cardHeight) {
  const pages: DemoGroup<T>[][] = [];
  let page: DemoGroup<T>[] = [];
  let count = 0;
  let usedHeight = 0;
  const headingHeight = 36;
  const availableHeight = Math.max(cardHeight + headingHeight, height);

  for (const group of groups) {
    for (const demo of group.demos) {
      const demoHeight = heightForDemo(demo);
      let continuation = page[page.length - 1]?.key === group.key;
      const requiredHeight = demoHeight + (continuation ? 0 : headingHeight);
      if (count > 0 && (count === 7 || usedHeight + requiredHeight > availableHeight)) {
        pages.push(page);
        page = [];
        count = 0;
        usedHeight = 0;
        continuation = false;
      }
      if (!continuation) {
        page.push({ ...group, demos: [] });
        usedHeight += headingHeight;
      }
      page[page.length - 1].demos.push(demo);
      count += 1;
      usedHeight += demoHeight;
    }
  }
  if (count) pages.push(page);
  return pages;
}
