import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

type Property = {
  name: string;
  type: string;
  modelRef: string | null;
  isCollection: boolean;
  required: boolean;
  readOnly: boolean;
  nullable: boolean;
  annotations: string[];
  description: string;
};
type EnumValue = { name: string; value: string | number; description: string };
type OntologyClass = {
  id: string;
  label: string;
  kind: string;
  definition: string;
  definitionStatus: string;
  properties?: Property[];
  values?: EnumValue[];
  requiresAuthentication?: boolean;
  operationCount?: number;
};
type Relation = { id: string; label: string; domain: string[]; range: string[]; definition: string };
type ConceptRelation = { subject: string; predicate: string; object: string; evidence: string };
type SourceProperty = Omit<Property, "modelRef"> & { modelRef?: string | null };
type Service = { serviceId: string; serviceTitle: string; description: string; requiresAuthentication: boolean; operationCount: number };
type OntologyDocument = {
  ontologyId: string;
  ontologyVersion: string;
  sourcePolicy: string;
  definitionStatus: string[];
  classes: OntologyClass[];
  relations: Relation[];
  conceptRelations: ConceptRelation[];
  serviceModelAssociations: { serviceClass: string; modelClass: string }[];
  modelReferenceEdges: { source: string; property: string; target: string }[];
  enumReferenceEdges: { source: string; property: string; target: string }[];
  unresolvedModelReferences: { source: string; property: string; name: string; reason: string }[];
  axioms: { id: string; statement: string; verification: string }[];
  statistics: { serviceCount: number; modelCount: number; enumCount: number; propertyCount: number; conceptCount: number; unresolvedModelReferenceCount: number };
};

const root = process.cwd();
const ontology = JSON.parse(readFileSync(resolve(root, "contracts/ontology/ontology.json"), "utf8")) as OntologyDocument;
const resources = JSON.parse(readFileSync(resolve(root, "contracts/sage-api/snapshots/resource-models.json"), "utf8")) as Record<string, SourceProperty[]>;
const extensions = JSON.parse(readFileSync(resolve(root, "contracts/sage-api/snapshots/model-extensions.json"), "utf8")) as { models: Record<string, SourceProperty[]>; enums: Record<string, { values: EnumValue[] }> };
const catalogue = JSON.parse(readFileSync(resolve(root, "contracts/sage-api/endpoint-catalogue.json"), "utf8")) as { totalServices: number; services: Service[] };

const unique = (values: string[], label: string): void => {
  assert.equal(new Set(values).size, values.length, `Duplicate ${label}`);
};
const classes = ontology.classes;
const classIds = new Set(classes.map((item) => item.id));
const byId = new Map<string, OntologyClass>(classes.map((item): [string, OntologyClass] => [item.id, item]));
unique(classes.map((item) => item.id), "class id");
unique(ontology.relations.map((item) => item.id), "relation id");
assert.ok(ontology.ontologyId && ontology.ontologyVersion && ontology.sourcePolicy);
assert.ok(classes.length > 0);
for (const item of classes) {
  assert.ok(item.label.trim(), `Empty label: ${item.id}`);
  assert.ok(item.definition.trim(), `Empty definition: ${item.id}`);
  assert.ok(ontology.definitionStatus.includes(item.definitionStatus), `Unknown evidence status: ${item.id}`);
}
for (const relation of ontology.relations) {
  for (const kind of [...relation.domain, ...relation.range]) {
    assert.ok(["accountingConcept", "apiService", "resourceModel", "enumeration", "property", "sage:resourceModel", "sage:enum"].includes(kind), `Invalid relation kind ${kind} in ${relation.id}`);
  }
}
const modelClasses = classes.filter((item) => item.kind === "resourceModel");
const enumClasses = classes.filter((item) => item.kind === "enumeration");
const serviceClasses = classes.filter((item) => item.kind === "apiService");
const conceptClasses = classes.filter((item) => item.kind === "accountingConcept");
assert.equal(serviceClasses.length, catalogue.totalServices);
assert.equal(modelClasses.length, Object.keys(resources).length + Object.keys(extensions.models).filter((name) => !(name in resources)).length);
assert.equal(enumClasses.length, Object.keys(extensions.enums).length);
assert.equal(ontology.statistics.propertyCount, modelClasses.reduce((total, model) => total + (model.properties?.length ?? 0), 0);
assert.equal(ontology.statistics.serviceCount, serviceClasses.length);
assert.equal(ontology.statistics.modelCount, modelClasses.length);
assert.equal(ontology.statistics.enumCount, enumClasses.length);
assert.equal(ontology.statistics.conceptCount, conceptClasses.length);

const expectedModels: Record<string, SourceProperty[]> = { ...resources, ...extensions.models };
for (const [name, rawProperties] of Object.entries(expectedModels)) {
  const model = byId.get(`sage:model/${name}`);
  assert.ok(model, `Missing source model class: ${name}`);
  assert.ok(model.properties, `Model has no property list: ${name}`);
  const expectedProperties = rawProperties.map((property) => ({
    name: property.name,
    type: property.type,
    modelRef: property.modelRef ?? null,
    isCollection: property.isCollection,
    required: property.required,
    readOnly: property.readOnly,
    nullable: property.nullable,
    annotations: property.annotations ?? [],
    description: property.description ?? "",
  }));
  assert.deepEqual(model.properties, expectedProperties, `Source property drift: ${name}`);
}
for (const [name, rawEnum] of Object.entries(extensions.enums)) {
  const item = byId.get(`sage:enum/${name}`);
  assert.ok(item, `Missing source enumeration: ${name}`);
  assert.ok(item.values, `Enumeration has no values: ${name}`);
  assert.deepEqual(item.values, rawEnum.values.map((value) => ({
    name: value.name,
    value: value.value,
    description: value.description ?? "",
  })), `Source enum drift: ${name}`);
}
for (const service of catalogue.services) {
  const item = byId.get(`sage:service/${service.serviceId}`);
  assert.ok(item, `Missing source service: ${service.serviceId}`);
  assert.equal(item.label, service.serviceTitle);
  assert.equal(item.requiresAuthentication, service.requiresAuthentication);
  assert.equal(item.operationCount, service.operationCount);
  assert.equal(item.definition, service.description || `Sage API service ${service.serviceId}; no further service definition was present in the endpoint catalogue.`);
}

const modelNames = new Set(modelClasses.map((model) => model.label));
const enumNames = new Set(enumClasses.map((item) => item.id.slice("sage:enum/".length)));
const unresolvedByKey = new Set(ontology.unresolvedModelReferences.map((item) => `${item.source}|${item.property}|${item.name}`));
const modelEdgeByKey = new Set(ontology.modelReferenceEdges.map((item) => `${item.source}|${item.property}|${item.target}`));
const enumEdgeByKey = new Set(ontology.enumReferenceEdges.map((item) => `${item.source}|${item.property}|${item.target}`));
let observedModelRefs = 0;
let observedEnumRefs = 0;
let observedUnresolvedRefs = 0;
for (const model of modelClasses) {
  assert.ok(model.properties, `Model has no property list: ${model.id}`);
  unique(model.properties.map((property) => property.name), `property name in ${model.id}`);
  for (const property of model.properties) {
    assert.equal(typeof property.isCollection, "boolean");
    assert.equal(typeof property.required, "boolean");
    assert.equal(typeof property.readOnly, "boolean");
    assert.equal(typeof property.nullable, "boolean");
    if (!property.modelRef) continue;
    if (modelNames.has(property.modelRef)) {
      observedModelRefs++;
      assert.ok(modelEdgeByKey.has(`${model.id}|${property.name}|sage:model/${property.modelRef}`), `Missing model edge: ${model.id}.${property.name}`);
    } else if (enumNames.has(property.modelRef)) {
      observedEnumRefs++;
      assert.ok(enumEdgeByKey.has(`${model.id}|${property.name}|sage:enum/${property.modelRef}`), `Missing enum edge: ${model.id}.${property.name}`);
    } else {
      observedUnresolvedRefs++;
      assert.ok(unresolvedByKey.has(`${model.id}|${property.name}|${property.modelRef}`), `Unreported unresolved modelRef: ${model.id}.${property.name}`);
    }
  }
}
assert.equal(observedModelRefs, ontology.modelReferenceEdges.length, "Extraneous model reference edge");
assert.equal(observedEnumRefs, ontology.enumReferenceEdges.length, "Extraneous enum reference edge");
assert.equal(observedUnresolvedRefs, ontology.unresolvedModelReferences.length, "Extraneous unresolved reference");
for (const edge of [...ontology.modelReferenceEdges, ...ontology.enumReferenceEdges]) {
  assert.ok(classIds.has(edge.source), `Unknown edge source: ${edge.source}`);
  assert.ok(classIds.has(edge.target), `Unknown edge target: ${edge.target}`);
}
for (const edge of ontology.conceptRelations) {
  assert.ok(classIds.has(edge.subject), `Unknown concept relation subject: ${edge.subject}`);
  assert.ok(classIds.has(edge.object), `Unknown concept relation object: ${edge.object}`);
  assert.ok(ontology.relations.some((relation) => relation.id === edge.predicate), `Unknown predicate: ${edge.predicate}`);
  assert.equal(edge.evidence, "ontology-defined");
}
for (const association of ontology.serviceModelAssociations) {
  assert.ok(classIds.has(association.serviceClass));
  assert.ok(classIds.has(association.modelClass));
}
assert.equal(ontology.statistics.unresolvedModelReferenceCount, observedUnresolvedRefs);

const axiomIds = new Set(ontology.axioms.map((axiom) => axiom.id));
for (const id of ["AX-001", "AX-002", "AX-003", "AX-004", "AX-005", "AX-006", "AX-007", "AX-008", "AX-009", "AX-010"]) {
  assert.ok(axiomIds.has(id), `Missing ontology axiom: ${id}`);
}
const conceptById = new Map<string, OntologyClass>(conceptClasses.map((concept): [string, OntologyClass] => [concept.id, concept]));
for (const id of ["acct:debit", "acct:credit"]) {
  assert.match(conceptById.get(id)?.definition ?? "", /not universally an increase/);
}
assert.match(conceptById.get("acct:money-amount")?.definition ?? "", /must not silently round/);
assert.ok(!ontology.conceptRelations.some((relation) => relation.predicate.includes("disjoint")), "Party roles must not be declared disjoint");
assert.match(ontology.relations.find((relation) => relation.id === "rel:references-model")?.definition ?? "", /structural reference only/);
assert.match(ontology.relations.find((relation) => relation.id === "rel:concept-representation")?.definition ?? "", /does not assert semantic equivalence/);
console.log(`Ontology valid: ${serviceClasses.length} services, ${modelClasses.length} models, ${enumClasses.length} enums, ${ontology.statistics.propertyCount} properties, ${conceptClasses.length} concepts; ${observedUnresolvedRefs} references explicitly unresolved.`);
