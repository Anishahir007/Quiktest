/**
 * Standard tailoring/boutique measurement options.
 * Used in Boutique POS for custom orders.
 */
export const BOUTIQUE_MEASUREMENT_OPTIONS: string[] = [
  'Shoulder',
  'Chest / Bust',
  'Waist',
  'Hip',
  'Length',
  'Sleeve Length',
  'Neck',
  'Armhole',
  'Front Length',
  'Back Length',
  'Inseam',
  'Outseam',
  'Thigh',
  'Knee',
  'Ankle',
  'Wrist',
  'Bicep',
  'Forearm',
  'Custom 1',
  'Custom 2',
  'Custom 3',
];

/** When selected in dropdown, show input below for typing custom measurement name */
export const BOUTIQUE_MEASUREMENT_CUSTOM_OPTION = 'Custom (type below)';

export const BOUTIQUE_ORDER_STATUSES = ['Pending', 'In Progress', 'Ready', 'Delivered', 'Cancelled'] as const;
export type BoutiqueOrderStatus = (typeof BOUTIQUE_ORDER_STATUSES)[number];
