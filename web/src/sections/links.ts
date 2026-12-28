/**
 * Link targets shared by several sections (tests/visual/design/README.md "Source link", "Footer"). Each section's
 * copy module carries its own labels; the URLs live here once.
 */
export const REPO = "https://github.com/coderefinery-dev/coderefinery";
/** docs: the README until docs exist */
export const DOCS = `${REPO}#readme`;
/** the README's CI section: where "Add it to CI" and "Copy the CI workflow" lead */
export const CI = `${REPO}#ci`;
export const BENCHMARKS = `${REPO}/blob/main/docs/benchmarks.md`;
export const VALUE_ORACLE = `${REPO}#value-oracle`;
export const INSTALL = "curl -fsSL https://coderefinery.dev/install.sh | sh";
