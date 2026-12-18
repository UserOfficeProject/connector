jest.mock('../utils/scicatApi', () => ({
  scicatApi: {
    serviceUsername: 'testuser',
  },
}));
import { logger } from '@user-office-software/duo-logger';

import {
  getCreateScicatExperimentDto,
  getCreateScicatSampleClassDto,
  getCreateScicatSampleInstanceDto,
  getUpdateScicatExperimentDto,
  getUpdateScicatSampleDto,
} from './uoToScicatExperiment.mapper';
import {
  UOExperimentDto,
  UOExperimentSafetySample,
} from '../../../../../services/userOfficeApi/type/uoExperiment.type';

const createBaseUoExperiment = (
  overrides: Partial<UOExperimentDto> = {}
): UOExperimentDto => ({
  experimentId: '158548-3',
  startsAt: '2026-10-02T07:00:00.000Z',
  endsAt: '2026-10-03T07:00:00.000Z',
  status: 'ACTIVE',
  instrument: {
    id: 1,
    name: 'YMIR',
    shortCode: 'ymir',
  },
  proposal: {
    proposalId: '158548',
    title: 'Test Proposal',
    abstract: 'Test Abstract',
    status: { id: 'ALLOCATED', name: 'ALLOCATED' },
    proposer: {
      id: 1,
      firstname: 'John',
      lastname: 'Doe',
      email: 'john.doe@example.com',
      oidcSub: '0000-0001-2345-6789',
      institution: 'ESS',
    },
  },
  visit: null,
  localContact: {
    id: 8,
    firstname: 'Junjie',
    lastname: 'Quan',
    email: 'junjie.quan@ess.eu',
    oidcSub: 'junjiequan',
    institution: 'Other',
  },
  ...overrides,
});

const instrumentIds = ['scicat-inst-1'];

describe('getCreateScicatExperimentDto', () => {
  it('maps experiment to create DTO correctly', () => {
    const dto = getCreateScicatExperimentDto(
      createBaseUoExperiment(),
      instrumentIds
    );

    expect(dto).toMatchSnapshot();
  });

  it('includes visitor entries when registrations are present', () => {
    const dto = getCreateScicatExperimentDto(
      createBaseUoExperiment({
        visit: {
          registrations: [
            {
              status: 'APPROVED',
              user: {
                id: 7,
                firstname: 'testFirst',
                lastname: 'testLast',
                email: 'test@example.com',
                oidcSub: 'testOidcSub',
                institution: 'ESS',
              },
            },
          ],
        },
      }),
      instrumentIds
    );

    expect(dto).toMatchSnapshot();
  });

  it('maps the proposer institution to the pi_affiliation metadata entry', () => {
    const dto = getCreateScicatExperimentDto(
      createBaseUoExperiment(),
      instrumentIds
    );

    expect(dto.metadata?.['pi_affiliation']).toEqual({
      human_name: 'PI Affiliation',
      value: 'ESS',
    });
  });

  it('leaves the pi_affiliation value undefined when the proposer has no institution', () => {
    const experiment = createBaseUoExperiment();
    delete experiment.proposal.proposer.institution;

    const dto = getCreateScicatExperimentDto(experiment, instrumentIds);

    expect(dto.metadata?.['pi_affiliation']).toEqual({
      human_name: 'PI Affiliation',
      value: undefined,
    });
  });

  it('maps the local contact to metadata entries', () => {
    const dto = getCreateScicatExperimentDto(
      createBaseUoExperiment(),
      instrumentIds
    );

    expect(dto.metadata?.['local_contact_firstname']).toEqual({
      human_name: 'Local contact name',
      value: 'Junjie',
    });
    expect(dto.metadata?.['local_contact_email']).toEqual({
      human_name: 'Local contact email',
      value: 'junjie.quan@ess.eu',
    });
    expect(dto.metadata?.['local_contact_orcid']).toEqual({
      human_name: 'Local contact ORCID',
      value: 'junjiequan',
    });
    expect(dto.metadata?.['local_contact_affiliation']).toEqual({
      human_name: 'Local contact affiliation',
      value: 'Other',
    });
  });

  it('falls back to null local contact entries when no local contact is assigned', () => {
    const dto = getCreateScicatExperimentDto(
      createBaseUoExperiment({ localContact: null }),
      instrumentIds
    );

    expect(dto.metadata?.['local_contact_firstname']).toEqual({
      human_name: 'Local contact name',
      value: null,
    });
    expect(dto.metadata?.['local_contact_orcid']).toEqual({
      human_name: 'Local contact ORCID',
      value: null,
    });
    expect(dto.metadata?.['local_contact_affiliation']).toEqual({
      human_name: 'Local contact affiliation',
      value: null,
    });
  });

  describe('keywords from SCICAT_NEW_EXPERIMENT_KEYWORDS', () => {
    afterEach(() => {
      delete process.env.SCICAT_NEW_EXPERIMENT_KEYWORDS;
    });

    it('sets the configured keyword on the new experiment', () => {
      process.env.SCICAT_NEW_EXPERIMENT_KEYWORDS = 'WF_01_00';

      const dto = getCreateScicatExperimentDto(
        createBaseUoExperiment(),
        instrumentIds
      );

      expect(dto.keywords).toEqual(['WF_01_00']);
    });

    it('accepts a comma separated list and trims spaces', () => {
      process.env.SCICAT_NEW_EXPERIMENT_KEYWORDS = 'WF_01_00, WF_02_00 ,';

      const dto = getCreateScicatExperimentDto(
        createBaseUoExperiment(),
        instrumentIds
      );

      expect(dto.keywords).toEqual(['WF_01_00', 'WF_02_00']);
    });

    it('falls back to WF_01_00 when the setting is not set', () => {
      const dto = getCreateScicatExperimentDto(
        createBaseUoExperiment(),
        instrumentIds
      );

      expect(dto.keywords).toEqual(['WF_01_00']);
    });

    it('falls back to WF_01_00 when the setting is empty', () => {
      process.env.SCICAT_NEW_EXPERIMENT_KEYWORDS = ' ';

      const dto = getCreateScicatExperimentDto(
        createBaseUoExperiment(),
        instrumentIds
      );

      expect(dto.keywords).toEqual(['WF_01_00']);
    });
  });

  it('skips visitor entries when user is null', () => {
    const dto = getCreateScicatExperimentDto(
      createBaseUoExperiment({
        visit: {
          registrations: [{ status: 'APPROVED', user: null }],
        },
      }),
      instrumentIds
    );

    expect(dto.metadata?.['visitor_1_firstname']).toBeUndefined();
  });

  it('includes only visitors whose visit registration is approved', () => {
    const user = (id: number, firstname: string) => ({
      id,
      firstname,
      lastname: 'Last',
      email: `${firstname}@example.com`,
      oidcSub: `${firstname}-sub`,
      institution: 'ESS',
    });

    const dto = getCreateScicatExperimentDto(
      createBaseUoExperiment({
        visit: {
          registrations: [
            { status: 'DRAFTED', user: user(1, 'Drafted') },
            { status: 'APPROVED', user: user(2, 'ApprovedOne') },
            { status: 'SUBMITTED', user: user(3, 'Submitted') },
            { status: 'CHANGE_REQUESTED', user: user(4, 'ChangeRequested') },
            { status: 'CANCELLED_BY_USER', user: user(5, 'CancelledUser') },
            {
              status: 'CANCELLED_BY_FACILITY',
              user: user(6, 'CancelledFacility'),
            },
            { status: 'APPROVED', user: user(7, 'ApprovedTwo') },
          ],
        },
      }),
      instrumentIds
    );

    expect(dto.metadata?.['number_of_visitors']).toMatchObject({ value: 2 });
    expect(dto.metadata?.['visitor_1_firstname']).toMatchObject({
      value: 'ApprovedOne',
    });
    expect(dto.metadata?.['visitor_2_firstname']).toMatchObject({
      value: 'ApprovedTwo',
    });
    expect(dto.metadata?.['visitor_3_firstname']).toBeUndefined();
  });
});

describe('getUpdateScicatExperimentDto', () => {
  it('maps experiment to update DTO correctly', () => {
    const dto = getUpdateScicatExperimentDto(
      createBaseUoExperiment(),
      instrumentIds
    );

    expect(dto).toMatchSnapshot();
  });

  it('maps the proposer institution to the pi_affiliation metadata entry', () => {
    const dto = getUpdateScicatExperimentDto(
      createBaseUoExperiment(),
      instrumentIds
    );

    expect(dto.metadata?.['pi_affiliation']).toEqual({
      human_name: 'PI Affiliation',
      value: 'ESS',
    });
  });

  it('does not send keywords, so the workflow keywords are kept', () => {
    process.env.SCICAT_NEW_EXPERIMENT_KEYWORDS = 'WF_01_00';

    const dto = getUpdateScicatExperimentDto(
      createBaseUoExperiment(),
      instrumentIds
    );

    expect((dto as any).keywords).toBeUndefined();
    delete process.env.SCICAT_NEW_EXPERIMENT_KEYWORDS;
  });

  it('should not include proposalId', () => {
    const dto = getUpdateScicatExperimentDto(
      createBaseUoExperiment(),
      instrumentIds
    );

    expect((dto as any).proposalId).toBeUndefined();
  });
});

describe('getCreateScicatSampleClassDto', () => {
  const sample: UOExperimentSafetySample = {
    sampleId: 1,
    sample: { id: 1, title: 'Sample 1' },
    questionary: {
      steps: [
        {
          fields: [
            {
              question: {
                id: 'q1',
                question: 'Formula',
                naturalKey: 'formula',
                dataType: 'TEXT_INPUT',
              },
              value: 'H2O',
            },
            {
              question: {
                id: 'q2',
                question: 'Notes',
                naturalKey: 'skip_metadata_notes',
                dataType: 'TEXT_INPUT',
              },
              value: 'b',
            },
            {
              question: {
                id: 'q3',
                question: 'Thickness',
                naturalKey: 'thickness',
                dataType: 'NUMBER_INPUT',
              },
              value: {
                unit: {
                  id: 'millimeter',
                  unit: 'millimeter',
                  symbol: 'mm',
                  quantity: 'length',
                  siConversionFormula: 'x/1000',
                },
                value: 0.5,
                siValue: 0.0005,
              },
            },
            {
              question: {
                id: 'q4',
                question: 'Comment',
                naturalKey: 'comment',
                dataType: 'TEXT_INPUT',
              },
              value: null,
            },
            {
              question: {
                id: 'q5',
                question: 'Temperature',
                naturalKey: 'temperature',
                dataType: 'INTERVAL',
              },
              value: { min: 1, max: 2, unit: { unit: 'kelvin', symbol: 'K' } },
            },
            {
              question: {
                id: 'q6',
                question: 'Range',
                naturalKey: 'skip_metadata_range',
                dataType: 'INTERVAL',
              },
              value: { min: 1, max: null, unit: null },
            },
          ],
        },
      ],
    },
  };

  const sampleClassDto = getCreateScicatSampleClassDto(
    sample,
    createBaseUoExperiment()
  );
  const { sampleCharacteristics } = sampleClassDto;

  it('creates the User Office sample as a Sample Class', () => {
    expect(sampleClassDto.type).toBe('Sample Class');
    expect(sampleClassDto.parentSampleId).toBeUndefined();
  });

  it('builds a Sample Instance that copies the class without skip_metadata answers', () => {
    const instanceDto = getCreateScicatSampleInstanceDto({
      ...sampleClassDto,
      sampleId: 'class-sample-id',
    });
    const expectedCharacteristics = { ...sampleCharacteristics };
    delete expectedCharacteristics.skip_metadata_notes;
    delete expectedCharacteristics.skip_metadata_range_min;

    expect(instanceDto).toEqual({
      ...sampleClassDto,
      type: 'Sample Instance',
      parentSampleId: 'class-sample-id',
      sampleCharacteristics: expectedCharacteristics,
    });
    expect(sampleCharacteristics).toHaveProperty('skip_metadata_notes');
  });

  it('updates the Sample Class with the same hash it was created with', () => {
    const updateDto = getUpdateScicatSampleDto(
      sample,
      createBaseUoExperiment()
    );

    expect(updateDto.type).toBe('Sample Class');
    expect(updateDto).not.toHaveProperty('parentSampleId');
    expect(updateDto.sampleCharacteristics?.['sample_hash']).toEqual(
      sampleCharacteristics?.['sample_hash']
    );
  });

  it('marks answers as scientific metadata', () => {
    expect(sampleCharacteristics).toHaveProperty('formula', {
      human_name: 'Formula',
      value: 'H2O',
      is_scientific_metadata: true,
    });
  });

  it('keeps skip_metadata answers but marks them as not scientific metadata', () => {
    expect(sampleCharacteristics).toHaveProperty('skip_metadata_notes', {
      human_name: 'Notes',
      value: 'b',
      is_scientific_metadata: false,
    });
    expect(sampleCharacteristics).toHaveProperty('questionary_length.value', 6);
  });

  it('stores number answers as a string with a separate unit', () => {
    expect(sampleCharacteristics).toHaveProperty('thickness', {
      human_name: 'Thickness',
      value: '0.5',
      unit: 'mm',
      is_scientific_metadata: true,
    });
  });

  it('stores an interval as separate min and max entries', () => {
    expect(sampleCharacteristics).toHaveProperty('temperature_min', {
      human_name: 'Temperature (min)',
      value: '1',
      unit: 'K',
      is_scientific_metadata: true,
    });
    expect(sampleCharacteristics).toHaveProperty('temperature_max', {
      human_name: 'Temperature (max)',
      value: '2',
      unit: 'K',
      is_scientific_metadata: true,
    });
    expect(sampleCharacteristics).not.toHaveProperty('temperature');
  });

  it('stores only the answered end of an interval', () => {
    expect(sampleCharacteristics).toHaveProperty(
      'skip_metadata_range_min.is_scientific_metadata',
      false
    );
    expect(sampleCharacteristics).not.toHaveProperty('skip_metadata_range_max');
  });

  it('uses the question id when the question has no natural key', () => {
    const [field] = sample.questionary.steps[0].fields;
    const dto = getCreateScicatSampleClassDto(
      {
        ...sample,
        questionary: {
          steps: [
            {
              fields: [
                { ...field, question: { ...field.question, naturalKey: '' } },
              ],
            },
          ],
        },
      },
      createBaseUoExperiment()
    );

    expect(dto.sampleCharacteristics).toHaveProperty('q1.value', 'H2O');
  });

  it('logs an error and keeps the first entry when a key is already used', () => {
    const logError = jest.spyOn(logger, 'logError').mockReturnValue();
    const [field] = sample.questionary.steps[0].fields;
    const withKey = (naturalKey: string, value: string) => ({
      ...field,
      question: { ...field.question, naturalKey },
      value,
    });
    const experiment = createBaseUoExperiment();
    const sampleLookup = `${experiment.experimentId}-1`;

    const dto = getCreateScicatSampleClassDto(
      {
        ...sample,
        questionary: {
          steps: [
            {
              fields: [
                withKey('formula', 'first'),
                withKey('formula', 'second'),
                withKey('uos_sample_lookup', 'third'),
              ],
            },
          ],
        },
      },
      experiment
    );

    expect(dto.sampleCharacteristics?.formula.value).toBe('first');
    expect(dto.sampleCharacteristics?.uos_sample_lookup.value).toBe(
      sampleLookup
    );
    expect(logError.mock.calls.map(([, context]) => context)).toEqual([
      { key: 'formula', sampleLookup },
      { key: 'uos_sample_lookup', sampleLookup },
    ]);
    logError.mockRestore();
  });

  it('leaves out answers without a value', () => {
    expect(sampleCharacteristics).not.toHaveProperty('comment');
  });

  it('marks connector-added fields as not scientific metadata', () => {
    for (const key of [
      'uos_sample_id',
      'uos_sample_lookup',
      'questionary_length',
      'sample_hash',
    ]) {
      expect(sampleCharacteristics).toHaveProperty(
        `${key}.is_scientific_metadata`,
        false
      );
    }
  });
});
