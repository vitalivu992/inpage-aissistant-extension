# Security policy

## Supported versions

Only the latest release receives security fixes.

## Reporting a vulnerability

Please report vulnerabilities privately through [GitHub private vulnerability reporting](https://github.com/vitalivu992/inpage-aissistant-extension/security/advisories/new). Do not open a public issue.

Include the affected version and browser, steps to reproduce or a proof of concept, and the impact you expect. You should get an initial response within 7 days. Please allow time for a fix to be released before disclosing the issue publicly.

## Scope

Examples of issues we want to hear about:

- API keys or conversation history exposed to web pages, content scripts, or anyone other than the selected provider.
- Page content, metadata, or keys sent without the user asking, or to a different destination than shown.
- Prompt injection from page content that causes actions beyond producing an answer, or that bypasses passage exclusions.
- Script injection through rendered answers, citations, or page text.
- Permission or content security policy weaknesses in the packaged extension.

Out of scope: vulnerabilities in third-party AI providers or local model servers, model answers that are wrong or misleading, and issues that require a compromised browser or device.
