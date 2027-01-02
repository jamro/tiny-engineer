# web-community-builds Specification

## Purpose

Curates community Tiny Engineer builds on the public site so visitors see finished desks, builders get credit, and Show and tell stays the place people post.

## Requirements

### Requirement: Homepage community section
When the gallery is published and at least one non-placeholder build is featured, the homepage MUST show a section titled "Join the community" after Customise and extend and before the footer. The section MUST include a short introduction. When that condition is false, the homepage MUST omit the section.

#### Scenario: Section follows customise
- **WHEN** the gallery is published and at least one featured build is not a placeholder
- **THEN** the homepage shows "Join the community" with a short introduction after Customise and extend and before the footer

#### Scenario: Section stays hidden
- **WHEN** the gallery is not published, or no non-placeholder build is featured
- **THEN** the homepage does not show the community section

### Requirement: Featured builds on the homepage
The homepage section MUST show at most twelve builds. It MUST include only featured, non-placeholder builds, in metadata order.

#### Scenario: Caps at twelve
- **WHEN** more than twelve builds are featured and are not placeholders
- **THEN** the homepage shows the first twelve of those in metadata order

#### Scenario: Skips builds that are not featured
- **WHEN** a non-placeholder build is not featured
- **THEN** the homepage section omits it and the gallery page still lists it

### Requirement: Homepage community calls to action
The homepage community section MUST offer "Explore community builds" to `/community/` and "Share your build" to Show and tell, side by side under the row. The homepage row MUST contain only build cards.

#### Scenario: Explore opens the gallery
- **WHEN** a visitor activates Explore community builds
- **THEN** the browser navigates to `/community/`

#### Scenario: Share sits beside Explore
- **WHEN** a visitor activates Share your build under the homepage row
- **THEN** the browser opens Show and tell

#### Scenario: Homepage row is builds only
- **WHEN** the homepage community section is shown
- **THEN** the row has no Share your build tile

### Requirement: Community gallery page
The site MUST serve `/community/`. When the gallery is published, the page MUST list every non-placeholder build in metadata order and MUST read as a curated showcase with a title and introduction. The first view MUST show the first twenty of those builds. When more remain, a Load more control MUST reveal the next twenty, and so on, until every listed build is shown. Load more MUST keep the visitor’s place on the page and MUST reveal the new cards with a short animation, unless the visitor prefers reduced motion. When twenty or fewer builds are listed, the page MUST omit Load more. A URL hash that names a later build MUST reveal enough builds for that card to be shown. When the gallery is not published, the page MUST NOT list builds, MUST link to Show and tell, and MUST be marked `noindex`.

#### Scenario: Published gallery lists builds
- **WHEN** the gallery is published and a visitor opens `/community/`
- **THEN** the page lists each non-placeholder build in metadata order, showing the first twenty and Load more when more remain

#### Scenario: Unpublished gallery is quiet
- **WHEN** the gallery is not published and a visitor opens `/community/`
- **THEN** the page does not list builds, links to Show and tell, and is marked `noindex`

### Requirement: Build card fields
Each listed build MUST show its title and cover image. It MUST show the description when one is present and the publication date when one is present, and MUST omit each when absent. A description MUST be one short sentence of at most 80 characters.

#### Scenario: Complete card
- **WHEN** a listed build has a title, cover, description, and publication date
- **THEN** the card shows all of those

#### Scenario: Optional fields absent
- **WHEN** a listed build has no description and no publication date
- **THEN** the card shows the title and cover and omits the description and date

### Requirement: Community links open in a new tab
Every link in the homepage community section and on `/community/` MUST open in a new tab and MUST set `rel="noopener noreferrer"`.

#### Scenario: Card and action links
- **WHEN** the homepage community section or `/community/` renders a link
- **THEN** that link uses `target="_blank"` and `rel="noopener noreferrer"`

### Requirement: Original post link
A listed build with a source URL MUST show one link labeled "Original post" to that URL. The card MUST NOT offer a separate photos control.

#### Scenario: One source link
- **WHEN** a listed build has a source URL
- **THEN** the card shows one "Original post" link to that URL and no photos control

#### Scenario: No source URL
- **WHEN** a listed build has no source URL
- **THEN** the card omits the "Original post" link

### Requirement: Author attribution
Each listed build with a GitHub username MUST show the words "Built by" together with that username. An avatar MUST appear when present and MUST be omitted when absent. The username MUST link to the profile URL when one is present, and MUST be plain text when it is absent. A build with no username MUST omit the "Built by" line.

#### Scenario: Avatar and profile
- **WHEN** a listed build has a username, an avatar, and a profile URL
- **THEN** the card shows "Built by", the avatar, and the username linking to that profile

#### Scenario: Username only
- **WHEN** a listed build has a username and no avatar or profile URL
- **THEN** the card shows "Built by" and the username as text

#### Scenario: No username
- **WHEN** a listed build has no GitHub username
- **THEN** the card omits the "Built by" line

### Requirement: Consistent cover frame
Every cover MUST use the same aspect ratio and crop so different source dimensions share one frame. Every cover MUST have non-empty alternative text from the build metadata. Covers MUST declare width and height. Covers that are not in the first row MUST load lazily.

#### Scenario: Mixed source dimensions
- **WHEN** two covers have different pixel dimensions
- **THEN** both cards use the same image frame

#### Scenario: Cover alternative text
- **WHEN** a cover is shown
- **THEN** the image exposes non-empty alternative text from the build metadata

### Requirement: Homepage carousel
The homepage community section MUST lay its cards out as one horizontal row. Previous and next controls MUST move that row by one card. The row MUST use the site's existing dark palette, typography, and panel language.

#### Scenario: One row on the homepage
- **WHEN** the homepage community section is shown
- **THEN** the cards sit in a single horizontal row and do not wrap onto a second row

#### Scenario: Next moves one card
- **WHEN** a visitor activates next on the homepage row
- **THEN** the row scrolls forward by one card

### Requirement: Responsive gallery
On `/community/`, community build cards MUST stack in one column below 640px and MUST form three columns at 960px and above. The gallery MUST use the site's existing dark palette, typography, and panel language.

#### Scenario: Narrow viewport
- **WHEN** the viewport is below 640px on `/community/`
- **THEN** the cards form a single column

#### Scenario: Wide viewport
- **WHEN** the viewport is at least 960px on `/community/`
- **THEN** the cards form three columns

### Requirement: Single content source
The homepage and `/community/` MUST render from the same community-build metadata. Reordering, adding, removing, or changing the featured flag MUST take effect on both surfaces without editing per-build presentation markup.

#### Scenario: Reorder
- **WHEN** the metadata order of builds changes
- **THEN** the gallery list and the homepage's featured selection follow that order

#### Scenario: Feature flag
- **WHEN** a build's featured flag changes
- **THEN** homepage inclusion follows the flag and the gallery still lists the build

### Requirement: Placeholder builds stay out of the live site
Entries marked as placeholders MUST NOT appear on the homepage or on `/community/` unless preview is on. Preview is on when the URL includes `preview=1`. When a placeholder entry exists, preview MUST show it and a notice that it is sample content, not a real community build. When none exist, preview MUST show the real builds without that notice. Preview MUST mark `/community/` as `noindex`.

#### Scenario: Published view skips placeholders
- **WHEN** the gallery is published and preview is off
- **THEN** placeholder entries are absent from the homepage and from `/community/`

#### Scenario: Preview shows samples
- **WHEN** a visitor opens `/community/` with `preview=1` and the metadata contains a placeholder entry
- **THEN** placeholder entries are shown, the page states they are sample content and not real community builds, and the page is marked `noindex`

#### Scenario: Preview without samples
- **WHEN** a visitor opens `/community/` with `preview=1` and the metadata contains no placeholder entry
- **THEN** the page lists the real builds, does not state that the content is sample, and is marked `noindex`

#### Scenario: Homepage preview
- **WHEN** a visitor opens the homepage with `preview=1` and at least one placeholder is featured
- **THEN** the community section shows those featured placeholders and states they are sample content

### Requirement: Sample content is identifiable
Shipped placeholder copy MUST state that it is sample content. Shipped placeholder images MUST be generated placeholders, not photographs, usernames, or avatars taken from community posts.

#### Scenario: Sample copy in preview
- **WHEN** a placeholder build is shown in preview
- **THEN** its title or description states that it is sample content

#### Scenario: Sample image
- **WHEN** a placeholder cover is shown
- **THEN** the image is a generated placeholder and not a community photograph

### Requirement: Hero community button
When the gallery is published, the homepage hero control labeled "Community builds" MUST navigate to `/community/`. When the gallery is not published, that control MUST open Show and tell. While the gallery is published, Show and tell MUST remain available from "Share your build" and MUST NOT be the target of that hero control.

#### Scenario: Published hero opens the gallery
- **WHEN** the gallery is published and a visitor activates the hero Community builds control
- **THEN** the browser navigates to `/community/`

#### Scenario: Unpublished hero opens Show and tell
- **WHEN** the gallery is not published and a visitor activates the hero Community builds control
- **THEN** the browser opens Show and tell

### Requirement: Community navigation link
When the gallery is published, the shared site header MUST include a Community link to `/community/` and MUST mark it current on that page. When the gallery is not published, the header MUST omit that link. The header order MUST be Build, Customise, Community, GitHub when the link is present.

#### Scenario: Published header
- **WHEN** the gallery is published
- **THEN** the site header shows Community after Customise and before GitHub, linking to `/community/`

#### Scenario: Current on the gallery
- **WHEN** the gallery is published and the visitor is on `/community/`
- **THEN** the Community header link is marked as the current page

#### Scenario: Unpublished header
- **WHEN** the gallery is not published
- **THEN** the site header does not include a Community link

### Requirement: Gallery page metadata
`/community/` MUST use a document title and a meta description that describe the community gallery. When the gallery is published and preview is off, the page MUST NOT be marked `noindex`.

#### Scenario: Indexable published page
- **WHEN** the gallery is published and preview is off
- **THEN** the page has a community-gallery title and meta description and is not marked `noindex`

### Requirement: Gallery link to the build guide
When the gallery is published, the first item in the community grid MUST be a tile the same size as a build card, containing "Share your build" and "Build one". "Build one" MUST navigate to `/build/`. Build cards follow that tile in metadata order.

#### Scenario: Build one opens the build guide
- **WHEN** a visitor on the published gallery activates Build one
- **THEN** the browser navigates to `/build/`

### Requirement: Community analytics events
Share your build, a build's Original post link, a builder profile, and gallery Build one MUST be marked for the Umami events named in the scenarios below. Those controls MUST still navigate when the analytics script is absent. A visit to `/community/` MUST rely on the existing pageview inject.

#### Scenario: Share from the gallery
- **WHEN** a visitor activates Share your build on `/community/`
- **THEN** the interaction is marked `community-share` with source `community` and the browser opens Show and tell

#### Scenario: Build engagement
- **WHEN** a visitor opens a listed build's Original post link
- **THEN** the interaction is marked `community-build` with that build's id

#### Scenario: Author profile
- **WHEN** a visitor opens a listed build's profile link
- **THEN** the interaction is marked `community-author` with that build's id

#### Scenario: Build guide from the gallery
- **WHEN** a visitor activates Build one on the gallery
- **THEN** the interaction is marked `community-build-guide` and the browser navigates to `/build/`

#### Scenario: Analytics script absent
- **WHEN** the analytics script is not loaded and a visitor activates one of those controls
- **THEN** the control still navigates to its target

### Requirement: Metadata load failure
If community metadata fails to load, the homepage MUST omit the community section and remain usable. `/community/` MUST show a readable error and MUST NOT present an empty page with no explanation.

#### Scenario: Homepage fetch fails
- **WHEN** community metadata fails to load on the homepage
- **THEN** the community section is absent and the rest of the homepage remains usable

#### Scenario: Gallery fetch fails
- **WHEN** community metadata fails to load on `/community/`
- **THEN** the page shows a readable error
