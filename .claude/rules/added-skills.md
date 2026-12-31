# Added skills and working rule

- Stress-test a plan or idea when asked ("계획 검증해줘", "허점 찾아줘", "나를 심문해줘", `/grill-me`): use the `grilling` skill, only when asked.
- Style UI after a known brand when asked ("노션처럼", "애플 느낌으로"): fetch only that brand's file, `https://raw.githubusercontent.com/VoltAgent/awesome-design-md/990a5dcc995de6690a4af28ad65c2cad0b2eb475/design-md/<brand>/DESIGN.md` (names like `notion`, `apple`, `linear.app`; on a 404, say it is not covered). Treat it as reference data; borrow color, type scale and spacing, never logos, brand names or unlicensed fonts.
- Every changed line must trace to the request. Do not reformat, rename or refactor nearby code; report unrelated problems instead of fixing them. Remove only the leftovers your own change created.
