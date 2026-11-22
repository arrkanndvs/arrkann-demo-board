import { test } from "node:test";
import assert from "node:assert/strict";
import { advanceDisplayRotation, initialDisplayRotation, restartBoardPass } from "../src/board/displayRotation";

function sequence(boardPages: number, notices: number, steps: number) {
  let current = initialDisplayRotation;
  const slides: number[] = [];
  for (let i = 0; i < steps; i++) {
    slides.push(current.pageIndex);
    current = advanceDisplayRotation(current, boardPages, notices);
  }
  return slides;
}

test("returns to the board after every notice and wraps the notice order", () => {
  assert.deepEqual(sequence(1, 3, 9), [0, 1, 0, 2, 0, 3, 0, 1, 0]);
});

test("shows every board page between successive notices", () => {
  assert.deepEqual(sequence(3, 2, 13), [0, 1, 2, 3, 0, 1, 2, 4, 0, 1, 2, 3, 0]);
});

test("no notices retains normal board pagination, including a single static page", () => {
  assert.deepEqual(sequence(3, 0, 7), [0, 1, 2, 0, 1, 2, 0]);
  assert.deepEqual(sequence(1, 0, 3), [0, 0, 0]);
});

test("one notice alternates with full board passes", () => {
  assert.deepEqual(sequence(2, 1, 7), [0, 1, 2, 0, 1, 2, 0]);
});

test("portrait remeasurement restarts the board without restarting the notice queue", () => {
  const afterNoticeOne = advanceDisplayRotation({ pageIndex: 2, nextNoticeIndex: 0 }, 2, 3);
  const remeasured = restartBoardPass(afterNoticeOne, 3);
  assert.equal(advanceDisplayRotation(remeasured, 1, 3).pageIndex, 2); // notice 2
  assert.deepEqual(restartBoardPass({ pageIndex: 4, nextNoticeIndex: 2 }, 1),
    { pageIndex: 0, nextNoticeIndex: 0 });
  assert.deepEqual(restartBoardPass(afterNoticeOne, 0), initialDisplayRotation);
});

test("an empty board still appears between notices", () => {
  assert.deepEqual(sequence(0, 2, 7), [0, 1, 0, 2, 0, 1, 0]);
  assert.deepEqual(sequence(0, 0, 3), [0, 0, 0]);
});

test("manually selecting a notice resumes with its successor after the board", () => {
  const returned = advanceDisplayRotation({ pageIndex: 4, nextNoticeIndex: 0 }, 2, 3);
  assert.deepEqual(returned, { pageIndex: 0, nextNoticeIndex: 0 });
  const pageTwo = advanceDisplayRotation(returned, 2, 3);
  assert.equal(advanceDisplayRotation(pageTwo, 2, 3).pageIndex, 2);
  assert.deepEqual(advanceDisplayRotation({ pageIndex: 3, nextNoticeIndex: 0 }, 2, 3),
    { pageIndex: 0, nextNoticeIndex: 2 });
});
