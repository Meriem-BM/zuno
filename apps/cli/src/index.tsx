import { USAGE, parseArgs } from "./lib/args.js";
import { VERSION } from "./lib/version.js";

const command = parseArgs(process.argv.slice(2));

switch (command.name) {
  case "help":
    process.stdout.write(USAGE);
    break;
  case "version":
    process.stdout.write(`${VERSION}\n`);
    break;
  case "demo": {
    const { runDemo } = await import("./demo.js");
    await runDemo();
    break;
  }
  case "invalid":
    process.stderr.write(`Unknown argument: ${command.argument}\n\n${USAGE}`);
    process.exitCode = 2;
    break;
  case "shell": {
    if (!process.stdin.isTTY) {
      process.stderr.write(
        "The zuno shell needs an interactive terminal. Try `zuno demo` or `zuno --help`.\n",
      );
      process.exitCode = 1;
      break;
    }
    const { startShell } = await import("./app.js");
    startShell();
    break;
  }
}
