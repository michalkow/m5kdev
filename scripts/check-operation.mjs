// Advisory checks for proposed commands. Input is data, never executed.
// Usage: node scripts/workspace-check.mjs | node scripts/check-operation.mjs 'pnpm --version' 'ls src/*.ts'
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";

export function warnings(command, inventory) {
  const notes = [];
  const min = /^>=\s*(\d+)/.exec(inventory.engines);
  const selected = /\bNode (\d+)/i.exec(command);
  const major = selected ? Number(selected[1]) : Number(inventory.node.split(".")[0].slice(1));
  if (/\bpnpm\b/.test(command) && min && major < Number(min[1])) {
    notes.push(
      `Node ${major} is below engines.node ${inventory.engines}. Select a compatible runtime in this shell.`
    );
  }
  const bare = command.replace(/'[^']*'|"[^"]*"/g, "");
  if (/^(ls|rg|cat|sed)\s/.test(command) && /(^|\s)[^\s]*[*?]/.test(bare)) {
    notes.push("zsh aborts on an unmatched glob. Use a quoted recursive file search.");
  }
  if (/^ls\s/.test(command) && !/\s-\w*R/.test(command)) {
    notes.push("Lists one directory level only. Nested files are omitted.");
  }
  for (const [file, status] of Object.entries(inventory.files)) {
    if (status === "present") continue;
    if (
      command.split(/[=\s]+/).includes(file) &&
      !/if present/.test(command) &&
      /^(cat|node) /.test(command)
    ) {
      notes.push(`${file} is ${status} here.`);
    }
  }
  const branch = /^git (?:checkout|switch) ([\w./-]+)/.exec(command)?.[1];
  if (branch && inventory.checkedOutBranches?.includes(branch)) {
    notes.push(`${branch} is checked out. Compare refs directly to avoid switching branches.`);
  }
  const skill = /^cat ~\/.*\/skills\/([\w-]+)\/SKILL.md/.exec(command)?.[1];
  if (skill && inventory.repositorySkills.includes(skill)) {
    notes.push(`The repository has a local ${skill} skill. The home copy may differ or be absent.`);
  }
  return notes;
}

// Limit this check to literal file operands. No shell expansion or inference from task text.
export function unavailableInput(command, { files }) {
  if (/^cat [\w./ -]+$/.test(command)) {
    return command
      .split(/\s+/)
      .slice(1)
      .some((file) => files[file] === "absent");
  }
  const input = /^node --env-file=([\w./-]+)(?:\s|$)/.exec(command)?.[1];
  return Boolean(input && (files[input] === "absent" || input.endsWith(".example")));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const inventory = JSON.parse(readFileSync(0, "utf8"));
  const commands = process.argv.slice(2);
  const inputsOnly = commands[0] === "--inputs";
  if (inputsOnly) commands.shift();
  if (!commands.length) throw new Error(`Pass proposed commands to ${basename(process.argv[1])}`);
  console.log(
    JSON.stringify(
      commands.map((command) =>
        inputsOnly ? unavailableInput(command, inventory) : warnings(command, inventory)
      )
    )
  );
}
