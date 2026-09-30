import type { RecognitionItem } from "../types";

function dayFromToday(dayOffset: number): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + dayOffset);
  return d;
}

export const mockRecognitionItems: RecognitionItem[] = [
  {
    id: "recognition-birthday-wayne",
    startDate: dayFromToday(0),
    endDate: dayFromToday(1),
    label: "Team Recognition",
    title: "Happy Birthday Wayne!",
    richTextHtml: [
      "<p>Wishing <strong>Wayne</strong> a fantastic birthday from everyone at Calgary East!</p>",
      "<p><em>Have a great day!</em></p>",
    ].join(""),
  },
  {
    id: "recognition-review-example",
    startDate: dayFromToday(7),
    endDate: dayFromToday(9),
    label: "Customer Recognition",
    title: "Great Review!",
    richTextHtml: [
      "<p>A customer took the time to recognize <strong>Dean</strong> for outstanding service.</p>",
      "<blockquote>Thank you for making the experience easy and enjoyable.</blockquote>",
    ].join(""),
  },
];
