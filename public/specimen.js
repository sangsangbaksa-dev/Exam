import { CHOICES, DIGITS, PLACES, questionRange } from './sheet.js';

// Coordinates in PDF points from the six 2027 KICE answer-sheet specimens.
export const SPECIMEN_PAGE = { width: 841.9125, height: 595.3192 };
export const SPECIMEN_ANCHORS = [[70.75, 18.75], [771.15, 18.8], [771.15, 568.45], [70.75, 568.45]];
const rowStep = 23.346;
const columnStep = 14;

export const CANDIDATE_COLUMNS = [
  [84.8, 1, 9], [98.8, 0, 9], [112.8, 0, 7], [126.8, 0, 9],
  [154.8, 0, 9], [168.8, 0, 9], [182.8, 0, 2], [196.8, 0, 9],
].map(([x, first, last]) => ({
  field: [x, 254.7],
  bubbles: DIGITS.map(digit => digit >= first && digit <= last ? [x, 276.66 + digit * rowStep] : null),
}));

export const NAME_FIELD = [159.2, 215.2];
export const BOOKLET_BUBBLES = [
  { id: 'odd', label: '홀수형', point: [252.84, 288.3] },
  { id: 'even', label: '짝수형', point: [252.84, 323.34] },
];

const layouts = {
  korean: { sideMarkCount: 1, columns: [[1, 20, 364.2], [21, 34, 462.72], [35, 45, 637.38]] },
  math: { sideMarkCount: 2, columns: [[1, 10, 312.42, 89.94], [11, 15, 410.46, 89.88], [23, 28, 585.48, 358.38]] },
  english: { sideMarkCount: 3, columns: [[1, 20, 357.9], [21, 40, 512.04], [41, 45, 666.12]] },
  history: { sideMarkCount: 4, columns: [[1, 20, 385.08]] },
  inquiry: { sideMarkCount: 5, columns: [[1, 20, 357.12], [21, 40, 672.24]] },
  language: { sideMarkCount: 6, columns: [[1, 20, 357.9], [21, 30, 526.02]] },
};

const mathDigits = [
  [16, 666.06, 89.94], [17, 722.1, 89.94],
  [18, 284.34, 358.38], [19, 340.32, 358.38], [20, 396.36, 358.38],
  [21, 452.4, 358.38], [22, 508.44, 358.38], [29, 666.06, 358.38], [30, 722.1, 358.38],
];

const specimens = Object.fromEntries(Object.entries(layouts).map(([id, {columns, sideMarkCount}]) => {
  const questions = [];
  for (const [first, last, x, y = 101.58] of columns) {
    for (const number of questionRange(first, last)) {
      const choices = CHOICES.map((_, index) => [x + index * columnStep, y + (number - first) * rowStep]);
      questions[number - 1] = { number, choices };
    }
  }
  if (id === 'math') {
    for (const [number, x, y] of mathDigits) {
      const digits = PLACES.map((_, place) => DIGITS.map(digit => place === 0 && digit === 0
        ? null : [x + place * columnStep, y + digit * rowStep]));
      questions[number - 1] = { number, digits };
    }
  }
  return [id, {
    pdf: `./specimens/${id}.pdf`,
    image: `./specimens/${id}.webp`,
    sideMarkCount,
    questions,
  }];
}));

export function specimenFor(format) {
  return specimens[format === 'inquiry-single' ? 'inquiry' : format];
}
