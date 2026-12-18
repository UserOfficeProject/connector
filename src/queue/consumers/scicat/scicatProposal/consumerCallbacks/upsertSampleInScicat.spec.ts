jest.mock('../utils/scicatApi', () => ({
  scicatApi: {
    serviceUsername: 'testuser',
    findSampleByLookup: jest.fn(),
    findSampleInstances: jest.fn(),
    hasDatasets: jest.fn(),
    createSample: jest.fn(),
    updateSample: jest.fn(),
  },
}));

import { logger } from '@user-office-software/duo-logger';

import { upsertSamplesInScicat } from './upsertSampleInScicat';
import { UOExperimentDto } from '../../../../../services/userOfficeApi/type/uoExperiment.type';
import { getCreateScicatSampleClassDto } from '../mappers/uoToScicatExperiment.mapper';
import { ScicatSample } from '../type/scicatProposal.type';
import { scicatApi } from '../utils/scicatApi';

const mockedApi = scicatApi as jest.Mocked<typeof scicatApi>;

const sample = {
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
              question: 'Comment',
              naturalKey: 'skip_metadata_comment',
              dataType: 'TEXT_INPUT',
            },
            value: 'internal',
          },
        ],
      },
    ],
  },
};

const experiment = {
  experimentId: '158548-3',
  proposal: { proposalId: '158548' },
  experimentSafety: { samples: [sample] },
} as unknown as UOExperimentDto;

describe('upsertSamplesInScicat', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('creates a Sample Class and one Sample Instance for a new sample', async () => {
    mockedApi.findSampleByLookup.mockResolvedValue(null);
    mockedApi.createSample.mockImplementation(async (dto) => ({
      ...dto,
      sampleId: `${dto.type}-id`,
    }));

    await upsertSamplesInScicat(experiment);

    expect(mockedApi.createSample).toHaveBeenCalledTimes(2);
    const [[classDto], [instanceDto]] = mockedApi.createSample.mock.calls;
    expect(classDto.type).toBe('Sample Class');
    const instanceCharacteristics = { ...classDto.sampleCharacteristics };
    expect(instanceCharacteristics).toHaveProperty('skip_metadata_comment');
    delete instanceCharacteristics.skip_metadata_comment;
    expect(instanceDto).toEqual({
      ...classDto,
      sampleCharacteristics: instanceCharacteristics,
      type: 'Sample Instance',
      parentSampleId: 'Sample Class-id',
    });
    expect(mockedApi.updateSample).not.toHaveBeenCalled();
  });

  it('logs an exception when the Sample Instance cannot be created', async () => {
    const logException = jest.spyOn(logger, 'logException').mockReturnValue();
    const error = new Error('SciCat is down');
    mockedApi.findSampleByLookup.mockResolvedValue(null);
    mockedApi.createSample.mockImplementationOnce(async (dto) => ({
      ...dto,
      sampleId: 'class-id',
    }));
    mockedApi.createSample.mockRejectedValueOnce(error);

    await expect(upsertSamplesInScicat(experiment)).rejects.toThrow(error);

    expect(logException).toHaveBeenCalledTimes(1);
    expect(logException).toHaveBeenCalledWith(
      expect.stringContaining('without a Sample Instance'),
      error,
      { sampleClassId: 'class-id', sampleLookup: '158548-3-1' }
    );
  });

  it('does not create anything when the sample already exists unchanged', async () => {
    const classDto = getCreateScicatSampleClassDto(sample, experiment);
    mockedApi.findSampleByLookup.mockResolvedValue({
      ...classDto,
      sampleId: 'existing-id',
    });

    await upsertSamplesInScicat(experiment);

    expect(mockedApi.findSampleInstances).not.toHaveBeenCalled();
    expect(mockedApi.createSample).not.toHaveBeenCalled();
    expect(mockedApi.updateSample).not.toHaveBeenCalled();
  });

  describe('when the sample was edited', () => {
    const classDto = getCreateScicatSampleClassDto(sample, experiment);

    const outdated = (overrides: Partial<ScicatSample>): ScicatSample => ({
      ...classDto,
      sampleId: 'class-id',
      sampleName: 'Old title',
      updatedBy: 'testuser',
      sampleCharacteristics: {
        ...classDto.sampleCharacteristics,
        sample_hash: { value: 'old-hash' },
      },
      ...overrides,
    });

    const instance = (overrides: Partial<ScicatSample> = {}) =>
      outdated({
        type: 'Sample Instance',
        parentSampleId: 'class-id',
        sampleId: 'instance-id',
        ...overrides,
      });

    const updatedIds = () =>
      mockedApi.updateSample.mock.calls.map(([sampleId]) => sampleId);

    beforeEach(() => {
      mockedApi.findSampleByLookup.mockResolvedValue(outdated({}));
      mockedApi.findSampleInstances.mockResolvedValue([]);
      mockedApi.hasDatasets.mockResolvedValue(false);
    });

    it('updates the Sample Class last edited by the connector', async () => {
      await upsertSamplesInScicat(experiment);

      expect(mockedApi.findSampleByLookup).toHaveBeenCalledWith('158548-3-1');
      expect(mockedApi.findSampleInstances).toHaveBeenCalledWith('class-id');
      expect(updatedIds()).toEqual(['class-id']);
      const [[, updateDto]] = mockedApi.updateSample.mock.calls;
      expect(updateDto.type).toBe('Sample Class');
      expect(updateDto).not.toHaveProperty('parentSampleId');
    });

    it.each(['someone-else', undefined])(
      'does not update a Sample Class last edited by %s',
      async (updatedBy) => {
        mockedApi.findSampleByLookup.mockResolvedValue(outdated({ updatedBy }));

        await upsertSamplesInScicat(experiment);

        expect(mockedApi.updateSample).not.toHaveBeenCalled();
      }
    );

    it.each(['Sample Class', 'Sample Information'])(
      'does not update a %s that has datasets',
      async (type) => {
        mockedApi.findSampleByLookup.mockResolvedValue(
          // 'Sample Information' is the type used before Sample Classes
          outdated({ type: type as ScicatSample['type'] })
        );
        mockedApi.hasDatasets.mockResolvedValue(true);

        await upsertSamplesInScicat(experiment);

        expect(mockedApi.hasDatasets).toHaveBeenCalledWith('class-id');
        expect(mockedApi.updateSample).not.toHaveBeenCalled();
      }
    );

    it('updates an unused instance, and the class after it', async () => {
      mockedApi.findSampleInstances.mockResolvedValue([instance()]);

      await upsertSamplesInScicat(experiment);

      expect(mockedApi.hasDatasets).toHaveBeenCalledWith('instance-id');
      expect(updatedIds()).toEqual(['instance-id', 'class-id']);
      expect(mockedApi.createSample).not.toHaveBeenCalled();
      const [[, instanceDto]] = mockedApi.updateSample.mock.calls;
      expect(instanceDto).toMatchObject({
        type: 'Sample Instance',
        parentSampleId: 'class-id',
        sampleName: 'Sample 1',
      });
      expect(instanceDto.sampleCharacteristics).toHaveProperty('formula');
      expect(instanceDto.sampleCharacteristics).not.toHaveProperty(
        'skip_metadata_comment'
      );
      expect(instanceDto.sampleCharacteristics?.sample_hash).toEqual(
        classDto.sampleCharacteristics?.sample_hash
      );
    });

    it('does not update an instance last edited by another user', async () => {
      mockedApi.findSampleInstances.mockResolvedValue([
        instance({ updatedBy: 'someone-else' }),
      ]);

      await upsertSamplesInScicat(experiment);

      expect(updatedIds()).toEqual(['class-id']);
    });

    it('does not update an instance that has datasets', async () => {
      mockedApi.findSampleInstances.mockResolvedValue([instance()]);
      mockedApi.hasDatasets.mockImplementation(
        async (id) => id === 'instance-id'
      );

      await upsertSamplesInScicat(experiment);

      expect(updatedIds()).toEqual(['class-id']);
    });

    it('updates an unused instance of a class edited by another user once', async () => {
      mockedApi.findSampleByLookup.mockResolvedValue(
        outdated({ updatedBy: 'someone-else' })
      );
      mockedApi.findSampleInstances.mockResolvedValueOnce([instance()]);
      mockedApi.findSampleInstances.mockResolvedValueOnce([
        instance({ sampleCharacteristics: classDto.sampleCharacteristics }),
      ]);

      await upsertSamplesInScicat(experiment);
      await upsertSamplesInScicat(experiment);

      expect(updatedIds()).toEqual(['instance-id']);
    });

    it('checks each instance on its own', async () => {
      mockedApi.findSampleInstances.mockResolvedValue([
        instance({ sampleId: 'edited', updatedBy: 'someone-else' }),
        instance({ sampleId: 'measured' }),
        instance({ sampleId: 'unused' }),
      ]);
      mockedApi.hasDatasets.mockImplementation(async (id) => id === 'measured');

      await upsertSamplesInScicat(experiment);

      expect(updatedIds()).toEqual(['unused', 'class-id']);
    });

    it('updates nothing when datasets cannot be checked', async () => {
      mockedApi.findSampleInstances.mockResolvedValue([instance()]);
      mockedApi.hasDatasets.mockRejectedValue(new Error('SciCat is down'));

      await expect(upsertSamplesInScicat(experiment)).rejects.toThrow(
        'SciCat is down'
      );
      expect(mockedApi.updateSample).not.toHaveBeenCalled();
    });

    it('does not update the class when an instance update fails', async () => {
      mockedApi.findSampleInstances.mockResolvedValue([instance()]);
      mockedApi.updateSample.mockRejectedValue(new Error('SciCat is down'));

      await expect(upsertSamplesInScicat(experiment)).rejects.toThrow(
        'SciCat is down'
      );
      expect(updatedIds()).toEqual(['instance-id']);
    });
  });
});
