import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = path.join(import.meta.dirname, "src");
const generation =
  /^(?:generate(?:Text|Object|Image|Speech|Video)|stream(?:Text|Object)|embed(?:Many)?|transcribe|rerank|ToolLoopAgent|experimental_(?:generate|transcribe)\w*)$/;
const provider =
  /^(?:openai|@anthropic-ai\/sdk|@google\/(?:genai|generative-ai)|@openrouter\/sdk|@ai-sdk\/[^/]+)$/;

function check(file) {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true
  );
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
        ["generate", "stream"].includes(target.name.text) &&
        ts.isCallExpression(target.expression) &&
        ts.isPropertyAccessExpression(target.expression.expression) &&
        target.expression.expression.name.text === "getAgent"
      )
        report(node);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (entry.isFile() && /\.[cm]?[jt]sx?$/.test(entry.name) && !entry.name.endsWith(".d.ts"))
    check(path.join(entry.parentPath, entry.name));
}
