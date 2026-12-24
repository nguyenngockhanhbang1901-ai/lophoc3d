import { readKept, writeKept } from "@/lib/kept/kept.server";
import { alertRuleSchema, DEFAULT_ALERT, type AlertRule } from "./forecast";

const file = (owner: string) => `${owner}/alerts.json`;
/** When a student is warned about a low average: one rule for all the teacher's classes. */
export async function alertRule(owner: string): Promise<AlertRule> {
  const r = alertRuleSchema.safeParse(await readKept(file(owner)).catch(() => null));
  return r.success ? r.data : DEFAULT_ALERT;
}
export const saveAlertRule = (owner: string, rule: AlertRule) => writeKept(file(owner), rule);
