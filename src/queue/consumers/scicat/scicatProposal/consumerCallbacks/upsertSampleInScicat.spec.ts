jest.mock('../utils/scicatApi', () => ({
  scicatApi: {
    serviceUsername: 'testuser',
    findSampleByLookup: jest.fn(),
    createSample: jest.fn(),
    updateSample: jest.fn(),
  },
}));

import { upsertSamplesInScicat } from './upsertSampleInScicat';
import { UOExperimentDto } from '../../../../../services/userOfficeApi/type/uoExperiment.type';
import { getCreateScicatSampleClassDto } from '../mappers/uoToScicatExperiment.mapper';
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
            question: { id: 'q1', question: 'Formula', naturalKey: 'formula' },
            value: 'H2O',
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
    expect(instanceDto).toEqual({
      ...classDto,
      type: 'Sample Instance',
      parentSampleId: 'Sample Class-id',
    });
    expect(mockedApi.updateSample).not.toHaveBeenCalled();
  });

  it('does not create anything when the sample already exists unchanged', async () => {
    const classDto = getCreateScicatSampleClassDto(sample, experiment);
    mockedApi.findSampleByLookup.mockResolvedValue({
      ...classDto,
      sampleId: 'existing-id',
    });

    await upsertSamplesInScicat(experiment);

    expect(mockedApi.createSample).not.toHaveBeenCalled();
    expect(mockedApi.updateSample).not.toHaveBeenCalled();
  });

  it('updates only the Sample Class when the sample was edited', async () => {
    const classDto = getCreateScicatSampleClassDto(sample, experiment);
    mockedApi.findSampleByLookup.mockResolvedValue({
      ...classDto,
      sampleId: 'class-id',
      sampleName: 'Old title',
      sampleCharacteristics: {
        ...classDto.sampleCharacteristics,
        sample_hash: { value: 'old-hash' },
      },
    });

    await upsertSamplesInScicat(experiment);

    expect(mockedApi.findSampleByLookup).toHaveBeenCalledWith('158548-3-1');
    expect(mockedApi.updateSample).toHaveBeenCalledTimes(1);
    const [[sampleId, updateDto]] = mockedApi.updateSample.mock.calls;
    expect(sampleId).toBe('class-id');
    expect(updateDto.type).toBe('Sample Class');
    expect(updateDto).not.toHaveProperty('parentSampleId');
    expect(mockedApi.createSample).not.toHaveBeenCalled();
  });
});
