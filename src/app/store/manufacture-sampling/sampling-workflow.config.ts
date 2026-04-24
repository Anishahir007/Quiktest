export type SamplingWorkflowRole = 'designer' | 'designer_master' | 'production_master';

export interface SamplingFlowStep {
  no: number;
  title: string;
  owner: string;
}

export const SAMPLING_FLOW_STEPS: SamplingFlowStep[] = [
  { no: 1, title: 'Market Research / Trend Analysis', owner: 'Designer' },
  { no: 2, title: 'Concept Planning', owner: 'Designer' },
  { no: 3, title: 'Design Sketching', owner: 'Designer' },
  { no: 4, title: 'Design Code Allocation', owner: 'Designer' },
  { no: 5, title: 'Fabric & Trim Selection', owner: 'Designer' },
  { no: 6, title: 'Sample Fabric & Trim Order', owner: 'Designer Master' },
  { no: 7, title: 'Sample Development Planning', owner: 'Designer Master' },
  { no: 8, title: 'Pattern Making', owner: 'Designer Master' },
  { no: 9, title: 'Embroidery Sketch', owner: 'Designer Master' },
  { no: 10, title: 'Mock', owner: 'Designer Master' },
  { no: 11, title: 'Mock & Design Approval', owner: 'Designer Master' },
  { no: 12, title: 'Mock Punch', owner: 'Designer Master' },
  { no: 13, title: 'Embroidery Punching', owner: 'Designer Master' },
  { no: 14, title: 'Sample Cutting', owner: 'Production Master' },
  { no: 15, title: 'Sample Stitching', owner: 'Production Master' },
  { no: 16, title: 'Sample Checking', owner: 'Production Master' },
  { no: 17, title: 'Corrections / Modifications', owner: 'Production Master' },
  { no: 18, title: 'Costing Preparation', owner: 'Production Master' },
  { no: 19, title: 'Final Sample Approval', owner: 'Production Master' },
  { no: 20, title: 'Final Quantity & Production End Date', owner: 'Production Master' },
];

export function getStepTitle(stepNo: number): string {
  return SAMPLING_FLOW_STEPS.find((x) => x.no === stepNo)?.title || `Step ${stepNo}`;
}
