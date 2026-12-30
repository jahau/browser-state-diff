# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-30

First version.

- DevTools panel that captures localStorage, sessionStorage and the structure of IndexedDB for the
  inspected origin
- Comparison with added, removed and changed keys, and paths inside JSON
- Sensitive values are never collected, and uncertain values are left out of files unless included
- Versioned snapshot files that are the same for the same state
- Reports as Markdown and JSON, with a preview before saving
- A made-up application with a correct and a broken storage migration
