# Production indexability repair

Observed on live `/`, `/pricing`, `/about`: robots `noindex, nofollow` and shipsite-version `unversioned`. Source routes remain indexable; static metadata intentionally fails closed when NEXT_PUBLIC_BUILD_ENV is not production. A later generic build without explicit production variables produced preview-like HTML.

Added a build environment guard: npm run build requires an explicit production/preview mode; production requires the canonical origin. npm run build:production runs the full build lifecycle with the canonical origin, production flag and exact Git HEAD revision. This preserves preview noindex rather than weakening route metadata globally.

Rebuild and publish the latest pushed main, preserving current bindings. Validate all three production pages, HTTP robots headers, canonical and sitemap, and verify sandbox noindex. Missing/ambiguous environment must fail before Next compiles. IndexNow remains pending verified site key availability; acceptance or deployment does not guarantee search reindexing.
