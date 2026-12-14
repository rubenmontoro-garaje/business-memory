import { bbMain } from "./lib/bb-cli";

bbMain(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
});
