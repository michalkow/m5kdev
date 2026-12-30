import { readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = path.join(import.meta.dirname, "src");
const generation =
  /^(?:generate(?:Text|Object|Image|Speech|Video)|stream(?:Text|Object)|embed(?:Many)?|transcribe|rerank|ToolLoopAgent|experimental_(?:generate|transcribe)\w*)$/;
const provider =
  /^(?:openai|@anthropic-ai\/sdk|@google\/(?:genai|generative-ai)|@openrouter\/sdk|@ai-sdk\/[^/]+)$/;

function check(source, checker) {
  const file = source.fileName;
  function acquiredAgent(expression) {
    if (ts.isIdentifier(expression)) {
      const declaration = checker.getSymbolAtLocation(expression)?.valueDeclaration;
      if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.initializer)
        return false;
      return isGetAgent(declaration.initializer);
    }
    return isGetAgent(expression);
  }
  function isGetAgent(expression) {
    return (
      ts.isCallExpression(expression) &&
      ts.isPropertyAccessExpression(expression.expression) &&
      expression.expression.name.text === "getAgent"
    );
  }
  function report(node) {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    console.error(
      `${path.relative(process.cwd(), file)}:${line + 1} Use the injected AIService for generation.`
    );
    process.exitCode = 1;
  }
  function checkImport(node, moduleName, name) {
    if (moduleName === "ai" && generation.test(name)) report(node);
    if (provider.test(moduleName) && !name.startsWith("create")) report(node);
  }
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const name = node.moduleSpecifier?.text;
      const clause = ts.isImportDeclaration(node) ? node.importClause : node;
      if (!name || !clause || clause.isTypeOnly) return;
      const bindings = ts.isImportDeclaration(node)
        ? node.importClause?.namedBindings
        : node.exportClause;
      if (ts.isImportDeclaration(node) && node.importClause?.name)
        checkImport(node, name, "default");
      if ((bindings && ts.isNamedImports(bindings)) || (bindings && ts.isNamedExports(bindings))) {
        for (const item of bindings.elements)
          if (!item.isTypeOnly) checkImport(item, name, (item.propertyName ?? item.name).text);
      } else if (name === "ai" || provider.test(name)) report(node);
    }
    if (ts.isCallExpression(node)) {
      const target = node.expression;
      if (
        (target.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(target) && target.text === "require")) &&
        node.arguments.length &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        const name = node.arguments[0].text;
        if (name === "ai" || provider.test(name)) report(node);
      }
      if (
        ts.isPropertyAccessExpression(target) &&
        (["doGenerate", "doStream"].includes(target.name.text) ||
          (["generate", "stream"].includes(target.name.text) && acquiredAgent(target.expression)))
      )
        report(node);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

const files = [];
for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (entry.isFile() && /\.[cm]?[jt]sx?$/.test(entry.name) && !entry.name.endsWith(".d.ts"))
    files.push(path.join(entry.parentPath, entry.name));
}

// Bind local variable declarations without loading third-party declarations.
const program = ts.createProgram(files, {
  allowJs: true,
  noResolve: true,
  noLib: true,
  target: ts.ScriptTarget.Latest,
});
const checker = program.getTypeChecker();
for (const source of program.getSourceFiles()) check(source, checker);
