import { UOProposalDto, UOUser } from './uoProposal.type';

// TODO: `UOQuestionOption`, `question.dataType` and `config` below are only used by
// scicatProposal/utils/answerAsText.ts. Remove them once the connector uses
// Answer.valueAsText (https://github.com/UserOfficeProject/user-office-core/pull/2074).
export interface UOQuestionOption {
  id: number | string;
  name: string;
}

export interface UOSampleQuestionaryField {
  question: {
    id: string;
    question: string;
    naturalKey: string;
    dataType: string;
  };
  config?: {
    instruments?: UOQuestionOption[];
    techniques?: UOQuestionOption[];
  } | null;
  value: unknown;
}

export interface UOExperimentSafetySample {
  sampleId: number;
  questionary: {
    steps: {
      fields: UOSampleQuestionaryField[];
    }[];
  };
  sample: {
    id: number;
    title: string;
  };
}
export interface UOExperimentDto {
  experimentId: string;
  startsAt: string;
  status: string;
  endsAt: string;
  instrument: {
    id: number;
    name: string;
    shortCode: string;
  };
  proposal: Pick<
    UOProposalDto,
    'proposalId' | 'title' | 'abstract' | 'status' | 'proposer'
  >;
  localContact?: UOUser | null;
  visit?: {
    registrations: {
      status: string;
      user: UOUser | null;
    }[];
  } | null;
  experimentSafety?: {
    samples: UOExperimentSafetySample[];
  } | null;
}
