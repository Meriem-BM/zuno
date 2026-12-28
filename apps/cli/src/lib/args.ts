export type Command =
  | { name: "shell" | "demo" | "help" | "version" }
  | { name: "invalid"; argument: string };

export const USAGE = `zuno - a terminal copilot for Uniswap liquidity providers

Usage
  zuno              open the interactive shell
  zuno demo         watch the agents review a sample position (no keys, no wallet)
  zuno --help       show this help
  zuno --version    show the version

Inside the shell, type plain English, or "help" for examples.
Docs: https://github.com/Meriem-BM/zuno#readme
`;

export function parseArgs(argv: readonly string[]): Command {
  const [first, ...rest] = argv;
  if (first === undefined) return { name: "shell" };
  if (rest[0] !== undefined) return { name: "invalid", argument: rest[0] };
  switch (first) {
    case "demo":
      return { name: "demo" };
    case "help":
    case "--help":
    case "-h":
      return { name: "help" };
    case "--version":
    case "-v":
      return { name: "version" };
    default:
      return { name: "invalid", argument: first };
  }
}
