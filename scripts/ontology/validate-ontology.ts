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
  sourceDescription?: string;
  source?: {
    snapshot?: string;
    sourceUrl?: string;
    sourceKind?: string;
    operationId?: string;
    direction?: string;
  };
  properties?: Property[];
  values?: EnumValue[];
  requiresAuthentication?: boolean;
  operationCount?: number;
};
type Relation = {
  id: string;
  label: string;
  domain: string[];
  range: string[];
  definition: string;
};
type ConceptRelation = { subject: string; predicate: string; object: string; evidence: string };
type SourceProperty = Omit<Property, "modelRef"> & { modelRef?: string | null };
type Service = {
  serviceId: string;
  serviceTitle: string;
  description: string;
  requiresAuthentication: boolean;
  operationCount: number;
};
type EndpointSchema = {
  kind: string;
  modelName?: string | null;
  itemModelName?: string | null;
  fields: SourceProperty[];
  sampleJson?: string | null;
} | null;
type ApiParameter = {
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
type Endpoint = {
  id: string;
  service: string;
  resource: string;
  operation: string;
  method: string;
  route: string;
  queryParameters: ApiParameter[];
  pathParameters: ApiParameter[];
  requestContentType: string | null;
  requestSchema: EndpointSchema;
  responseContentType: string | null;
  responseSchema: EndpointSchema;
  authenticationRequired: boolean;
  pagingBehaviour: string;
  odataSupport: boolean;
  fileHandling: string;
  documentationUrl: string;
  summary: string;
  documentationCompleteness: string;
  implementationStatus: string;
  typeStatus: string;
  schemaStatus: string;
  unitTestStatus: string;
  contractTestStatus: string;
  documentationStatus: string;
};
type OperationContract = Omit<Endpoint, "requestSchema" | "responseSchema"> & {
  requestSchema: ReturnType<typeof normalizeSchema>;
  responseSchema: ReturnType<typeof normalizeSchema>;
};
type OperationSummary = {
  id: string;
  label: string;
  kind: string;
  definition: string;
  definitionStatus: string;
  service: string;
  resource: string;
  operation: string;
  method: string;
  route: string;
  summary: string;
  authenticationRequired: boolean;
  pagingBehaviour: string;
  odataSupport: boolean;
  documentationUrl: string;
  contractFile: string;
};
type OperationIndex = {
  operationCount: number;
  operations: OperationSummary[];
  serviceOperationEdges: { serviceClass: string; operationClass: string }[];
  resourceTerms: {
    id: string;
    label: string;
    kind: string;
    definition: string;
    definitionStatus: string;
    serviceId: string | null;
    modelClass: string | null;
  }[];
  resourceOperationEdges: { resourceClass: string; operationClass: string }[];
  resourceModelEdges: { resourceClass: string; modelClass: string }[];
  chunks: { file: string; from: number; to: number; count: number }[];
  schemaModels: { file: string; count: number; ids: string[] };
  operationModelReferenceEdges: { source: string; slot: string; target: string }[];
  operationEnumReferenceEdges: { source: string; slot: string; target: string }[];
  operationSchemaModelEdges: { source: string; slot: string; target: string }[];
  unresolvedOperationReferences: { source: string; slot: string; name: string; reason: string }[];
  operationReferenceStatistics: {
    modelReferenceCount: number;
    enumReferenceCount: number;
    schemaModelReferenceCount: number;
    unresolvedReferenceCount: number;
  };
};
type SchemaModel = {
  id: string;
  name: string;
  kind: string;
  category: "object-schema" | "primitive" | "media-type" | "framework-type";
  definition: string;
  definitionStatus: string;
  variants: { signature: string; properties: Property[] }[];
  sources: { operationId: string; direction: string }[];
};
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
  duplicatePropertyNames: {
    model: string;
    property: string;
    occurrences: number[];
    indexBase: number;
    reason: string;
  }[];
  operationCatalog: {
    index: string;
    count: number;
    schemaModelCount: number;
    operationReferenceStatistics: OperationIndex["operationReferenceStatistics"];
  };
  axioms: { id: string; statement: string; verification: string }[];
  statistics: {
    serviceCount: number;
    modelCount: number;
    enumCount: number;
    propertyCount: number;
    conceptCount: number;
    unresolvedModelReferenceCount: number;
    duplicatePropertyNameCount: number;
    operationCount: number;
    schemaModelCount: number;
    operationModelReferenceCount: number;
    operationEnumReferenceCount: number;
    operationSchemaModelReferenceCount: number;
    unresolvedOperationReferenceCount: number;
  };
};

const root = process.cwd();
const readJson = <T>(path: string): T => JSON.parse(readFileSync(resolve(root, path), "utf8")) as T;
const ontology = readJson<OntologyDocument>("contracts/ontology/ontology.json");
const resources = readJson<Record<string, SourceProperty[]>>(
  "contracts/sage-api/snapshots/resource-models.json",
);
const extensions = readJson<{
  models: Record<string, SourceProperty[]>;
  modelSources?: Record<
    string,
    { url: string; sourceKind?: string; operationId?: string; direction?: string }
  >;
  enums: Record<string, { values: EnumValue[] }>;
}>("contracts/sage-api/snapshots/model-extensions.json");
const catalogue = readJson<{
  totalServices: number;
  totalEndpoints: number;
  services: Service[];
  endpoints: Endpoint[];
}>("contracts/sage-api/endpoint-catalogue.json");
const operationIndex = readJson<OperationIndex>("contracts/ontology/operations/index.json");
const schemaModelDocument = readJson<{ models: SchemaModel[] }>(
  "contracts/ontology/operations/schema-models.json",
);

type ShapeSchema = {
  required: string[];
  properties: Record<string, unknown>;
};
type SchemaBranch = ShapeSchema & {
  properties: Record<string, { const?: string }>;
};

const ontologySchema = readJson<ShapeSchema>("contracts/ontology/ontology.schema.json");
const operationSchema = readJson<{
  oneOf: SchemaBranch[];
  $defs?: Record<string, ShapeSchema>;
}>("contracts/ontology/operation.schema.json");

const assertSchemaCoverage = (
  schema: ShapeSchema,
  document: Record<string, unknown>,
  label: string,
): void => {
  assert.deepEqual(
    Object.keys(schema.properties).sort(),
    Object.keys(document).sort(),
    `Schema property coverage mismatch: ${label}`,
  );
  for (const key of schema.required) {
    assert.ok(Object.hasOwn(document, key), `Missing schema-required key ${label}.${key}`);
  }
};

const schemaBranch = (kind: string): SchemaBranch => {
  const branch = operationSchema.oneOf.find((item) => item.properties["kind"]?.const === kind);
  assert.ok(branch, `Missing operation schema branch: ${kind}`);
  return branch;
};

assertSchemaCoverage(ontologySchema, ontology as unknown as Record<string, unknown>, "ontology");
const operationIndexSchema = schemaBranch("operationCatalogue");
assertSchemaCoverage(
  operationIndexSchema,
  operationIndex as unknown as Record<string, unknown>,
  "operation index",
);
const schemaModelsSchema = schemaBranch("operationSchemaModels");
assertSchemaCoverage(
  schemaModelsSchema,
  schemaModelDocument as unknown as Record<string, unknown>,
  "schema models",
);

const parameterKeys = [
  "name",
  "type",
  "modelRef",
  "isCollection",
  "required",
  "readOnly",
  "nullable",
  "annotations",
  "description",
].sort();
const apiParameterSchema = operationSchema.$defs?.["apiParameter"];
assert.ok(apiParameterSchema, "Missing API parameter schema definition");
assert.deepEqual(
  Object.keys(apiParameterSchema.properties).sort(),
  parameterKeys,
  "API parameter schema property coverage mismatch",
);
assert.deepEqual(
  [...apiParameterSchema.required].sort(),
  parameterKeys,
  "API parameter schema required-key coverage mismatch",
);
const contractBranch = schemaBranch("operationContracts") as unknown as {
  properties: {
    operations: {
      items: {
        properties: Record<string, { items?: { $ref?: string } }>;
      };
    };
  };
};
for (const parameterName of ["queryParameters", "pathParameters"]) {
  assert.equal(
    contractBranch.properties.operations.items.properties[parameterName]?.items?.$ref,
    "#/$defs/apiParameter",
    `Operation contract ${parameterName} must use the shared API parameter schema`,
  );
}
for (const endpoint of catalogue.endpoints) {
  for (const parameter of [
    ...(endpoint.queryParameters || []),
    ...(endpoint.pathParameters || []),
  ]) {
    assert.deepEqual(
      Object.keys(parameter).sort(),
      parameterKeys,
      `API parameter shape drift: ${endpoint.id}`,
    );
  }
}
const unique = (values: string[], label: string): void => {
  assert.equal(new Set(values).size, values.length, `Duplicate ${label}`);
};
const normalizeSchema = (schema: EndpointSchema) =>
  schema
    ? {
        kind: schema.kind,
        modelName: schema.modelName ?? null,
        itemModelName: schema.itemModelName ?? null,
        fields: (schema.fields || []).map((field) => ({
          name: field.name,
          type: field.type,
          modelRef: field.modelRef ?? null,
          isCollection: field.isCollection,
          required: field.required,
          readOnly: field.readOnly,
          nullable: field.nullable,
          annotations: field.annotations ?? [],
          description: field.description ?? "",
        })),
      }
    : null;
const expectedOperation = (endpoint: Endpoint): OperationContract => ({
  id: endpoint.id,
  service: endpoint.service,
  resource: endpoint.resource,
  operation: endpoint.operation,
  method: endpoint.method,
  route: endpoint.route,
  queryParameters: endpoint.queryParameters || [],
  pathParameters: endpoint.pathParameters || [],
  requestContentType: endpoint.requestContentType ?? null,
  requestSchema: normalizeSchema(endpoint.requestSchema),
  responseContentType: endpoint.responseContentType ?? null,
  responseSchema: normalizeSchema(endpoint.responseSchema),
  authenticationRequired: endpoint.authenticationRequired,
  pagingBehaviour: endpoint.pagingBehaviour,
  odataSupport: endpoint.odataSupport,
  fileHandling: endpoint.fileHandling,
  documentationUrl: endpoint.documentationUrl,
  summary: endpoint.summary || "",
  documentationCompleteness: endpoint.documentationCompleteness,
  implementationStatus: endpoint.implementationStatus,
  typeStatus: endpoint.typeStatus,
  schemaStatus: endpoint.schemaStatus,
  unitTestStatus: endpoint.unitTestStatus,
  contractTestStatus: endpoint.contractTestStatus,
  documentationStatus: endpoint.documentationStatus,
});

const classes = ontology.classes;
const classIds = new Set(classes.map((item) => item.id));
const byId = new Map<string, OntologyClass>(
  classes.map((item): [string, OntologyClass] => [item.id, item]),
);
unique(
  classes.map((item) => item.id),
  "class id",
);
unique(
  ontology.relations.map((item) => item.id),
  "relation id",
);
assert.ok(ontology.ontologyId && ontology.ontologyVersion && ontology.sourcePolicy);
for (const item of classes) {
  assert.ok(item.label.trim(), `Empty label: ${item.id}`);
  assert.ok(item.definition.trim(), `Empty definition: ${item.id}`);
  assert.ok(
    ontology.definitionStatus.includes(item.definitionStatus),
    `Unknown evidence status: ${item.id}`,
  );
}
for (const relation of ontology.relations) {
  for (const kind of [...relation.domain, ...relation.range]) {
    assert.ok(
      [
        "accountingConcept",
        "apiService",
        "resourceModel",
        "enumeration",
        "property",
        "sage:apiService",
        "sage:resourceModel",
        "sage:enum",
        "apiOperation",
        "apiResource",
        "apiSchemaModel",
      ].includes(kind),
      `Invalid relation kind ${kind} in ${relation.id}`,
    );
  }
}
const modelClasses = classes.filter((item) => item.kind === "resourceModel");
const enumClasses = classes.filter((item) => item.kind === "enumeration");
const serviceClasses = classes.filter((item) => item.kind === "apiService");
const conceptClasses = classes.filter((item) => item.kind === "accountingConcept");
assert.equal(serviceClasses.length, catalogue.totalServices);
assert.equal(
  modelClasses.length,
  Object.keys(resources).length +
    Object.keys(extensions.models).filter((name) => !(name in resources)).length,
);
assert.equal(enumClasses.length, Object.keys(extensions.enums).length);
assert.equal(
  ontology.statistics.propertyCount,
  modelClasses.reduce((total, model) => total + (model.properties?.length ?? 0), 0),
);
assert.equal(ontology.statistics.serviceCount, serviceClasses.length);
assert.equal(ontology.statistics.modelCount, modelClasses.length);
assert.equal(ontology.statistics.enumCount, enumClasses.length);
assert.equal(ontology.statistics.conceptCount, conceptClasses.length);

const expectedModels: Record<string, SourceProperty[]> = { ...resources, ...extensions.models };
for (const model of modelClasses.filter(
  (item) => item.definitionStatus === "structurally-defined",
)) {
  assert.match(
    model.definition,
    /Sage (One Accounting )?API (model|response item|response model)/,
    `Structural model definition must describe its captured API shape: ${model.id}`,
  );
}
for (const [name, rawProperties] of Object.entries(expectedModels)) {
  const model = byId.get(`sage:model/${name}`);
  assert.ok(model?.properties, `Missing source model class/property list: ${name}`);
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
  assert.ok(item?.values, `Missing source enumeration/value list: ${name}`);
  assert.deepEqual(
    item.values,
    rawEnum.values.map((value) => ({
      name: value.name,
      value: value.value,
      description: value.description ?? "",
    })),
    `Source enum drift: ${name}`,
  );
}
const taxReportingType = byId.get("sage:enum/TaxReportingType");
assert.ok(taxReportingType, "Missing Sage TaxReportingType enumeration");
assert.deepEqual(taxReportingType.values, [
  { name: "None", value: 0, description: "" },
  { name: "SimpleBAS", value: 1, description: "" },
  { name: "SST", value: 2, description: "" },
]);
assert.equal(
  taxReportingType.source?.sourceUrl,
  "https://accounting.sageone.co.za/api/2.0.0/Help/ResourceModel?modelName=TaxReportingType",
);
const documentHistory = byId.get("sage:model/DocumentHistory");
assert.equal(documentHistory?.properties?.length, 8);
assert.equal(
  documentHistory?.source?.sourceUrl,
  "https://accounting.sageone.co.za/api/2.0.0/Help/ResourceModel?modelName=DocumentHistory",
);
const exchangeRateResponse = byId.get("sage:model/ExchangeRateResponse");
assert.equal(exchangeRateResponse?.properties?.length, 17);
assert.equal(
  exchangeRateResponse?.source?.sourceUrl,
  "https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-ExchangeRates-Get_date_currencyIds",
);
assert.equal(exchangeRateResponse?.source?.sourceKind, "endpoint-response-example");
const endpointDerivedModelNames = [
  "AllocatedCustomerDocument",
  "AllocatedSupplierDocument",
  "BalanceSheetReportingLevel",
  "BankAccountTransactionListing",
  "DetailedLedgerTransaction",
  "ItemMovement",
  "PriceListReportLine",
  "ProfitAndLossReportingLevel",
  "TimeTrackingExpenseExtended",
  "TimeTrackingProjectInvoice",
  "TimeTrackingProjectListingSummary",
  "TimeTrackingProjectSummary",
  "TransactionListing",
];
for (const name of endpointDerivedModelNames) {
  const model = byId.get(`sage:model/${name}`);
  const source = extensions.modelSources?.[name];
  assert.ok(model, `Missing endpoint-derived Sage model: ${name}`);
  assert.ok(source, `Missing endpoint-derived source metadata: ${name}`);
  assert.equal(model.source?.sourceUrl, source.url);
  assert.equal(model.source?.sourceKind, "endpoint-response-model-field-table");
  assert.equal(model.source?.operationId, source.operationId);
  assert.equal(model.source?.direction, "response");
  assert.equal(model.definitionStatus, "structurally-defined");
}

assert.ok(
  exchangeRateResponse?.definition.includes("not a normative schema"),
  "Example-derived ExchangeRateResponse must not be represented as a normative schema",
);
assert.equal(
  exchangeRateResponse?.properties?.find((property) => property.name === "GroupId")?.type,
  "string",
);
assert.equal(
  exchangeRateResponse?.properties?.find((property) => property.name === "RateDate")?.type,
  "string",
);

for (const service of catalogue.services) {
  const item = byId.get(`sage:service/${service.serviceId}`);
  assert.ok(item, `Missing source service: ${service.serviceId}`);
  assert.equal(item.label, service.serviceTitle);
  assert.equal(item.requiresAuthentication, service.requiresAuthentication);
  assert.equal(item.operationCount, service.operationCount);
  if (service.description === "This service requires authentication.") {
    assert.equal(item.sourceDescription, service.description);
    assert.equal(item.definitionStatus, "structurally-defined");
    assert.ok(item.definition.includes(service.description));
    for (const endpoint of catalogue.endpoints.filter(
      (candidate) => candidate.service === service.serviceId,
    )) {
      assert.ok(
        item.definition.includes(endpoint.route),
        `Composite service definition omits route ${endpoint.route}`,
      );
      if (endpoint.summary && !/no documentation available/i.test(endpoint.summary)) {
        assert.ok(
          item.definition.includes(endpoint.summary),
          `Composite service definition omits operation summary: ${endpoint.id}`,
        );
      }
    }
  } else if (service.description) {
    assert.equal(item.definition, service.description);
    assert.equal(item.definitionStatus, "source-defined");
  } else {
    assert.equal(item.definitionStatus, "structurally-defined");
    assert.ok(
      item.definition.length > 80,
      `Undocumented service requires an explicit structural definition: ${service.serviceId}`,
    );
    for (const endpoint of catalogue.endpoints.filter(
      (candidate) => candidate.service === service.serviceId,
    )) {
      assert.ok(
        item.definition.includes(endpoint.route),
        `Structural service definition omits route ${endpoint.route}`,
      );
    }
  }
}

assert.equal(operationIndex.operations.length, catalogue.totalEndpoints);
const operationTermsById = new Map<string, OperationSummary>(
  operationIndex.operations.map((item): [string, OperationSummary] => [item.id, item]),
);
for (const endpoint of catalogue.endpoints) {
  const item = operationTermsById.get(`sage:operation/${endpoint.id}`);
  assert.ok(item, `Missing ontology operation term: ${endpoint.id}`);
  if (!endpoint.summary || /no documentation available/i.test(endpoint.summary)) {
    const describeSchema = (schema: EndpointSchema): string => {
      if (!schema) return "no captured schema";
      const model = schema.modelName ? ` (${schema.modelName})` : "";
      const itemModel = schema.itemModelName ? ` containing ${schema.itemModelName} items` : "";
      return `${schema.kind}${model}${itemModel}`;
    };
    const expectedDefinition = [
      `Sage One Accounting API operation ${endpoint.method} ${endpoint.route}.`,
      `The public specification provides no operation prose; the captured contract records a ${describeSchema(endpoint.requestSchema)} request and a ${describeSchema(endpoint.responseSchema)} response.`,
      "No further behaviour is inferred.",
    ].join(" ");
    assert.equal(item.definitionStatus, "structurally-defined");
    assert.equal(item.definition, expectedDefinition);
  } else {
    assert.equal(item.definition, endpoint.summary);
    assert.equal(item.definitionStatus, "source-defined");
  }
}

const modelNames = new Set(modelClasses.map((model) => model.label));
const enumNames = new Set(enumClasses.map((item) => item.id.slice("sage:enum/".length)));
const unresolvedByKey = new Set(
  ontology.unresolvedModelReferences.map((item) => `${item.source}|${item.property}|${item.name}`),
);
const modelEdgeByKey = new Set(
  ontology.modelReferenceEdges.map((item) => `${item.source}|${item.property}|${item.target}`),
);
const enumEdgeByKey = new Set(
  ontology.enumReferenceEdges.map((item) => `${item.source}|${item.property}|${item.target}`),
);
let observedModelRefs = 0,
  observedEnumRefs = 0,
  observedUnresolvedRefs = 0;
for (const model of modelClasses) {
  assert.ok(model.properties, `Model has no property list: ${model.id}`);
  for (const property of model.properties) {
    assert.equal(typeof property.isCollection, "boolean");
    assert.equal(typeof property.required, "boolean");
    assert.equal(typeof property.readOnly, "boolean");
    assert.equal(typeof property.nullable, "boolean");
    if (!property.modelRef) continue;
    if (modelNames.has(property.modelRef)) {
      observedModelRefs++;
      assert.ok(
        modelEdgeByKey.has(`${model.id}|${property.name}|sage:model/${property.modelRef}`),
        `Missing model edge: ${model.id}.${property.name}`,
      );
    } else if (enumNames.has(property.modelRef)) {
      observedEnumRefs++;
      assert.ok(
        enumEdgeByKey.has(`${model.id}|${property.name}|sage:enum/${property.modelRef}`),
        `Missing enum edge: ${model.id}.${property.name}`,
      );
    } else {
      observedUnresolvedRefs++;
      assert.ok(
        unresolvedByKey.has(`${model.id}|${property.name}|${property.modelRef}`),
        `Unreported unresolved modelRef: ${model.id}.${property.name}`,
      );
    }
  }
}
assert.equal(observedModelRefs, ontology.modelReferenceEdges.length);
assert.equal(observedEnumRefs, ontology.enumReferenceEdges.length);
assert.equal(observedUnresolvedRefs, ontology.unresolvedModelReferences.length);
for (const edge of [...ontology.modelReferenceEdges, ...ontology.enumReferenceEdges]) {
  assert.ok(classIds.has(edge.source));
  assert.ok(classIds.has(edge.target));
}
for (const edge of ontology.conceptRelations) {
  assert.ok(classIds.has(edge.subject));
  assert.ok(classIds.has(edge.object));
  assert.ok(ontology.relations.some((relation) => relation.id === edge.predicate));
  assert.equal(edge.evidence, "ontology-defined");
}
for (const association of ontology.serviceModelAssociations) {
  assert.ok(classIds.has(association.serviceClass));
  assert.ok(classIds.has(association.modelClass));
}
assert.equal(ontology.statistics.unresolvedModelReferenceCount, observedUnresolvedRefs);
const duplicatePropertyAudit = modelClasses.flatMap((model) => {
  const positions = new Map<string, number[]>();
  model.properties?.forEach((property, index) => {
    const indices = positions.get(property.name) ?? [];
    indices.push(index);
    positions.set(property.name, indices);
  });
  return [...positions.entries()]
    .filter(([, indices]) => indices.length > 1)
    .map(([property, occurrences]) => ({
      model: model.id,
      property,
      occurrences,
      indexBase: 0,
      reason: "duplicate declaration in captured source model; preserved in source order",
    }));
});
assert.deepEqual(ontology.duplicatePropertyNames, duplicatePropertyAudit);
assert.equal(ontology.statistics.duplicatePropertyNameCount, duplicatePropertyAudit.length);

const schemaNameCategory = (name: string): SchemaModel["category"] => {
  if (["boolean", "number", "string"].includes(name)) return "primitive";
  if (["application/octet-stream", "multipart/form-data"].includes(name)) return "media-type";
  if (["HttpResponseMessage", "IHttpActionResult", "HttpContent", "Object"].includes(name))
    return "framework-type";
  return "object-schema";
};

const expectedSchemaModels = new Map<string, SchemaModel>();
for (const endpoint of catalogue.endpoints) {
  for (const [direction, schema] of [
    ["request", endpoint.requestSchema],
    ["response", endpoint.responseSchema],
  ] as const) {
    if (
      schema?.modelName &&
      !modelNames.has(schema.modelName) &&
      !enumNames.has(schema.modelName)
    ) {
      const name = schema.modelName;
      const properties = normalizeSchema(schema)?.fields ?? [];
      const signature = JSON.stringify(properties);
      if (!expectedSchemaModels.has(name)) {
        const category = schemaNameCategory(name);
        expectedSchemaModels.set(name, {
          id: `sage:apiSchemaModel/${name}`,
          name,
          kind: "apiSchemaModel",
          category,
          definition: `Sage operation schema name ${name} (${category}), derived from endpoint schema definitions.`,
          definitionStatus: "structurally-defined",
          variants: [],
          sources: [],
        });
      }
      const item = expectedSchemaModels.get(name)!;
      if (!item.variants.some((variant) => variant.signature === signature))
        item.variants.push({ signature, properties });
      item.sources.push({ operationId: endpoint.id, direction });
    }
    if (schema) {
      for (const field of schema.fields || []) {
        const fieldName = field.modelRef;
        if (
          !fieldName ||
          modelNames.has(fieldName) ||
          enumNames.has(fieldName) ||
          schemaNameCategory(fieldName) !== "framework-type"
        )
          continue;
        if (!expectedSchemaModels.has(fieldName)) {
          const category = schemaNameCategory(fieldName);
          expectedSchemaModels.set(fieldName, {
            id: `sage:apiSchemaModel/${fieldName}`,
            name: fieldName,
            kind: "apiSchemaModel",
            category,
            definition: `Framework-level type name ${fieldName} surfaced in a Sage API operation contract. The public Sage specification does not provide a Sage-specific business definition for this framework type.`,
            definitionStatus: "structurally-defined",
            variants: [],
            sources: [],
          });
        }
        const frameworkModel = expectedSchemaModels.get(fieldName)!;
        const properties: Property[] = [];
        const signature = JSON.stringify(properties);
        if (!frameworkModel.variants.some((variant) => variant.signature === signature))
          frameworkModel.variants.push({ signature, properties });
        frameworkModel.sources.push({ operationId: endpoint.id, direction });
      }
    }
  }
}
const expectedSchemaModelList = [...expectedSchemaModels.values()].sort((a, b) =>
  a.name.localeCompare(b.name),
);
assert.deepEqual(
  schemaModelDocument.models.map(({ definition: _definition, ...item }) => item),
  expectedSchemaModelList.map(({ definition: _definition, ...item }) => item),
  "Operation schema model structure drift",
);
for (const item of schemaModelDocument.models) {
  assert.ok(item.definition.trim(), `Empty schema-model definition: ${item.id}`);
  assert.equal(item.definitionStatus, "structurally-defined");
}
assert.equal(operationIndex.schemaModels.count, expectedSchemaModelList.length);
assert.deepEqual(
  operationIndex.schemaModels.ids,
  expectedSchemaModelList.map((item) => item.id),
);
const schemaModelNames = new Set(expectedSchemaModelList.map((item) => item.name));

assert.equal(operationIndex.operationCount, catalogue.totalEndpoints);
assert.equal(operationIndex.operations.length, catalogue.endpoints.length);
assert.equal(ontology.operationCatalog.count, catalogue.totalEndpoints);
assert.equal(ontology.statistics.operationCount, catalogue.totalEndpoints);
assert.equal(ontology.statistics.schemaModelCount, expectedSchemaModelList.length);
unique(
  operationIndex.operations.map((item) => item.id),
  "operation term id",
);
const contractById = new Map<string, OperationContract>();
for (const chunkInfo of operationIndex.chunks) {
  assert.match(chunkInfo.file, /^operations-\d{3}\.json$/);
  const chunk = readJson<{ operations: OperationContract[] }>(
    `contracts/ontology/operations/${chunkInfo.file}`,
  );
  const contractSchema = schemaBranch("operationContracts");
  assertSchemaCoverage(contractSchema, chunk as unknown as Record<string, unknown>, chunkInfo.file);
  assert.equal(chunk.operations.length, chunkInfo.count);
  for (const contract of chunk.operations) {
    assert.ok(!contractById.has(contract.id), `Duplicate operation contract: ${contract.id}`);
    contractById.set(contract.id, contract);
  }
}
assert.equal(contractById.size, catalogue.endpoints.length);
for (let i = 0; i < catalogue.endpoints.length; i++) {
  const endpoint = catalogue.endpoints[i]!;
  const term = operationIndex.operations[i]!;
  assert.equal(term.id, `sage:operation/${endpoint.id}`);
  assert.equal(term.service, endpoint.service);
  assert.equal(term.resource, endpoint.resource);
  assert.equal(term.method, endpoint.method);
  assert.equal(term.route, endpoint.route);
  assert.equal(term.contractFile, operationIndex.chunks[Math.floor(i / 100)]?.file);
  assert.deepEqual(
    contractById.get(endpoint.id),
    expectedOperation(endpoint),
    `Endpoint contract drift: ${endpoint.id}`,
  );
}
assert.deepEqual(
  operationIndex.serviceOperationEdges,
  catalogue.endpoints.map((endpoint) => ({
    serviceClass: `sage:service/${endpoint.service}`,
    operationClass: `sage:operation/${endpoint.id}`,
  })),
);
const resourceNames = [
  ...new Set(catalogue.endpoints.map((endpoint) => endpoint.resource).filter(Boolean)),
].sort();
const serviceById = new Map(catalogue.services.map((service) => [service.serviceId, service]));
const expectedResourceTerms = resourceNames.map((name) => {
  const service = serviceById.get(name);
  return {
    id: `sage:resource/${name}`,
    label: name,
    kind: "apiResource",
    definition: service?.description
      ? `Endpoint catalogue resource grouping ${name}. Source service description: ${service.description}`
      : (byId.get(`sage:service/${name}`)?.definition ??
        `Endpoint catalogue resource grouping ${name}; no further definition is supplied.`),
    definitionStatus: service?.description ? "source-defined" : "structurally-defined",
    serviceId: service?.serviceId ?? null,
    modelClass: modelNames.has(name) ? `sage:model/${name}` : null,
  };
});
assert.deepEqual(operationIndex.resourceTerms, expectedResourceTerms);
assert.deepEqual(
  operationIndex.resourceOperationEdges,
  catalogue.endpoints
    .filter((endpoint) => endpoint.resource)
    .map((endpoint) => ({
      resourceClass: `sage:resource/${endpoint.resource}`,
      operationClass: `sage:operation/${endpoint.id}`,
    })),
);
assert.deepEqual(
  operationIndex.resourceModelEdges,
  resourceNames
    .filter((name) => modelNames.has(name))
    .map((name) => ({ resourceClass: `sage:resource/${name}`, modelClass: `sage:model/${name}` })),
);

const expectedModelRefs: { source: string; slot: string; target: string }[] = [];
const expectedEnumRefs: { source: string; slot: string; target: string }[] = [];
const expectedSchemaRefs: { source: string; slot: string; target: string }[] = [];
const expectedUnresolved: { source: string; slot: string; name: string; reason: string }[] = [];
const addOperationRef = (
  endpoint: Endpoint,
  slot: string,
  ref: string | null | undefined,
): void => {
  if (!ref) return;
  const source = `sage:operation/${endpoint.id}`;
  if (modelNames.has(ref)) expectedModelRefs.push({ source, slot, target: `sage:model/${ref}` });
  else if (enumNames.has(ref)) expectedEnumRefs.push({ source, slot, target: `sage:enum/${ref}` });
  else if (schemaModelNames.has(ref))
    expectedSchemaRefs.push({ source, slot, target: `sage:apiSchemaModel/${ref}` });
  else
    expectedUnresolved.push({
      source,
      slot,
      name: ref,
      reason:
        "operation schema reference does not resolve to a captured resource model, enum or discovered operation schema model; no target definition is invented",
    });
};
for (const endpoint of catalogue.endpoints)
  for (const [direction, schema] of [
    ["request", endpoint.requestSchema],
    ["response", endpoint.responseSchema],
  ] as const)
    if (schema) {
      addOperationRef(endpoint, `${direction}.modelName`, schema.modelName);
      addOperationRef(endpoint, `${direction}.itemModelName`, schema.itemModelName);
      for (const field of schema.fields || [])
        addOperationRef(endpoint, `${direction}.field.${field.name}`, field.modelRef);
    }
assert.deepEqual(operationIndex.operationModelReferenceEdges, expectedModelRefs);
assert.deepEqual(operationIndex.operationEnumReferenceEdges, expectedEnumRefs);
assert.deepEqual(operationIndex.operationSchemaModelEdges, expectedSchemaRefs);
assert.deepEqual(operationIndex.unresolvedOperationReferences, expectedUnresolved);
const referenceStats = {
  modelReferenceCount: expectedModelRefs.length,
  enumReferenceCount: expectedEnumRefs.length,
  schemaModelReferenceCount: expectedSchemaRefs.length,
  unresolvedReferenceCount: expectedUnresolved.length,
};
assert.deepEqual(operationIndex.operationReferenceStatistics, referenceStats);
assert.deepEqual(ontology.operationCatalog.operationReferenceStatistics, referenceStats);
assert.equal(ontology.statistics.operationModelReferenceCount, expectedModelRefs.length);
assert.equal(ontology.statistics.operationEnumReferenceCount, expectedEnumRefs.length);
assert.equal(ontology.statistics.operationSchemaModelReferenceCount, expectedSchemaRefs.length);
assert.equal(ontology.statistics.unresolvedOperationReferenceCount, expectedUnresolved.length);

const axiomIds = new Set(ontology.axioms.map((axiom) => axiom.id));
for (const id of [
  "AX-001",
  "AX-002",
  "AX-003",
  "AX-004",
  "AX-005",
  "AX-006",
  "AX-007",
  "AX-008",
  "AX-009",
  "AX-010",
])
  assert.ok(axiomIds.has(id), `Missing ontology axiom: ${id}`);
const conceptById = new Map<string, OntologyClass>(
  conceptClasses.map((concept): [string, OntologyClass] => [concept.id, concept]),
);
for (const id of ["acct:debit", "acct:credit"])
  assert.match(conceptById.get(id)?.definition ?? "", /not universally an increase/);
assert.match(conceptById.get("acct:money-amount")?.definition ?? "", /must not silently round/);
assert.ok(!ontology.conceptRelations.some((relation) => relation.predicate.includes("disjoint")));
assert.match(
  ontology.relations.find((relation) => relation.id === "rel:references-model")?.definition ?? "",
  /structural reference only/,
);
assert.match(
  ontology.relations.find((relation) => relation.id === "rel:concept-representation")?.definition ??
    "",
  /does not assert semantic equivalence/,
);
console.log(
  `Ontology valid: ${serviceClasses.length} services, ${catalogue.totalEndpoints} operations, ${modelClasses.length} resource models, ${enumClasses.length} enums, ${ontology.statistics.propertyCount} resource properties, ${expectedSchemaModelList.length} operation schema models, ${conceptClasses.length} concepts; ${expectedUnresolved.length} operation references explicitly unresolved.`,
);
