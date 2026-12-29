import { toPaise } from './money';

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitsToWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o > 0 ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function threeDigitsToWords(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  if (rest > 0) parts.push(twoDigitsToWords(rest));
  return parts.join(' ');
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';

  const crore = Math.floor(num / 10000000);
  num %= 10000000;
  const lakh = Math.floor(num / 100000);
  num %= 100000;
  const thousand = Math.floor(num / 1000);
  num %= 1000;
  const remainder = num;

  const parts: string[] = [];
  if (crore > 0) parts.push(`${integerToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (remainder > 0) parts.push(threeDigitsToWords(remainder));

  return parts.join(' ');
}

/**
 * Convert a rupee amount into Indian numbering words.
 * Example: 133000 -> "Rupees One Lakh Thirty Three Thousand Only"
 * Handles zero, negative adjustments, and paise accurately.
 */
export function amountToIndianWords(rupees: number): string {
  const totalPaise = toPaise(rupees);
  const isNegative = totalPaise < 0;
  const absPaise = Math.abs(totalPaise);

  const wholeRupees = Math.floor(absPaise / 100);
  const paise = absPaise % 100;

  if (wholeRupees === 0 && paise === 0) {
    return 'Rupees Zero Only';
  }

  const parts: string[] = [];
  if (wholeRupees > 0) {
    parts.push(`${integerToIndianWords(wholeRupees)}`);
  }
  if (paise > 0) {
    const paiseWords = `${twoDigitsToWords(paise)} Paise`;
    if (wholeRupees > 0) {
      parts.push(`and ${paiseWords}`);
    } else {
      return `${isNegative ? 'Minus ' : ''}${paiseWords} Only`;
    }
  }

  return `${isNegative ? 'Minus ' : ''}Rupees ${parts.join(' ')} Only`;
}
