## MODIFIED Requirements

### Requirement: Placeholder columns match the loaded grid

`CardGridSkeleton` SHALL use the same container-width calculation as the loaded `CardGrid`, through `useScrollVirtualizer` and `getColumnCount` in `libs/catalog/src/utils/`. The results container SHALL use the same padding and width cap while loading, even when no items have arrived. A full-width catalog SHALL fit as many columns of at least 372 px (`CARD_MIN_WIDTH`), 20 px apart, as its results container holds, in both states; a capped catalog keeps the fixed 1/2/3/4-column breakpoints. Arbitrary viewport breakpoint classes SHALL NOT determine skeleton columns. Container measurements SHALL settle before the loaded cards paint so the reveal does not change the column count.

#### Scenario: A narrow results container inside a wider viewport

- **WHEN** the results container is narrower than the two-column threshold even though the viewport is wider
- **THEN** placeholders and loaded cards both use one column

#### Scenario: Full-width and capped catalogs

- **WHEN** a full-width results container is 1520px wide (a 1920px viewport with the expanded sidebar, inside the 1600px column)
- **THEN** placeholders and loaded cards both use three columns
- **AND** a capped catalog at the same viewport uses its narrower container to determine the columns

