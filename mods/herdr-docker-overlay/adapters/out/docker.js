// The one place that runs the `docker` program. Nothing here holds state: the screen decides
// what to keep.
//
// `exec` has no streaming, an 8 MiB cap and a timeout that rejects, so every call names its
// own timeout and a rejection becomes an answer rather than a thrown promise: a copy whose
// clock threw once would stop reading for good.
import { exec } from "herdr";
import { explain } from "../../core/domain/actions.js";

// A docker call as `{ code, stdout, stderr }`, with a failure kept as an answer.
export async function call(cmd, timeout) {
  try {
    return await exec(cmd.command, cmd.args, { timeout, cwd: cmd.cwd });
  } catch (e) {
    return { code: -1, stdout: "", stderr: e?.message ?? String(e) };
  }
}

export { explain };
