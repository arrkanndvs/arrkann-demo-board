export interface DisplayRotation {
  pageIndex: number;
  nextNoticeIndex: number;
}

export const initialDisplayRotation: DisplayRotation = { pageIndex: 0, nextNoticeIndex: 0 };

export function restartBoardPass(current: DisplayRotation, noticeCount: number): DisplayRotation {
  return {
    pageIndex: 0,
    nextNoticeIndex: noticeCount > 0 ? current.nextNoticeIndex % noticeCount : 0,
  };
}

// Each board pass includes all pages, followed by just one notice.
// Keep the notice cursor separate so returning to the board doesn't restart it.
export function advanceDisplayRotation(
  current: DisplayRotation,
  boardPages: number,
  noticeCount: number,
): DisplayRotation {
  const boardCount = Math.max(1, boardPages); // Retain the empty board between notices.
  if (current.pageIndex >= boardCount) {
    return {
      pageIndex: 0,
      nextNoticeIndex: noticeCount > 0 ? (current.pageIndex - boardCount + 1) % noticeCount : 0,
    };
  }
  if (current.pageIndex < boardCount - 1) {
    return { ...current, pageIndex: current.pageIndex + 1 };
  }
  return {
    pageIndex: noticeCount > 0 ? boardCount + current.nextNoticeIndex % noticeCount : 0,
    nextNoticeIndex: current.nextNoticeIndex,
  };
}
