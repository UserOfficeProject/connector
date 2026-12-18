export interface MdEntryValue {
  human_name?: string;
  value: string | number | boolean | null | undefined;
  is_scientific_metadata?: boolean;
}

export interface MdEntry {
  [key: string]: MdEntryValue;
}

export type CreateScicatProposalDto = {
  ownerGroup: string;
  accessGroups: string[];
  proposalId: string;
  parentProposalId?: string;
  pi_email: string;
  pi_firstname: string;
  pi_lastname: string;
  email: string;
  type: 'Proposal' | 'Experiment';
  firstname: string;
  lastname: string;
  title: string;
  abstract: string;
  startTime?: Date;
  endTime?: Date;
  instrumentIds: string[];
  MeasurementPeriodList: any[];
  metadata?: Record<string, unknown>;
  keywords?: string[];
};

export type UpdateScicatProposalDto = {
  ownerGroup?: string;
  accessGroups?: string[];
  parentProposalId?: string;
  pi_email?: string;
  pi_firstname?: string;
  pi_lastname?: string;
  email: string;
  firstname?: string;
  lastname?: string;
  type: 'Proposal' | 'Experiment';
  title: string;
  abstract?: string;
  startTime?: Date;
  endTime?: Date;
  instrumentIds: string[];
  MeasurementPeriodList?: any[];
  metadata?: Record<string, unknown>;
};

export type ScicatSampleType = 'Sample Class' | 'Sample Instance';

export type CreateScicatSampleDto = {
  type?: ScicatSampleType;
  parentSampleId?: string;
  proposalId: string;
  sampleName: string;
  ownerGroup: string;
  accessGroups?: string[];
  isPublished?: boolean;
  sampleCharacteristics?: Record<string, any>;
};

export type ScicatSample = CreateScicatSampleDto & {
  sampleId: string;
  // Set by SciCat to the user who created or last changed the sample
  updatedBy?: string;
};

export type UpdateScicatSampleDto = {
  sampleId?: string;
  type?: ScicatSampleType;
  parentSampleId?: string;
  sampleName?: string;
  proposalId?: string;
  ownerGroup?: string;
  accessGroups?: string[];
  isPublished?: boolean;
  sampleCharacteristics?: Record<string, any>;
};
