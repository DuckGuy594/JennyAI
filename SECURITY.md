# Security policy

## Supported versions

Security fixes are provided for the latest **2.x** release. Older versions may work, but they are not actively supported.

## Reporting a vulnerability or a leaked key

**Do not open a public issue for a vulnerability, a leaked credential or a privacy problem.**

Use GitHub's private vulnerability reporting:

<https://github.com/DuckGuy594/JennyAI/security/advisories/new>

If private reporting is unavailable, contact the maintainer through the GitHub profile <https://github.com/DuckGuy594> without including the secret itself.

Please include:

- the Jenny AI version, Minecraft version and Pleasure Horizons version;
- a description of the impact and the steps to reproduce;
- whether a `gameKey`, token or personal data was exposed;
- relevant `[jennyai]` log lines with keys, paths and personal data removed.

## Repository protections

- Dependabot alerts and security updates are enabled.
- CodeQL default setup scans GitHub Actions, JavaScript/TypeScript and Java/Kotlin on pushes and pull requests to `main`, plus a weekly schedule.
- `main` blocks force pushes and deletion. The `build` check runs on every push and pull request; `orbe-studio-ci` runs when app files change.
- Release tags are protected against deletion and force updates.
- Workflows may use GitHub-owned actions plus the SHA-pinned `gradle/actions` and SignPath actions. Every action is pinned by commit SHA.
- The SignPath workflow runs in the `signpath` environment with a required reviewer.

## API keys and configuration

Jenny AI reads `gameKey` from `config/jennyai.json` at runtime. The key is never bundled in the JAR or committed to the repository.

If you accidentally shared a key:

1. Revoke or rotate it in the AI backend app immediately (Player2, if that is what you use).
2. Remove it from the public post, log or file.
3. Check whether the same key was used anywhere else.

Never attach `config/jennyai.json`, a full log or a screenshot containing a key to an issue, pull request or Discord message.

## Scope

This policy covers the Jenny AI addon code and repository. Pleasure Horizons, Player2, Minecraft, Fabric and their services have their own security policies and terms.
