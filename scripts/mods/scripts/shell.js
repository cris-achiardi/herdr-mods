// What may be typed into a shell. Script names and folder names come from the
// project, so a hostile or odd one must never reach a prompt as shell syntax.
// No imports: the tests run this file in Node.

// A script name every supported shell reads as one plain word.
export const plain = (name) => /^[A-Za-z0-9_][A-Za-z0-9:._/-]*$/.test(name);

// "C:\\...\\powershell.exe" or "/bin/zsh" or "-zsh" (a login shell) -> "powershell", "zsh".
const kind = (program) => (program ?? "").split(/[/\\]/).pop().replace(/^-/, "").replace(/\.exe$/i, "").toLowerCase();

// The command that takes `program` (a shell's process name) to `dir`, with what
// joins it to the next command; null when the folder can't be written safely
// for that shell. A shell not listed here only gets a folder no shell expands.
export function cd(program, dir) {
  if (/[\u0000-\u001f\u007f]/.test(dir)) return null; // a pasted newline is an Enter
  switch (kind(program)) {
    case "powershell": case "pwsh":
      // Curly quotes end a single-quoted string there too; doubled, each is itself.
      return `Set-Location -LiteralPath '${dir.replace(/['\u2018-\u201b]/g, "$&$&")}'; `;
    case "sh": case "bash": case "zsh": case "dash": case "ksh":
      return `cd -- '${dir.replace(/'/g, "'\\''")}' && `;
    case "cmd": // expands %NAME% inside quotes, and !NAME! when told to; neither can be escaped at a prompt
      return /["%!]/.test(dir) ? null : `cd /d "${dir}" && `;
    default:
      return /^[A-Za-z0-9 _./:\\~@+,=-]+$/.test(dir) ? `cd "${dir}"; ` : null;
  }
}
