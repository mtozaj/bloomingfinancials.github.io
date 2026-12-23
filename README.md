# Blooming Financial website

This branch contains the editable source for www.bloomingfinancials.com. GitHub Pages serves compiled files from the root of main. The source branch is public and does not deploy automatically.

## Reproduce the release

Use Python 3.12 with time zone data, Node 24 and npm. On macOS or Linux the local setup is

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r requirements.txt
npm ci --ignore-scripts
export BF_BUILD_DATE=2026-12-23
npm test
python3 tools/verify-release.py
npm run serve
```

The date controls the initial calendar snapshot. The browser recalculates deadlines on each visit. For new releases use the current Pacific date. The local server shows staging at http://localhost:4173 with simulated forms and indexing blocked. Keep staging, preview, screenshots, dependencies and client information out of the release. Only dist contains production output.

## Make a change

Edit src/templates for markup, src/data for shared content, src/content for articles and src/assets for CSS, JavaScript, images and fonts. The folder src/static holds icons, verification files and CNAME. Photo credits are in docs/photographs.md. If adding a page update tools/release-paths.json and the route tests. Preserve previously linked paths and fragment IDs.

When the words or facts on a page change, change its date in src/data/page_dates.yaml. The sitemap sends those dates to search engines, and the build stops if a page has no date or has one later than the build date. For a guide also set `updated` in src/data/guides.yaml, which shows on the page. Leave the `reviewed` date in src/data/imported/guides.json alone until someone has checked the tax content again.

Keep Google Analytics optional. Events record interactions and accepted requests. Do not add form answers, identifiers or search text. Add campaign codes to the reviewed list in src/assets/js/consent.js only after confirming they contain no personal details. Analytics configuration, account filters and key events are managed separately.

## Publish and verify

1. Commit the tested source to this branch. Start a release branch from the current main, preserve the workflow and existing blog image URLs, and synchronize the contents of dist at its root. Include .nojekyll and CNAME. Never push output folders wholesale over unrelated repository files.
2. Record the tested source commit and build date in the release metadata. Run the checks on a pull request and review the diff. GitHub Pages deploys the merge from main.
3. Once the site is served, run `python3 tools/verify-release.py --live` from a matching source build. Check the two form inboxes, GA4 DebugView and the canonical URLs in Google Search Console. Automated tests do not send form submissions.
4. To undo a release, revert the merge or make a new commit restoring the previous working tree. Leave the custom domain and DNS in place. The pre-v2 website is preserved under archive/pre-v2-2026-12-14.
