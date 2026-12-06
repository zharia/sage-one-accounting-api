import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const ontology = JSON.parse(readFileSync(resolve(root, "contracts/ontology/ontology.json"), "utf8"));
const resources = JSON.parse(readFileSync(resolve(root, "contracts/sage-api/snapshots/resource-models.json"), "utf8"));
const extensions = JSON.parse(readFileSync(resolve(root, "contracts/sage-api/snapshots/model-extensions.json"), "utf8"));
const catalogue = JSON.parse(readFileSync(resolve(root, "contracts/sage-api/endpoint-catalogue.json"), "utf8"));

const unique = (values, label) => {
  assert.equal(new Set(values).size, values.length, `Duplicate ${label}`);
};
const classes = ontology.classes;
const classIds = new Set(classes.map((item) => item.id));
const byId = new Map(classes.map((item) => [item.id, item]));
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
assert.equal(ontology.statistics.propertyCount, modelClasses.reduce((total, model) => total + model.properties.length, 0));
assert.equal(ontology.statistics.serviceCount, serviceClasses.length);
assert.equal(ontology.statistics.modelCount, modelClasses.length);
assert.equal(ontology.statistics.enumCount, enumClasses.length);
assert.equal(ontology.statistics.conceptCount, conceptClasses.length);

const modelNames = new Set(modelClasses.map((model) => model.label));
const enumNames = new Set(enumClasses.map((item) => item.id.slice("sage:enum/".length)));
const unresolvedByKey = new Set(ontology.unresolvedModelReferences.map((item) => `${item.source}|${item.property}|${item.name}`));
const modelEdgeByKey = new Set(ontology.modelReferenceEdges.map((item) => `${item.source}|${item.property}|${item.target}`));
const enumEdgeByKey = new Set(ontology.enumReferenceEdges.map((item) => `${item.source}|${item.property}|${item.target}`));
let observedModelRefs = 0;
let observedEnumRefs = 0;
let observedUnresolvedRefs = 0;
for (const model of modelClasses) {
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
console.log(`Ontology valid: ${serviceClasses.length} services, ${modelClasses.length} models, ${enumClasses.length} enums, ${ontology.statistics.propertyCount} properties, ${conceptClasses.length} concepts; ${observedUnresolvedRefs} references explicitly unresolved.`);
