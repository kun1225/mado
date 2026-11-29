export type FlagName = 'authGoogle' | 'authEmailPassword' | 'sync';

export type FlagDefinition = {
  env: `VITE_FLAG_${string}`;
  default: boolean;
};
