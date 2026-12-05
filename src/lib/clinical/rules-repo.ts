/**
 * Clinical rule lifecycle (draft → approved → retired) for the SQLite demo.
 * Enforced in code (SQLite has no RLS): only active clinical administrators may write,
 * the approver must differ from the author, approved versions are immutable,
 * and every action is recorded in ClinicalRuleEvent.
 * There is deliberately no UI for this yet.
 */
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db/client";
import { canManageClinicalRules } from "./engine";
import { clinicalRuleSchema } from "./types";

export interface RuleActor {
  userId: string;
  fullName: string;
  role: string;
  isActive: boolean;
}

export class RuleError extends Error {
  constructor(public code: "FORBIDDEN" | "INVALID" | "NOT_FOUND" | "STATE", message: string) {
    super(message);
    this.name = "RuleError";
  }
}

export interface DraftRuleInput {
  rule_id: string;
  version: number;
  analyte_code: string;
  test_names: string[];
  units: string[];
  age_min_years: number | null;
  age_max_years: number | null;
  sex: "female" | "male" | null;
  critical_low: number | null;
  critical_high: number | null;
  urgent_low: number | null;
  urgent_high: number | null;
  escalation_instruction: string | null;
  source: string;
  effective_from: string;
  effective_to: string | null;
}

function guard(actor: RuleActor) {
  if (!canManageClinicalRules({ role: actor.role, is_active: actor.isActive })) {
    throw new RuleError("FORBIDDEN", "Only active clinical administrators can manage clinical rules.");
  }
}

const json = (v: unknown) => v as Prisma.InputJsonValue;

async function event(tx: Prisma.TransactionClient, ruleId: string, version: number, action: string, actorId: string) {
  const snapshot = await tx.clinicalRule.findUnique({ where: { ruleId_version: { ruleId, version } } });
  await tx.clinicalRuleEvent.create({ data: { ruleId, version, action, actorId, snapshot: json(snapshot) } });
}

export async function createDraftRule(prisma: Db, actor: RuleActor, input: DraftRuleInput) {
  guard(actor);
  // Validate exactly as the engine will (status forced to draft).
  const check = clinicalRuleSchema.safeParse({ ...input, status: "draft", approved_by_name: null, approved_at: null });
  if (!check.success) throw new RuleError("INVALID", check.error.issues.map((i) => i.message).join(" "));
  return prisma.$transaction(async (tx) => {
    await tx.clinicalRule.create({
      data: {
        ruleId: input.rule_id,
        version: input.version,
        analyteCode: input.analyte_code,
        testNames: json(input.test_names),
        units: json(input.units),
        ageMinYears: input.age_min_years,
        ageMaxYears: input.age_max_years,
        sex: input.sex,
        criticalLow: input.critical_low,
        criticalHigh: input.critical_high,
        urgentLow: input.urgent_low,
        urgentHigh: input.urgent_high,
        escalationInstruction: input.escalation_instruction,
        source: input.source,
        status: "draft",
        effectiveFrom: input.effective_from,
        effectiveTo: input.effective_to,
        createdById: actor.userId,
      },
    });
    await event(tx, input.rule_id, input.version, "created", actor.userId);
  });
}

export async function approveRule(prisma: Db, actor: RuleActor, ruleId: string, version: number) {
  guard(actor);
  return prisma.$transaction(async (tx) => {
    const r = await tx.clinicalRule.findUnique({ where: { ruleId_version: { ruleId, version } } });
    if (!r) throw new RuleError("NOT_FOUND", "Rule not found.");
    if (r.status !== "draft") throw new RuleError("STATE", "Only draft rules can be approved; approved versions are immutable.");
    if (r.createdById === actor.userId) throw new RuleError("FORBIDDEN", "A rule must be approved by a different clinical administrator than its author.");
    await tx.clinicalRule.update({
      where: { ruleId_version: { ruleId, version }, status: "draft" },
      data: { status: "approved", approvedById: actor.userId, approvedByName: actor.fullName, approvedAt: new Date() },
    });
    await event(tx, ruleId, version, "approved", actor.userId);
  });
}

export async function retireRule(prisma: Db, actor: RuleActor, ruleId: string, version: number) {
  guard(actor);
  return prisma.$transaction(async (tx) => {
    const r = await tx.clinicalRule.findUnique({ where: { ruleId_version: { ruleId, version } } });
    if (!r) throw new RuleError("NOT_FOUND", "Rule not found.");
    if (r.status === "retired") throw new RuleError("STATE", "Rule is already retired.");
    await tx.clinicalRule.update({ where: { ruleId_version: { ruleId, version } }, data: { status: "retired", retiredById: actor.userId, retiredAt: new Date() } });
    await event(tx, ruleId, version, "retired", actor.userId);
  });
}
