#!/usr/bin/env node
/*
 * Checks one community submission before curation.
 *
 * Usage:
 *   npm run community:check -- path/to/submission.json
 *   npm run community:check -- path/to/submission.json path/to/pack.orbe
 *
 * The optional .orbe file is compared with the pack embedded in the
 * submission, so a curator can confirm that the attached file is the same one
 * the creator prepared locally. Nothing is installed, uploaded or executed.
 */

import fs from "node:fs";
import path from "node:path";

import { COMMUNITY_FORMAT, COMMUNITY_NOTICE_VERSION, COMMUNITY_SCHEMA_VERSION, findSensitiveData, validateCommunitySubmission } from "../src/community.js";
import { validatePack } from "../src/packs.js";

function usage() {
  console.log("usage: npm run community:check -- <submission.json> [pack.orbe]");
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    console.error(`error: cannot read ${file}: ${error.message}`);
    process.exit(1);
  }
}

function contentSummary(pack) {
  return [
    [pack.personas.length, "persona", "personas"],
    [pack.prompts.length, "prompt", "prompts"],
    [pack.skills.length, "skill", "skills"],
    [pack.presets.length, "preset", "presets"],
    [pack.media.length, "media file", "media files"]
  ]
    .filter(([count]) => count > 0)
    .map(([count, one, many]) => `${count} ${count === 1 ? one : many}`)
    .join(", ");
}

/*
 * validatePack normalizes updatedAt to the current time on every read, so the
 * timestamp can never match between two validations. Compare everything else.
 */
function packFingerprint(pack) {
  const copy = { ...pack };
  delete copy.updatedAt;
  return JSON.stringify(copy);
}

const args = process.argv.slice(2).filter((arg) => arg !== "--");
if (args.length === 0 || args[0] === "--help" || args[0] === "-h") {
  usage();
  process.exit(args.length === 0 ? 1 : 0);
}
if (args.length > 2) {
  usage();
  process.exit(1);
}

const [submissionFile, packFile] = args;
const submission = readJson(submissionFile);
const result = validateCommunitySubmission(submission);

console.log(`format: ${submission?.format ?? "(missing)"}`);
console.log(`schema: ${submission?.schemaVersion ?? "(missing)"}`);
console.log(`notice: ${submission?.noticeVersion ?? "(missing)"}`);
console.log(`submission: ${submission?.id ?? "(missing)"}`);

if (!result.ok) {
  console.error("\ninvalid submission:");
  for (const error of result.errors) {
    console.error(`- ${error.path || "(root)"}: ${error.message}`);
  }
  process.exit(1);
}

const { submission: normalized } = result;
const pack = normalized.pack;
console.log(`pack: ${pack.name} v${pack.version} by ${pack.author}`);
console.log(`license: ${pack.license}`);
console.log(`language: ${pack.language}`);
console.log(`kind: ${pack.kind}`);
console.log(`tags: ${pack.tags.length ? pack.tags.join(", ") : "(none)"}`);
console.log(`content: ${contentSummary(pack) || "(none)"}`);
console.log(`notes: ${normalized.notes.length} characters`);

const sensitive = findSensitiveData(normalized);
if (sensitive.length) {
  console.log(`sensitive-data: ${sensitive.join(", ")}`);
  console.log("note: possible personal data or secrets; review manually before curation (non-blocking).");
}

if (result.warnings.length) {
  console.log("\nwarnings:");
  for (const warning of result.warnings) console.log(`- ${warning}`);
}

if (packFile) {
  const attached = readJson(packFile);
  const attachedResult = validatePack(attached, { requireFormat: true });
  if (!attachedResult.ok) {
    console.error(`\ninvalid .orbe file: ${packFile}`);
    for (const error of attachedResult.errors) {
      console.error(`- ${error.path || "(root)"}: ${error.message}`);
    }
    process.exit(1);
  }
  if (packFingerprint(attachedResult.pack) !== packFingerprint(pack)) {
    console.error("\nthe attached .orbe does not match the pack embedded in the submission");
    process.exit(1);
  }
  console.log(`attached pack: matches submission (${path.basename(packFile)})`);
}

console.log(`\nok: ${COMMUNITY_FORMAT} schema ${COMMUNITY_SCHEMA_VERSION}, notice ${COMMUNITY_NOTICE_VERSION}, declarations accepted.`);
console.log("next: review the content manually for ownership, license, SFW rules and originality.");
