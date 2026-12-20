/** What has really happened since an accident was detected, for the control room's timeline. Kept in this server's memory. */
export type ResponseStep = "lambda" | "authority" | "driver" | "safeStop" | "patrol" | "cleared";
export interface LoggedStep {
  step: ResponseStep;
  ok: boolean;
  at: number;
}

// on globalThis, because each route can load its own copy of this module
const store = globalThis as unknown as { __sygnalSteps?: Map<string, LoggedStep[]> };
const log: Map<string, LoggedStep[]> = (store.__sygnalSteps ??= new Map());

export function logStep(alertId: string, step: ResponseStep, ok = true) {
  const steps = (log.get(alertId) ?? []).filter((s) => s.step !== step);
  log.set(alertId, [...steps, { step, ok, at: Date.now() }]);
  if (log.size > 50) log.delete(log.keys().next().value!);
}

export const stepsFor = (alertId: string): LoggedStep[] => log.get(alertId) ?? [];
