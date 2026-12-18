import { logger } from '@user-office-software/duo-logger';

import {
  UOExperimentDto,
  UOExperimentSafetySample,
} from '../../../../../services/userOfficeApi/type/uoExperiment.type';
import {
  getCreateScicatSampleClassDto,
  getCreateScicatSampleInstanceDto,
  getUpdateScicatSampleDto,
} from '../mappers/uoToScicatExperiment.mapper';
import {
  ScicatSample,
  UpdateScicatSampleDto,
} from '../type/scicatProposal.type';
import { scicatApi } from '../utils/scicatApi';

const getSampleHash = (sample: UpdateScicatSampleDto) =>
  sample.sampleCharacteristics?.['sample_hash']?.value;

// The connector must not overwrite changes made by anyone else in SciCat
const isLastEditedByConnector = ({ sampleId, updatedBy }: ScicatSample) => {
  if (updatedBy === scicatApi.serviceUsername) {
    return true;
  }

  logger.logInfo('Sample was last edited by another user, not updating', {
    sampleId,
  });

  return false;
};

const updateSampleInstances = async (
  sampleClass: ScicatSample,
  sample: UOExperimentSafetySample
) => {
  const instances = await scicatApi.findSampleInstances(sampleClass.sampleId);

  for (const instance of instances) {
    const { sampleId } = instance;

    // Happens when the class itself was not updated, so its hash is still old
    if (getSampleHash(instance) === getSampleHash(sampleClass)) {
      continue;
    }

    if (!isLastEditedByConnector(instance)) {
      continue;
    }

    if (await scicatApi.hasDatasets(sampleId)) {
      logger.logInfo('Sample Instance has datasets, not updating', {
        sampleId,
      });
      continue;
    }

    await scicatApi.updateSample(
      sampleId,
      getCreateScicatSampleInstanceDto(sampleClass, sample)
    );
  }
};

export const upsertSamplesInScicat = async (experiment: UOExperimentDto) => {
  const samples = experiment.experimentSafety?.samples ?? [];

  for (const sample of samples) {
    const sampleLookup = `${experiment.experimentId}-${sample.sampleId}`;
    const existingSample = await scicatApi.findSampleByLookup(sampleLookup);

    if (existingSample) {
      const { sampleId } = existingSample;
      const dto = getUpdateScicatSampleDto(sample, experiment);

      if (getSampleHash(existingSample) === getSampleHash(dto)) {
        continue;
      }

      logger.logInfo('Sample changed, updating...', { sampleId });

      // The class goes last: its hash marks the edit as done, so if an instance
      // update fails, the next attempt still sees the change
      await updateSampleInstances(
        { ...existingSample, ...dto, sampleId },
        sample
      );

      if (isLastEditedByConnector(existingSample)) {
        await scicatApi.updateSample(sampleId, dto);
      }
    } else {
      logger.logInfo('Sample does not exist yet, creating...', {});
      const sampleClass = await scicatApi.createSample(
        getCreateScicatSampleClassDto(sample, experiment)
      );
      await scicatApi.createSample(
        getCreateScicatSampleInstanceDto(sampleClass, sample)
      );
    }
  }
};
