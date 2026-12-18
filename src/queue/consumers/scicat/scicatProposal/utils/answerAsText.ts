// TODO: temporary copy of getAnswerAsText from user-office-core.
// Once https://github.com/UserOfficeProject/user-office-core/pull/2074 is merged,
// request Answer.valueAsText in getExperiment.query.ts and delete this file.
// Then clean up UOSampleQuestionaryField in uoExperiment.type.ts: `dataType`,
// `config` and UOQuestionOption were only added for this file.
//
// Differences from the PR:
// - NUMBER_INPUT and INTERVAL return the unit symbol, or its name if it has
//   no symbol, in a separate `unit` field
// - INTERVAL returns min and max separately, see getIntervalAsText
// - DATE and DATE_TIME_RANGE return ISO strings, the connector has no DATE_FORMAT setting
// - FILE_UPLOAD returns file ids, the original file names are not fetched
// - INSTRUMENT_PICKER returns names only, the call's time unit is not fetched
// - RICH_TEXT_INPUT keeps subscripts and superscripts as Unicode characters

import { UOSampleQuestionaryField } from '../../../../../services/userOfficeApi/type/uoExperiment.type';

export type AnswerAsText = { value: string; unit?: string } | null;

type Converter = (field: UOSampleQuestionaryField) => AnswerAsText;

type UnitValue =
  | { symbol?: string | null; unit?: string | null }
  | null
  | undefined;

const isEmpty = (value: unknown): boolean =>
  value === null || value === undefined || value === '';

const text = (value: string, unit?: string | null): AnswerAsText =>
  unit ? { value, unit } : { value };

// Some older units in User Office have a name but no symbol
const getUnit = (unit: UnitValue) => unit?.symbol || unit?.unit;

const joined = (values: unknown[]): AnswerAsText =>
  values.length > 0 ? text(values.map(String).join(', ')) : null;

const HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
};

const SUBSCRIPTS: Record<string, string> = {
  ...Object.fromEntries([...'₀₁₂₃₄₅₆₇₈₉'].map((char, i) => [i, char])),
  '+': '₊',
  '-': '₋',
  '−': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  n: 'ₙ',
  x: 'ₓ',
  ' ': ' ',
};

const SUPERSCRIPTS: Record<string, string> = {
  ...Object.fromEntries([...'⁰¹²³⁴⁵⁶⁷⁸⁹'].map((char, i) => [i, char])),
  '+': '⁺',
  '-': '⁻',
  '−': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  x: 'ˣ',
  ' ': ' ',
};

const stripTags = (html: string): string => html.replace(/<[^>]*>/g, '');

// H<sub>2</sub>O -> H₂O, 10<sup>3</sup> -> 10³. Text without Unicode equivalents is
// kept as it is, with ^ before superscripts so that 2<sup>k</sup> does not become 2k
const convertSubAndSup = (html: string): string =>
  html.replace(
    /<(sub|sup)\b[^>]*>([\s\S]*?)<\/\1>/gi,
    (_, tag: string, content: string) => {
      const isSup = tag.toLowerCase() === 'sup';
      const characters = isSup ? SUPERSCRIPTS : SUBSCRIPTS;
      const plain = stripTags(content);

      return [...plain].every((char) => char in characters)
        ? [...plain].map((char) => characters[char]).join('')
        : `${isSup ? '^' : ''}${plain}`;
    }
  );

const BLOCK_TAGS = /<\/?(?:p|div|br|h[1-6]|ul|ol|li|pre)\b[^>]*>/gi;

// Only block tags separate words, inline tags can be in the middle of one
const stripHtml = (html: string): string =>
  stripTags(convertSubAndSup(html).replace(BLOCK_TAGS, ' '))
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (entity) => HTML_ENTITIES[entity])
    .replace(/\s+/g, ' ')
    .trim();

const getSelectedIds = (value: unknown, key?: string): string[] => {
  const items = Array.isArray(value) ? value : isEmpty(value) ? [] : [value];

  return items
    .map((item) =>
      key && item !== null && typeof item === 'object'
        ? (item as Record<string, unknown>)[key]
        : item
    )
    .filter((id) => !isEmpty(id))
    .map(String);
};

const namesByIds = (
  ids: string[],
  options: { id: number | string; name: string }[] = []
): AnswerAsText =>
  joined(
    ids.map(
      (id) => options.find((option) => String(option.id) === id)?.name ?? id
    )
  );

const converters: Record<string, Converter> = {
  BOOLEAN: ({ value }) => (isEmpty(value) ? null : text(value ? 'Yes' : 'No')),

  TEXT_INPUT: ({ value }) => (isEmpty(value) ? null : text(String(value))),

  RICH_TEXT_INPUT: ({ value }) => {
    if (isEmpty(value)) {
      return null;
    }
    const plain = stripHtml(String(value));

    return plain === '' ? null : text(plain);
  },

  NUMBER_INPUT: ({ value }) => {
    const answer = value as { value?: unknown; unit?: UnitValue } | null;
    if (isEmpty(answer?.value)) {
      return null;
    }

    return text(String(answer?.value), getUnit(answer?.unit));
  },

  SELECTION_FROM_OPTIONS: ({ value }) =>
    Array.isArray(value) ? joined(value) : null,

  DYNAMIC_MULTIPLE_CHOICE: ({ value }) =>
    Array.isArray(value) ? joined(value) : null,

  DATE: ({ value }) => (isEmpty(value) ? null : text(String(value))),

  DATE_TIME_RANGE: ({ value }) => {
    const range = (
      value as { dateTimeRanges?: { from?: string; to?: string }[] } | null
    )?.dateTimeRanges?.[0];
    if (!range?.from || !range?.to) {
      return null;
    }

    return text(`${range.from} - ${range.to}`);
  },

  FILE_UPLOAD: ({ value }) => joined(getSelectedIds(value, 'id')),

  INSTRUMENT_PICKER: ({ value, config }) =>
    namesByIds(getSelectedIds(value, 'instrumentId'), config?.instruments),

  TECHNIQUE_PICKER: ({ value, config }) =>
    namesByIds(getSelectedIds(value), config?.techniques),
};

export const getAnswerAsText = (
  field: UOSampleQuestionaryField
): AnswerAsText => {
  const converter = converters[field.question.dataType];

  // INTERVAL is converted by getIntervalAsText. Other question types without a
  // converter (embellishments, templates, *_BASIS and any unknown type) have no
  // text, same as in user-office-core
  return converter ? converter(field) : null;
};

// The ends of an INTERVAL answer, null for an end that is not answered
export const getIntervalAsText = ({
  value,
}: UOSampleQuestionaryField): { min: AnswerAsText; max: AnswerAsText } => {
  const answer = value as {
    min?: unknown;
    max?: unknown;
    unit?: UnitValue;
  } | null;
  const toText = (end: unknown) =>
    typeof end === 'number' ? text(String(end), getUnit(answer?.unit)) : null;

  return { min: toText(answer?.min), max: toText(answer?.max) };
};
