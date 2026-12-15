import { createHash } from 'crypto';

import {
  UOExperimentDto,
  UOExperimentSafetySample,
  UOSampleQuestionaryField,
} from '../../../../../services/userOfficeApi/type/uoExperiment.type';
import { UOUser } from '../../../../../services/userOfficeApi/type/uoProposal.type';
import {
  CreateScicatProposalDto,
  CreateScicatSampleDto,
  ScicatSample,
  MdEntry,
  MdEntryValue,
  UpdateScicatProposalDto,
  UpdateScicatSampleDto,
} from '../type/scicatProposal.type';
import { getAnswerAsText } from '../utils/answerAsText';
import { metadataEntry } from '../utils/common';
import { scicatApi } from '../utils/scicatApi';

// Keywords set on every new experiment, from SCICAT_NEW_EXPERIMENT_KEYWORDS (comma separated),
// WF_01_00 when none are given. Create only: SciCat replaces the whole keyword list on update.
const DEFAULT_NEW_EXPERIMENT_KEYWORDS = ['WF_01_00'];

const newExperimentKeywords = (): string[] => {
  const keywords = (process.env.SCICAT_NEW_EXPERIMENT_KEYWORDS ?? '')
    .split(',')
    .map((keyword) => keyword.trim())
    .filter(Boolean);

  return keywords.length > 0 ? keywords : DEFAULT_NEW_EXPERIMENT_KEYWORDS;
};

// ──────────────────────────────────────────────────────────────────────────────
// ── Experiment ────────────────────────────────────────────────────────────────
// ──────────────────────────────────────────────────────────────────────────────
// Only visitors whose visit registration is approved are sent to SciCat
const APPROVED_VISIT_REGISTRATION_STATUS = 'APPROVED';

const getApprovedVisitors = (experiment: UOExperimentDto): UOUser[] =>
  (experiment.visit?.registrations ?? [])
    .filter(
      (registration) =>
        registration.status === APPROVED_VISIT_REGISTRATION_STATUS
    )
    .map((registration) => registration.user)
    .filter((user): user is UOUser => user !== null);

const buildMetadata = (experiment: UOExperimentDto): MdEntry => {
  const { proposal, instrument, localContact } = experiment;
  const { proposer } = proposal;
  const visitors = getApprovedVisitors(experiment);

  const rows: [string, MdEntryValue][] = [
    metadataEntry(
      'status_proposal',
      'UOS Proposal Status',
      proposal.status.name
    ),
    metadataEntry(
      'status_experiment',
      'UOS Experiment Status',
      experiment.status
    ),
    metadataEntry('pi_firstname', 'PI First Name', proposer.firstname),
    metadataEntry('pi_lastname', 'PI Last Name', proposer.lastname),
    metadataEntry('pi_email', 'PI Email', proposer.email),
    metadataEntry('pi_orcid', 'PI ORCID', proposer.oidcSub),
    metadataEntry('pi_affiliation', 'PI Affiliation', proposer.institution),
    metadataEntry('instrument_name', 'Instrument Name', instrument.name),
    metadataEntry(
      'local_contact_firstname',
      'Local contact name',
      localContact?.firstname || null
    ),
    metadataEntry(
      'local_contact_lastname',
      'Local contact surname',
      localContact?.lastname || null
    ),
    metadataEntry(
      'local_contact_email',
      'Local contact email',
      localContact?.email || null
    ),
    metadataEntry(
      'local_contact_orcid',
      'Local contact ORCID',
      localContact?.oidcSub || null
    ),
    metadataEntry(
      'local_contact_affiliation',
      'Local contact affiliation',
      localContact?.institution || null
    ),
    metadataEntry('number_of_visitors', 'Number of Visitors', visitors.length),
  ];

  visitors.forEach((visitor, index) => {
    const i = index + 1;
    rows.push(
      metadataEntry(
        `visitor_${i}_firstname`,
        `Visitor ${i} First Name`,
        visitor.firstname
      ),
      metadataEntry(
        `visitor_${i}_lastname`,
        `Visitor ${i} Last Name`,
        visitor.lastname
      ),
      metadataEntry(`visitor_${i}_email`, `Visitor ${i} Email`, visitor.email),
      metadataEntry(
        `visitor_${i}_orcid`,
        `Visitor ${i} ORCID`,
        visitor.oidcSub
      ),
      metadataEntry(
        `visitor_${i}_affiliation`,
        `Visitor ${i} Affiliation`,
        visitor.institution
      )
    );
  });

  return Object.fromEntries(rows);
};

export const getCreateScicatExperimentDto = (
  experiment: UOExperimentDto,
  instrumentIds: string[]
): CreateScicatProposalDto => {
  const { proposal, experimentId } = experiment;
  const { proposer } = proposal;

  return {
    type: 'Experiment',
    proposalId: experimentId,
    parentProposalId: proposal.proposalId,
    title: `${proposal.title} - ${experimentId}`,
    abstract: `Experiment ${experimentId}\n${proposal.abstract}`,
    firstname: proposer.firstname,
    lastname: proposer.lastname,
    email: proposer.email,
    pi_firstname: proposer.firstname,
    pi_lastname: proposer.lastname,
    pi_email: proposer.email,
    instrumentIds,
    ownerGroup: scicatApi.serviceUsername || '',
    accessGroups: [proposal.proposalId],
    startTime: new Date(experiment.startsAt),
    endTime: new Date(experiment.endsAt),
    MeasurementPeriodList: [],
    metadata: buildMetadata(experiment),
    keywords: newExperimentKeywords(),
  };
};

export const getUpdateScicatExperimentDto = (
  experiment: UOExperimentDto,
  instrumentIds: string[]
): UpdateScicatProposalDto => {
  const { proposal, experimentId } = experiment;
  const { proposer } = proposal;

  return {
    type: 'Experiment',
    parentProposalId: proposal.proposalId,
    title: `${proposal.title} - ${experimentId}`,
    abstract: `Experiment ${experimentId}\n${proposal.abstract}`,
    firstname: proposer.firstname,
    lastname: proposer.lastname,
    email: proposer.email,
    pi_firstname: proposer.firstname,
    pi_lastname: proposer.lastname,
    pi_email: proposer.email,
    instrumentIds,
    ownerGroup: scicatApi.serviceUsername,
    accessGroups: [proposal.proposalId],
    startTime: new Date(experiment.startsAt),
    endTime: new Date(experiment.endsAt),
    MeasurementPeriodList: [],
    metadata: buildMetadata(experiment),
  };
};

// ──────────────────────────────────────────────────────────────────────────────
// ── Sample ────────────────────────────────────────────────────────────────────
// ──────────────────────────────────────────────────────────────────────────────

const buildSampleHash = (dto: CreateScicatSampleDto): string => {
  const hashableData = {
    accessGroups: dto.accessGroups,
    sampleName: dto.sampleName,
    isPublished: dto.isPublished,
    ownerGroup: dto.ownerGroup,
    proposalId: dto.proposalId,
    sampleCharacteristics: dto.sampleCharacteristics,
  };

  return createHash('md5').update(JSON.stringify(hashableData)).digest('hex');
};

// Questionary fields with this natural key prefix are stored in SciCat but marked
// as not scientific metadata, so consumers such as NICOS can leave them out
const NON_SCIENTIFIC_METADATA_PREFIX = 'skip_metadata';

const isScientificMetadataField = (field: UOSampleQuestionaryField): boolean =>
  !field.question.naturalKey?.startsWith(NON_SCIENTIFIC_METADATA_PREFIX);

const buildSampleCharacteristics = (
  sample: UOExperimentSafetySample,
  experiment: UOExperimentDto
): Record<string, MdEntryValue> => {
  const sampleLookup = `${experiment.experimentId}-${sample.sampleId}`;
  const fields = sample.questionary.steps.flatMap((step) => step.fields);

  const rows: [string, MdEntryValue][] = [
    metadataEntry('uos_sample_id', 'UOS Sample ID', sample.sampleId, false),
    metadataEntry(
      'uos_sample_lookup',
      'UOS Sample Lookup',
      sampleLookup,
      false
    ),
    metadataEntry(
      'questionary_length',
      'Number of questions in Questionary',
      fields.length,
      false
    ),
  ];

  fields.forEach((field) => {
    const answer = getAnswerAsText(field);
    if (answer === null) {
      return;
    }
    rows.push(
      metadataEntry(
        field.question.id,
        field.question.question,
        answer.value,
        isScientificMetadataField(field),
        answer.unit
      )
    );
  });

  return Object.fromEntries(rows);
};

export const getCreateScicatSampleClassDto = (
  sample: UOExperimentSafetySample,
  experiment: UOExperimentDto
): CreateScicatSampleDto => {
  const sampleCharacteristics = buildSampleCharacteristics(sample, experiment);
  const dto: CreateScicatSampleDto = {
    ownerGroup: scicatApi.serviceUsername || '',
    type: 'Sample Class',
    accessGroups: [experiment.proposal.proposalId],
    proposalId: experiment.experimentId,
    sampleName: sample.sample.title,
    isPublished: false,
    sampleCharacteristics,
  };
  sampleCharacteristics['sample_hash'] = {
    human_name: 'Sample Hash',
    value: buildSampleHash(dto),
    is_scientific_metadata: false,
  };

  return dto;
};

// Answers are stored under their question id, so which ones have a skip_metadata
// natural key is only known from the User Office sample
const getNonScientificAnswerKeys = (
  sample: UOExperimentSafetySample
): Set<string> =>
  new Set(
    sample.questionary.steps
      .flatMap((step) => step.fields)
      .filter((field) => !isScientificMetadataField(field))
      .map((field) => field.question.id)
  );

// A Sample Instance is the physical sample made from a Sample Class: it starts as
// a copy of the class, without its skip_metadata answers, and points back to it
// through parentSampleId
export const getCreateScicatSampleInstanceDto = (
  sampleClass: ScicatSample,
  sample: UOExperimentSafetySample
): CreateScicatSampleDto => {
  const skippedKeys = getNonScientificAnswerKeys(sample);

  return {
    ownerGroup: sampleClass.ownerGroup,
    type: 'Sample Instance',
    parentSampleId: sampleClass.sampleId,
    accessGroups: sampleClass.accessGroups,
    proposalId: sampleClass.proposalId,
    sampleName: sampleClass.sampleName,
    isPublished: sampleClass.isPublished,
    sampleCharacteristics: structuredClone(
      Object.fromEntries(
        Object.entries(sampleClass.sampleCharacteristics ?? {}).filter(
          ([key]) => !skippedKeys.has(key)
        )
      )
    ),
  };
};

// Builds the update sent to SciCat for a Sample Class
export const getUpdateScicatSampleDto = (
  sample: UOExperimentSafetySample,
  experiment: UOExperimentDto
): UpdateScicatSampleDto => {
  const sampleCharacteristics = buildSampleCharacteristics(sample, experiment);
  const dto = {
    ownerGroup: scicatApi.serviceUsername || '',
    type: 'Sample Class' as const,
    accessGroups: [experiment.proposal.proposalId],
    proposalId: experiment.experimentId,
    sampleName: sample.sample.title,
    isPublished: false,
    sampleCharacteristics,
  };
  dto.sampleCharacteristics['sample_hash'] = {
    human_name: 'Sample Hash',
    value: buildSampleHash(dto),
    is_scientific_metadata: false,
  };

  return dto;
};
