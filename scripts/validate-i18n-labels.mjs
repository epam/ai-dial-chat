/*
 * The `label-not-filled` signal of validate-i18n.mjs: text fields of a lib
 * `*Labels` or `*Texts` type that apps/chat leaves to the lib's English
 * default.
 *
 * It builds the app's TypeScript program from apps/chat/tsconfig.app.json, so
 * lib types come from their sources, and checks two kinds of site:
 * - an object literal whose expected type is a `*Labels` type (a `labels={{…}}`
 *   prop, a `useMemo<XLabels>`, a `build*Labels(t): XLabels` return, a call
 *   argument): every text field the literal does not set;
 * - a `*labels={value}` JSX prop given a value built elsewhere: every text field
 *   that value's type does not have at all. Fields the value's type declares
 *   optional are checked where that value is built, as a literal;
 * - a JSX element of a lib component that declares a `*labels` / `*texts`
 *   prop with text fields and is rendered without it.
 * Text is `string`, a function returning `string`, or a `Record` of strings;
 * enum values and nested non-label objects are not. A nested `*Labels` object
 * is checked field by field. A literal typed `AppFilledLabels<…>` is skipped:
 * the compiler already holds it to every field.
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';

const require = createRequire(import.meta.url);

const APP_TSCONFIG = 'apps/chat/tsconfig.app.json';
const MAX_DEPTH = 4;

const isTestFile = (file) => /\.(spec|test|stories)\.tsx?$/.test(file);

const LABELS_PROP_RE = /([lL]abels|[tT]exts)$/;

/**
 * Lists the lib label text fields the app leaves unfilled.
 * @param {string} root - workspace root; the app's tsconfig is read from it
 * @param {{isStrict?: boolean}} [options] - with `isStrict`, a missing or unparsable app tsconfig throws instead of turning the signal off
 * @returns {{file: string, line: number, signal: string, detail: string}[]} findings with absolute file paths; empty when the root has no app tsconfig and `isStrict` is off
 */
export const findUnfilledLabels = (root, { isStrict = false } = {}) => {
  const tsconfigPath = join(root, APP_TSCONFIG);
  if (!existsSync(tsconfigPath)) {
    if (isStrict) {
      throw new Error(`${APP_TSCONFIG} not found: label-not-filled cannot run`);
    }
    return [];
  }
  const ts = require('typescript');

  const config = ts.readConfigFile(tsconfigPath, ts.sys.readFile);
  const parsed = config.error
    ? undefined
    : ts.parseJsonConfigFileContent(
        config.config,
        ts.sys,
        dirname(tsconfigPath),
      );
  const configErrors = config.error ? [config.error] : parsed.errors;
  if (configErrors.length > 0) {
    if (isStrict) {
      const message = configErrors
        .map((error) =>
          ts.flattenDiagnosticMessageText(error.messageText, '\n'),
        )
        .join('; ');
      throw new Error(`${APP_TSCONFIG} does not parse: ${message}`);
    }
    return [];
  }
  const options = {
    ...parsed.options,
    noEmit: true,
    composite: false,
    declaration: false,
    declarationMap: false,
    emitDeclarationOnly: false,
    incremental: false,
    tsBuildInfoFile: undefined,
  };
  const program = ts.createProgram(
    parsed.fileNames.filter((file) => !isTestFile(file)),
    options,
  );
  const checker = program.getTypeChecker();
  /* Windows paths differ in drive-letter case between cwd and the compiler. */
  const normalize = (path) =>
    process.platform === 'win32' ? path.toLowerCase() : path;
  const appDir = normalize(join(root, 'apps/chat/src') + sep);
  /* By path shape, not root prefix: a worktree may resolve libs through a linked checkout. */
  const isLibDeclaration = (symbol) =>
    Boolean(
      symbol.declarations?.some((declaration) => {
        const file = declaration.getSourceFile().fileName.split(sep).join('/');
        return (
          /\/libs\/[^/]+\/src\//.test(file) && !file.includes('/node_modules/')
        );
      }),
    );
  const nonNull = (type) => checker.getNonNullableType(type);

  const STRINGY =
    ts.TypeFlags.String |
    ts.TypeFlags.StringLiteral |
    ts.TypeFlags.TemplateLiteral;

  const isText = (type) => {
    const t = nonNull(type);
    if (t.flags & ts.TypeFlags.EnumLiteral) return false;
    if (t.isUnion()) {
      return t.types.every(
        (member) =>
          member.flags & ts.TypeFlags.Undefined ||
          (!(member.flags & ts.TypeFlags.EnumLiteral) && isText(member)),
      );
    }
    if (t.flags & STRINGY) return true;
    const calls = t.getCallSignatures();
    if (calls.length > 0) {
      return (
        t.getProperties().length === 0 &&
        Boolean(
          nonNull(checker.getReturnTypeOfSignature(calls[0])).flags & STRINGY,
        )
      );
    }
    const indexType = t.getStringIndexType();
    if (indexType) return isText(indexType);
    /* `Record<Enum, string>` / `Partial<Record<…>>`: a text per key. */
    const props = t.getProperties();
    return (
      props.length > 0 &&
      /^(Partial<)?Record</.test(checker.typeToString(t)) &&
      props.every(
        (prop) => nonNull(checker.getTypeOfSymbol(prop)).flags & STRINGY,
      )
    );
  };

  const typeName = (type) => {
    const t = nonNull(type);
    /* A generic alias keeps its arguments: `Partial<FolderLabels>`. */
    if (t.aliasSymbol && !t.aliasTypeArguments?.length) {
      return t.aliasSymbol.getName();
    }
    const name = t.aliasSymbol ? undefined : t.getSymbol()?.getName();
    return name && !name.startsWith('__') ? name : checker.typeToString(t);
  };

  const isLabelsType = (type) =>
    Boolean(type) &&
    /(Labels|Texts)\b/.test(checker.typeToString(nonNull(type)));

  const isLabelsObject = (type, name) => {
    const t = nonNull(type);
    if (!(t.flags & ts.TypeFlags.Object) || t.getCallSignatures().length > 0) {
      return false;
    }
    return /(Labels|Texts)$/.test(name) || isLabelsType(t);
  };

  /* Text fields of `expected` that `actual` leaves out; with `isLiteral`, an optional field counts as set only when the literal sets it. */
  const missingFields = (
    expected,
    actual,
    isLiteral,
    prefix = '',
    depth = 0,
  ) => {
    if (depth > MAX_DEPTH || (actual && actual.flags & ts.TypeFlags.Any)) {
      return [];
    }
    const missing = [];
    for (const prop of nonNull(expected).getProperties()) {
      const name = prop.getName();
      const expectedType = checker.getTypeOfSymbol(prop);
      const actualProp = actual ? nonNull(actual).getProperty(name) : undefined;
      if (isText(expectedType)) {
        if (!actualProp) missing.push(`${prefix}${name}`);
      } else if (isLabelsObject(expectedType, name)) {
        if (!actualProp) {
          missing.push(`${prefix}${name}`);
        } else if (isLiteral || !(actualProp.flags & ts.SymbolFlags.Optional)) {
          missing.push(
            ...missingFields(
              expectedType,
              checker.getTypeOfSymbol(actualProp),
              isLiteral,
              `${prefix}${name}.`,
              depth + 1,
            ),
          );
        }
      }
    }
    return missing;
  };

  const findings = [];
  const report = (sourceFile, node, site, fields) => {
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart());
    for (const field of fields) {
      findings.push({
        file: sourceFile.fileName,
        line: line + 1,
        signal: 'label-not-filled',
        detail: `${site}.${field}`,
      });
    }
  };

  /* A lib component rendered without its `*labels` prop shows every default. */
  const reportOmittedLabelProps = (sourceFile, element) => {
    const propsType = checker.getContextualType(element.attributes);
    if (!propsType) return;
    const passed = new Set();
    for (const attribute of element.attributes.properties) {
      if (ts.isJsxAttribute(attribute)) {
        passed.add(attribute.name.getText());
      } else if (ts.isJsxSpreadAttribute(attribute)) {
        for (const prop of checker
          .getTypeAtLocation(attribute.expression)
          .getProperties()) {
          passed.add(prop.getName());
        }
      }
    }
    for (const prop of nonNull(propsType).getProperties()) {
      const name = prop.getName();
      if (
        !LABELS_PROP_RE.test(name) ||
        passed.has(name) ||
        !isLibDeclaration(prop)
      ) {
        continue;
      }
      const labelsType = checker.getTypeOfSymbol(prop);
      if (missingFields(labelsType, undefined, true).length === 0) continue;
      const { line } = sourceFile.getLineAndCharacterOfPosition(
        element.getStart(),
      );
      findings.push({
        file: sourceFile.fileName,
        line: line + 1,
        signal: 'label-not-filled',
        detail: `<${element.tagName.getText()} ${name}> not passed`,
      });
    }
  };

  for (const sourceFile of program.getSourceFiles()) {
    const file = sourceFile.fileName.split('/').join(sep);
    if (!normalize(file).startsWith(appDir) || isTestFile(file)) continue;

    const visit = (node) => {
      if (
        ts.isJsxAttribute(node) &&
        LABELS_PROP_RE.test(node.name.getText()) &&
        node.initializer &&
        ts.isJsxExpression(node.initializer) &&
        node.initializer.expression &&
        !ts.isObjectLiteralExpression(node.initializer.expression)
      ) {
        const expression = node.initializer.expression;
        const expected = checker.getContextualType(expression);
        if (expected && isLabelsType(expected)) {
          const tag = node.parent.parent.tagName?.getText() ?? '?';
          report(
            sourceFile,
            node,
            `<${tag} ${node.name.getText()}>`,
            missingFields(
              expected,
              checker.getTypeAtLocation(expression),
              false,
            ),
          );
        }
      }
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        reportOmittedLabelProps(sourceFile, node);
      }
      if (ts.isObjectLiteralExpression(node)) {
        const expected = checker.getContextualType(node);
        const parentExpected =
          ts.isPropertyAssignment(node.parent) &&
          ts.isObjectLiteralExpression(node.parent.parent)
            ? checker.getContextualType(node.parent.parent)
            : undefined;
        const isFilledByType =
          expected?.aliasSymbol?.getName() === 'AppFilledLabels';
        /* A nested literal is checked with its parent. */
        if (
          isLabelsType(expected) &&
          !isLabelsType(parentExpected) &&
          !isFilledByType
        ) {
          report(
            sourceFile,
            node,
            typeName(expected),
            missingFields(expected, checker.getTypeAtLocation(node), true),
          );
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  return findings.map((finding) => ({
    ...finding,
    file: join(root, relative(root, finding.file)),
  }));
};
