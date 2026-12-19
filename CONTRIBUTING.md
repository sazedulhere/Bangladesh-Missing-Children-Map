# Contributing to Bangladesh Interactive Map & Missing Children Platform

Thank you for helping improve this civic platform. Because this project supports real-world missing-children alerts, **security, child privacy, and geospatial accuracy** are top priorities.

## Development Workflow

1. **Fork & Clone**
   ```bash
   git clone https://github.com/xsazedul/Bangladesh-Missing-Children-Map.git
   cd Bangladesh-Missing-Children-Map
   npm run setup -- --no-start
   npm run dev
   ```
2. **Create a Feature Branch**
   ```bash
   git checkout -b feat/your-change
   ```
3. **Coding Standards**
   - TypeScript `strict: true` — avoid `any` and keep server/client boundaries clean.
   - Never expose sensitive guardian PII (`missing_report_private`, `exact_point`) in public API routes or client props.
   - Preserve existing comments and docstrings unrelated to your changes.
   - Add unit tests (`tests/unit/`) or Playwright E2E tests (`tests/e2e/`) for new features or bug fixes.

4. **Pre-PR Verification**
   Run all checks before opening a pull request:
   ```bash
   npm run lint
   npm run typecheck
   npm test
   npm run build
   ```

## Security & Child Privacy Disclosures
If you discover a security or privacy vulnerability (for example, unauthorized access to unapproved reports, media leaks, or PII exposure), **do not** open a public GitHub issue. Contact the repository maintainer privately first.

## License
By contributing, you agree that your contributions will be licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**.
