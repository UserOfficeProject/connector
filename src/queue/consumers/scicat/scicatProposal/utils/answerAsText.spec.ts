import { getAnswerAsText, getIntervalAsText } from './answerAsText';
import { UOSampleQuestionaryField } from '../../../../../services/userOfficeApi/type/uoExperiment.type';

const createField = (
  dataType: string,
  value: unknown,
  config: UOSampleQuestionaryField['config'] = null
): UOSampleQuestionaryField => ({
  question: { id: 'q', question: 'Question', naturalKey: 'q', dataType },
  config,
  value,
});

const mm = {
  id: 'millimeter',
  unit: 'millimeter',
  symbol: 'mm',
  quantity: 'length',
  siConversionFormula: 'x/1000',
};

const celsiusWithoutSymbol = { id: 'celsius', unit: 'celsius', symbol: '' };

describe('getAnswerAsText', () => {
  it.each([
    [true, { value: 'Yes' }],
    [false, { value: 'No' }],
    [null, null],
  ])('BOOLEAN %p -> %p', (value, expected) => {
    expect(getAnswerAsText(createField('BOOLEAN', value))).toEqual(expected);
  });

  it.each([
    ['H2O', { value: 'H2O' }],
    ['"HO₂ "', { value: '"HO₂ "' }],
    ['', null],
    [null, null],
  ])('TEXT_INPUT %p -> %p', (value, expected) => {
    expect(getAnswerAsText(createField('TEXT_INPUT', value))).toEqual(expected);
  });

  it.each([
    [
      '<p>Hello <strong>world</strong> &amp; you</p><p>Line 2</p>',
      { value: 'Hello world & you Line 2' },
    ],
    ['<p>H<sub>2</sub>O</p>', { value: 'H₂O' }],
    ['<p>SO<sub>4</sub><sup>2-</sup></p>', { value: 'SO₄²⁻' }],
    ['<p>10<sup><em>-3</em></sup> m</p>', { value: '10⁻³ m' }],
    ['<p>T<sub>max</sub> 2<sup>k</sup></p>', { value: 'Tmax 2^k' }],
    ['<p>micro<strong>scope</strong></p>', { value: 'microscope' }],
    ['<ul><li>A</li><li>B</li></ul>C<br>D', { value: 'A B C D' }],
    ['<p></p>', null],
    ['', null],
  ])('RICH_TEXT_INPUT %p -> %p', (value, expected) => {
    expect(getAnswerAsText(createField('RICH_TEXT_INPUT', value))).toEqual(
      expected
    );
  });

  it.each([
    [
      { value: 0.5, unit: mm, siValue: 0.0005 },
      { value: '0.5', unit: 'mm' },
    ],
    [
      { value: 0, unit: mm },
      { value: '0', unit: 'mm' },
    ],
    [{ value: 42, unit: null }, { value: '42' }],
    [
      { value: 5, unit: celsiusWithoutSymbol },
      { value: '5', unit: 'celsius' },
    ],
    [{ value: '', unit: mm }, null],
    [null, null],
  ])('NUMBER_INPUT %p -> %p', (value, expected) => {
    expect(getAnswerAsText(createField('NUMBER_INPUT', value))).toEqual(
      expected
    );
  });

  it.each([
    [
      { min: 1, max: 2, unit: mm },
      { min: { value: '1', unit: 'mm' }, max: { value: '2', unit: 'mm' } },
    ],
    [
      { min: 0, max: null, unit: null },
      { min: { value: '0' }, max: null },
    ],
    [
      { min: null, max: 2, unit: celsiusWithoutSymbol },
      { min: null, max: { value: '2', unit: 'celsius' } },
    ],
    [
      { min: null, max: null, unit: mm },
      { min: null, max: null },
    ],
    [null, { min: null, max: null }],
  ])('INTERVAL %p -> %p', (value, expected) => {
    expect(getIntervalAsText(createField('INTERVAL', value))).toEqual(expected);
  });

  it.each(['SELECTION_FROM_OPTIONS', 'DYNAMIC_MULTIPLE_CHOICE'])(
    '%s joins selected options',
    (dataType) => {
      expect(getAnswerAsText(createField(dataType, ['A', 'B']))).toEqual({
        value: 'A, B',
      });
      expect(getAnswerAsText(createField(dataType, []))).toBeNull();
    }
  );

  it('DATE returns the ISO string', () => {
    expect(
      getAnswerAsText(createField('DATE', '2026-12-14T10:30:00.000Z'))
    ).toEqual({ value: '2026-12-14T10:30:00.000Z' });
    expect(getAnswerAsText(createField('DATE', null))).toBeNull();
  });

  it('DATE_TIME_RANGE joins both ends', () => {
    expect(
      getAnswerAsText(
        createField('DATE_TIME_RANGE', {
          dateTimeRanges: [
            { from: '2026-12-14T10:00:00Z', to: '2026-12-15T12:00:00Z' },
          ],
        })
      )
    ).toEqual({ value: '2026-12-14T10:00:00Z - 2026-12-15T12:00:00Z' });
    expect(
      getAnswerAsText(createField('DATE_TIME_RANGE', { dateTimeRanges: [] }))
    ).toBeNull();
  });

  it('FILE_UPLOAD returns file ids', () => {
    expect(
      getAnswerAsText(createField('FILE_UPLOAD', [{ id: 'a' }, { id: 'b' }]))
    ).toEqual({ value: 'a, b' });
    expect(getAnswerAsText(createField('FILE_UPLOAD', []))).toBeNull();
  });

  it('INSTRUMENT_PICKER returns instrument names from the config', () => {
    const config = { instruments: [{ id: 1, name: 'LoKI' }] };
    expect(
      getAnswerAsText(
        createField('INSTRUMENT_PICKER', [{ instrumentId: '1' }], config)
      )
    ).toEqual({ value: 'LoKI' });
    expect(
      getAnswerAsText(
        createField('INSTRUMENT_PICKER', { instrumentId: '1' }, config)
      )
    ).toEqual({ value: 'LoKI' });
    expect(
      getAnswerAsText(createField('INSTRUMENT_PICKER', null, config))
    ).toBeNull();
  });

  it('TECHNIQUE_PICKER returns technique names from the config', () => {
    const config = {
      techniques: [
        { id: 1, name: 'SANS' },
        { id: 2, name: 'Imaging' },
      ],
    };
    expect(
      getAnswerAsText(createField('TECHNIQUE_PICKER', [1, 2], config))
    ).toEqual({ value: 'SANS, Imaging' });
    expect(
      getAnswerAsText(createField('TECHNIQUE_PICKER', null, config))
    ).toBeNull();
  });

  it.each([
    'EMBELLISHMENT',
    'GENERIC_TEMPLATE',
    'SAMPLE_DECLARATION',
    'PROPOSAL_BASIS',
    'SAMPLE_BASIS',
    'VISIT_BASIS',
    'SOMETHING_NEW',
  ])('%s returns null', (dataType) => {
    expect(getAnswerAsText(createField(dataType, 'anything'))).toBeNull();
  });
});
