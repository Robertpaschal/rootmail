# Releasing @rootmail/node

A tag publishes it: `.github/workflows/release-node.yml` checks that the tag
matches the version and is on `main`, tests, and publishes with npm trusted
publishing. No npm token is stored anywhere.

## Once, right before the first release from GitHub

npm cancels a new trusted publisher that publishes nothing within 2 days, so save
it when a new version is ready. On npmjs.com, open `@rootmail/node`, then
Settings, then Trusted publisher, and choose GitHub Actions:

| Field | Value |
| --- | --- |
| Organization or user | `Robertpaschal` |
| Repository | `rootmail` |
| Workflow filename | `release-node.yml` |
| Environment name | leave empty |
| Allowed actions | allow `npm publish` |

## Each release

1. Change `version` in `packages/sdk/package.json` and merge to `main` with green checks.
2. Tag that commit `node-v<version>` and push the tag.
3. Check `npm view @rootmail/node version`, then install it in an empty folder.
