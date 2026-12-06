import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ontology = JSON.parse(
  readFileSync(resolve(process.cwd(), "contracts/ontology/ontology.json"), "utf8"),
);
const operationIndex = JSON.parse(
  readFileSync(resolve(process.cwd(), "contracts/ontology/operations/index.json"), "utf8"),
);

describe("Sage One Accounting API ontology", () => {
  it("defines core accounting terms and evidence status", () => {
    const concepts = new Map(
      ontology.classes
        .filter((item: { kind: string }) => item.kind === "accountingConcept")
        .map((item: { id: string }) => [item.id, item]),
    );
    for (const id of [
      "acct:account",
      "acct:journal-entry",
      "acct:posting",
      "acct:debit",
      "acct:credit",
      "acct:money-amount",
      "acct:currency",
      "acct:tax",
      "acct:customer",
      "acct:supplier",
      "acct:asset",
      "acct:liability",
      "acct:equity",
      "acct:revenue",
      "acct:expense",
      "acct:balance",
    ]) {
      expect(concepts.has(id), `Missing concept ${id}`).toBe(true);
      expect((concepts.get(id) as { definition: string }).definition.trim().length).toBeGreaterThan(
        20,
      );
    }
  });

  it("does not conflate party roles or debit/credit with increase/decrease", () => {
    expect(ontology.axioms.some((axiom: { id: string }) => axiom.id === "AX-007")).toBe(true);
    expect(ontology.axioms.some((axiom: { id: string }) => axiom.id === "AX-008")).toBe(true);
    expect(
      ontology.conceptRelations.some(
        (relation: { subject: string; predicate: string }) =>
          relation.subject === "acct:customer" && relation.predicate === "rel:role-of",
      ),
    ).toBe(true);
    expect(
      ontology.conceptRelations.some(
        (relation: { subject: string; predicate: string }) =>
          relation.subject === "acct:supplier" && relation.predicate === "rel:role-of",
      ),
    ).toBe(true);
  });

  it("preserves explicit source and structural completeness counts", () => {
    expect(ontology.statistics.serviceCount).toBe(162);
    expect(ontology.statistics.modelCount).toBe(226);
    expect(ontology.statistics.enumCount).toBe(23);
    expect(ontology.statistics.propertyCount).toBe(2711);
    expect(ontology.statistics.duplicatePropertyNameCount).toBe(1);
    expect(ontology.duplicatePropertyNames).toContainEqual({
      model: "sage:model/AccountantNoteRequestModel",
      property: "Status",
      occurrences: [3, 8],
      indexBase: 0,
      reason: "duplicate declaration in captured source model; preserved in source order",
    });
    expect(ontology.statistics.operationCount).toBe(622);
    expect(ontology.statistics.schemaModelCount).toBe(125);
    expect(operationIndex.operationCount).toBe(622);
    expect(operationIndex.operations).toHaveLength(622);
    expect(operationIndex.unresolvedOperationReferences).toHaveLength(3);
    expect(
      operationIndex.operations.filter(
        (operation: { definitionStatus: string }) =>
          operation.definitionStatus === "structurally-defined",
      ),
    ).toHaveLength(45);
    expect(
      ontology.classes.filter(
        (item: { kind: string; definitionStatus: string }) =>
          item.kind === "apiService" && item.definitionStatus === "structurally-defined",
      ),
    ).toHaveLength(20);
    expect(
      operationIndex.resourceTerms.filter(
        (item: { definitionStatus: string }) => item.definitionStatus === "name-only",
      ),
    ).toHaveLength(0);
    expect(operationIndex.serviceOperationEdges).toHaveLength(622);
    expect(operationIndex.resourceOperationEdges).toHaveLength(622);
    expect(
      ontology.sources.every((source: { artifact: string }) => source.artifact.length > 0),
    ).toBe(true);
  });

  it("keeps unresolved model references visible rather than fabricating targets", () => {
    expect(ontology.statistics.unresolvedModelReferenceCount).toBe(
      ontology.unresolvedModelReferences.length,
    );
    expect(
      ontology.unresolvedModelReferences.map((item: { name: string }) => item.name).sort(),
    ).toEqual([
      "BankAccountTransactionListingDetail",
      "HttpContent",
      "HttpMethod",
      "TransactionListingDetail",
    ]);
    for (const unresolved of ontology.unresolvedModelReferences) {
      expect(unresolved.reason.trim().length).toBeGreaterThan(20);
    }
  });
});
