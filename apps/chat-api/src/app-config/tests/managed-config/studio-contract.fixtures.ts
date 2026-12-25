import Ajv2020 from 'ajv/dist/2020.js';
import { SCHEMA_VERSION_PATTERN } from '../../managed-config/managed-config-artifact';

/*
 * Config Studio's schema checks, reproduced from its upload contract so the
 * artifact is proven acceptable without a running Studio. Studio validates
 * with Ajv 2020 and these options: unknown keywords are annotations and
 * `format` is not enforced.
 */
export const STUDIO_AJV_OPTIONS = {
  strict: false,
  allErrors: true,
  validateFormats: false,
} as const;

export const JSON_SCHEMA_2020_12 =
  'https://json-schema.org/draft/2020-12/schema';

export const createStudioAjv = (): Ajv2020 => new Ajv2020(STUDIO_AJV_OPTIONS);

const collectViolations = (
  node: unknown,
  pointer: string,
  violations: string[],
): void => {
  if (node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((item, index) =>
      collectViolations(item, `${pointer}/${index}`, violations),
    );
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    const childPointer = `${pointer}/${key}`;
    if (
      (key === '$ref' || key === '$dynamicRef') &&
      !(typeof value === 'string' && value.startsWith('#'))
    ) {
      violations.push(`${childPointer}: external reference`);
    }
    if (key === '$id' && pointer !== '') {
      violations.push(`${childPointer}: nested $id`);
    }
    collectViolations(value, childPointer, violations);
  }
};

/**
 * Studio's structural rules: an object root, a 2020-12 `$schema` when one is
 * declared, references only inside the document, and no nested `$id`.
 * Returns one message per violation.
 */
export const findStudioStructuralViolations = (schema: unknown): string[] => {
  if (schema === null || typeof schema !== 'object' || Array.isArray(schema)) {
    return ['schema is not an object'];
  }
  const root = schema as Record<string, unknown>;
  const violations: string[] = [];
  if (root['type'] !== 'object') {
    violations.push('root type is not object');
  }
  if ('$schema' in root && root['$schema'] !== JSON_SCHEMA_2020_12) {
    violations.push('$schema is not draft 2020-12');
  }
  collectViolations(schema, '', violations);
  return violations;
};

/** Studio's checks on the upload body fields other than the schema. */
export const findStudioUploadViolations = (
  body: Readonly<Record<string, unknown>>,
  instanceAppId: string,
): string[] => {
  const violations: string[] = [];
  if (body['appId'] !== instanceAppId) {
    violations.push('appId differs from the instance');
  }
  if (
    typeof body['schemaVersion'] !== 'string' ||
    !SCHEMA_VERSION_PATTERN.test(body['schemaVersion'])
  ) {
    violations.push('schemaVersion is not MAJOR.MINOR.PATCH');
  }
  return [...violations, ...findStudioStructuralViolations(body['schema'])];
};

/* Config Studio's section id rule (`config-schema-sections`). */
const SECTION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const SECTION_TITLE_MAX_LENGTH = 100;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const dialMetaOf = (node: unknown): Record<string, unknown> => {
  const meta = isRecord(node) ? node['dial:meta'] : undefined;
  return isRecord(meta) ? meta : {};
};

/*
 * The declared ids in order, with one message per declaration Studio would
 * ignore. Chat is stricter than Studio: a title must be a plain string.
 */
const readSectionDeclarations = (
  declarations: unknown,
  violations: string[],
): string[] => {
  if (!Array.isArray(declarations)) {
    violations.push('config: dial:sections is not an array');
    return [];
  }
  const ids: string[] = [];
  declarations.forEach((declaration, position) => {
    const id = isRecord(declaration) ? declaration['id'] : undefined;
    const title = isRecord(declaration) ? declaration['title'] : undefined;
    const name = typeof id === 'string' ? id : `#${position}`;
    if (typeof id !== 'string' || !SECTION_ID_PATTERN.test(id)) {
      violations.push(
        `section ${name}: id is not 1-64 letters, digits, - or _`,
      );
    }
    if (
      typeof title !== 'string' ||
      title.trim() === '' ||
      title.length > SECTION_TITLE_MAX_LENGTH
    ) {
      violations.push(
        `section ${name}: title is not a non-blank string of at most ${SECTION_TITLE_MAX_LENGTH} characters`,
      );
    }
    if (typeof id !== 'string') return;
    if (ids.includes(id)) {
      violations.push(`section ${id}: repeated id`);
      return;
    }
    ids.push(id);
  });
  return ids;
};

const propertyOrderOf = (node: unknown): number => {
  const order = dialMetaOf(node)['dial:propertyOrder'];
  return typeof order === 'number' ? order : Number.POSITIVE_INFINITY;
};

/**
 * The section rules of the managed `config` object: Config Studio's
 * declaration contract (it ignores a bad declaration silently, so Chat
 * checks it here), plus Chat's own rules that every key names a declared
 * section, every section holds a key, and the sections follow the keys'
 * `dial:propertyOrder`. Returns one message per violation, naming the key
 * or the section.
 */
export const findSectionViolations = (schema: unknown): string[] => {
  const properties = isRecord(schema) ? schema['properties'] : undefined;
  const config = isRecord(properties) ? properties['config'] : undefined;
  const keys = isRecord(config) ? config['properties'] : undefined;
  if (!isRecord(keys)) return ['config: no properties'];

  const violations: string[] = [];
  const ids = readSectionDeclarations(
    dialMetaOf(config)['dial:sections'],
    violations,
  );
  const used = new Set<string>();
  let lastIndex = -1;
  let lastSection = '';
  const ordered = Object.entries(keys).sort(
    ([leftKey, left], [rightKey, right]) =>
      propertyOrderOf(left) - propertyOrderOf(right) ||
      leftKey.localeCompare(rightKey, 'en'),
  );
  for (const [key, node] of ordered) {
    const section = dialMetaOf(node)['dial:section'];
    const index = typeof section === 'string' ? ids.indexOf(section) : -1;
    if (typeof section !== 'string' || index === -1) {
      violations.push(`${key}: section ${String(section)} is not declared`);
      continue;
    }
    used.add(section);
    if (index < lastIndex) {
      violations.push(
        `${key}: section ${section} comes after ${lastSection} in display order`,
      );
    }
    if (index > lastIndex) {
      lastIndex = index;
      lastSection = section;
    }
  }
  for (const id of ids) {
    if (!used.has(id)) violations.push(`section ${id}: no key`);
  }
  return violations;
};
