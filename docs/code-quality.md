# Code quality and technical debt

Prioritize long-term maintainability over short-term implementation speed.

## Before implementing a feature

- Inspect existing implementations and reuse appropriate functionality.
- Understand architectural boundaries and dependencies.
- Avoid introducing unnecessary abstractions, dependencies, or configuration options.

## After implementing a change

- Run the relevant static analysis and architecture validation tools.
- Review new complexity, duplication, dead code, and maintainability issues.
- Ensure that the change does not introduce architectural violations or regressions in code quality.

## When refactoring

- Preserve existing behavior and public API compatibility.
- Prefer simpler implementations over additional layers of abstraction.
- Remove obsolete implementations rather than retaining unnecessary compatibility layers.
- Prioritize high-complexity, frequently modified code.
- Validate changes with automated tests.

Keep refactoring changes small, focused, independently reviewable, and separate from unrelated feature development.

## Quality gates

Never suppress analysis findings, weaken quality gates, exclude production code from analysis, or modify quality rules merely to make a check pass without explicit human approval.
