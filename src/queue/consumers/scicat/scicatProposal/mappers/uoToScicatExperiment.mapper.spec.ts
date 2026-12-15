jest.mock('../utils/scicatApi', () => ({
  scicatApi: {
    serviceUsername: 'testuser',
  },
}));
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
    const instanceDto = getCreateScicatSampleInstanceDto(
      { ...sampleClassDto, sampleId: 'class-sample-id' },
      sample
    );
    const expectedCharacteristics = { ...sampleCharacteristics };
    delete expectedCharacteristics.q2;

    expect(instanceDto).toEqual({
      ...sampleClassDto,
      type: 'Sample Instance',
      parentSampleId: 'class-sample-id',
      sampleCharacteristics: expectedCharacteristics,
    });
    expect(sampleCharacteristics).toHaveProperty('q2');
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
    expect(sampleCharacteristics).toHaveProperty('q1', {
      human_name: 'Formula',
      value: 'H2O',
      is_scientific_metadata: true,
    });
  });

  it('keeps skip_metadata answers but marks them as not scientific metadata', () => {
    expect(sampleCharacteristics).toHaveProperty('q2', {
      human_name: 'Notes',
      value: 'b',
      is_scientific_metadata: false,
    });
    expect(sampleCharacteristics).toHaveProperty('questionary_length.value', 4);
  });

  it('stores number answers as a string with a separate unit', () => {
    expect(sampleCharacteristics).toHaveProperty('q3', {
      human_name: 'Thickness',
      value: '0.5',
      unit: 'mm',
      is_scientific_metadata: true,
    });
  });

  it('leaves out answers without a value', () => {
    expect(sampleCharacteristics).not.toHaveProperty('q4');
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
