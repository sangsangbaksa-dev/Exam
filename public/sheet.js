import { SUBJECTS } from './engine.js';

export const CHOICES = [1, 2, 3, 4, 5];
export const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
export const PLACES = ['백', '십', '일'];
export const MATH_SHORT = [16, 17, 18, 19, 20, 21, 22, 29, 30];
export const OMR_SUBJECTS = [...SUBJECTS, { id: 'language', name: '제2외국어/한문' }];
export const CSAT_REFERENCE = 'https://www.ebsi.co.kr/ebs/ent/enta/retrieveMoeAnncDatView.ebs?bbsCd=B122&datNo=127644';

const column = (first, last, x) => ({ first, last, x });
const group = (title, columns, y = 143) => ({ title, columns, y });
const inquiryFirst = group('제1선택', [column(1, 20, 459)]);
const inquirySecond = group('제2선택', [column(21, 40, 905)]);
const inquiry = {
  area: '탐구',
  subjectId: 'inquiry',
  period: 4,
  color: '#155991',
  hasBooklet: false,
};

// Positions are on the landscape practice sheet. Each column follows the numbering on the specimen.
export const CSAT_SHEETS = {
  korean: {
    area: '국어', period: 1, count: 45, code: 101, color: '#087863', hasBooklet: true,
    groups: [
      group('공통과목', [column(1, 20, 469), column(21, 34, 610)]),
      group('선택과목', [column(35, 45, 854)]),
    ],
  },
  math: {
    area: '수학', period: 2, count: 30, code: 102, color: '#ad226c', hasBooklet: true,
    short: MATH_SHORT,
    groups: [
      group('공통과목', [column(1, 10, 389), column(11, 15, 530)], 128),
      group('선택과목', [column(23, 28, 775)], 505),
    ],
    shortBlocks: [
      { numbers: [16, 17], x: 929, y: 128 },
      { numbers: [18, 19, 20, 21, 22], x: 389, y: 505 },
      { numbers: [29, 30], x: 929, y: 505 },
    ],
  },
  english: {
    area: '영어', period: 3, count: 45, code: 103, color: '#006f9c', hasBooklet: true,
    groups: [group('', [column(1, 20, 460), column(21, 40, 677), column(41, 45, 894)])],
  },
  history: {
    area: '한국사', period: 4, count: 20, code: 104, color: '#633d91', hasBooklet: true,
    groups: [group('', [column(1, 20, 498)])],
  },
  'inquiry-single': {
    ...inquiry, label: '탐구 · 1과목', count: 20, code: 105, groups: [inquiryFirst],
  },
  inquiry: {
    ...inquiry, label: '탐구 · 2과목', count: 40, code: 106, selectionSize: 20, groups: [inquiryFirst, inquirySecond],
  },
  language: {
    area: '제2외국어/한문', period: 5, count: 30, code: 107, color: '#995024', hasBooklet: false,
    groups: [group('', [column(1, 20, 460), column(21, 30, 696)])],
  },
};

export function questionRange(first, last) {
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

export function questionNumber(sheet, number) {
  return sheet?.selectionSize ? (number - 1) % sheet.selectionSize + 1 : number;
}

export function questionLabel(sheet, number) {
  if (sheet?.selectionSize) return `제${Math.ceil(number / sheet.selectionSize)}선택 ${questionNumber(sheet, number)}번`;
  return `${number}번`;
}

export function isChoiceQuestion(number, shortOrChoiceCount) {
  return Array.isArray(shortOrChoiceCount)
    ? !shortOrChoiceCount.includes(number)
    : number <= shortOrChoiceCount;
}

export function numericResponse(digits) {
  const first = digits.findIndex((digit) => digit !== null);
  if (first === -1 || digits.slice(first).some((digit) => digit === null)) return null;
  return Number(digits.slice(first).join(''));
}

export function responseDigits(number) {
  const digits = number === null ? [] : Array.from(String(number), Number);
  return [...Array(3 - digits.length).fill(null), ...digits];
}
