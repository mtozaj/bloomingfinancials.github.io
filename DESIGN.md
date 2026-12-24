# DESIGN.md

## Project

Blooming Financial is a static marketing website for a tax preparation, bookkeeping, payroll, tax planning and business consulting firm serving individuals and small businesses across California.

The files at the root of `main` are compiled output. The editable source is on the `source/blooming-v2` branch. Change the source, build it and publish the result as `README.md` describes. Do not edit the compiled pages by hand, because the release check compares every published file with a fresh build of the source version recorded in `.github/release.json`.

Do not invent product names, slogans, services, locations, testimonials, claims, credentials, prices or features that are not present in the source.

## Where things live in the source

| To change | Edit |
| --- | --- |
| Page layout and markup | `src/templates/` |
| Homepage copy, site title and business details | `src/data/homepage.yaml`, `src/data/site.yaml`, `src/data/imported/home.json` |
| Service pages | `src/data/services.yaml`, `src/data/imported/services.json` |
| Who we help pages | `src/data/audiences.yaml` |
| Guides | `src/content/`, `src/data/guides.yaml`, `src/data/imported/guides.json` |
| Tax calendar | `src/data/deadlines.yaml` |
| Document checklist | `src/data/checklist.yaml` |
| Dates in the sitemap | `src/data/page_dates.yaml` |
| Colors, type sizes, spacing, corners and shadows | `src/assets/css/tokens.css` |

## Site identity

- Business name: Blooming Financial
- Phone: (408) 365-4671
- Email: info@bloomingfinancials.com
- Hours, Pacific time: Monday to Friday 8am to 7pm, Saturday 8am to 4pm, closed Sunday
- Area: all of California. The firm works remotely, by phone, video and secure upload
- Home page title: "California Tax Preparation, Bookkeeping & Payroll". The owner keeps this wording
- Client Portal: https://portal.bloomingfinancials.com
- Profiles: Instagram, Yelp and Google

## Site structure

34 pages are listed in the sitemap. Keep every path and fragment ID, because other sites link to them.

- Home: `/`
- Services: `/services/` and one page each for Individual Tax Preparation, Business Tax Preparation, Tax Planning, IRS & FTB Notice Support, Bookkeeping, Payroll and Business Consulting
- Who we help: `/who-we-help/` and one page each for tech employees with RSUs, the self-employed, small business owners, new businesses, and people who are behind on taxes or received a notice
- Pricing, About, Reviews, Consultation and Contact
- Guides: `/blogs/` and eight articles
- Tools: `/tools/`, `/tools/tax-calendar/` and `/tools/document-checklist/`
- Legal: `/privacy/` and `/terms/`

`404.html` uses the full header and footer. GitHub Pages serves it for any missing address, so its links and asset paths stay absolute.

## Content order

This is a professional services website. A visitor should quickly see what the firm does, whether their situation fits, and how to ask for a consultation. Do not lay it out like a software landing page.

The homepage runs in this order:

1. What the firm does, with the consultation button, the phone number and trust facts
2. "How can we help you?", which sends each situation to the right service
3. How the work happens, from first call to filed return
4. Why clients choose the firm
5. Reviews
6. The next tax deadline
7. Guides
8. Frequently asked questions
9. The consultation form

Guides build credibility. Do not let them dominate the homepage.

## Services

Use these exact names:

- Individual Tax Preparation
- Business Tax Preparation
- Tax Planning
- IRS & FTB Notice Support
- Bookkeeping
- Payroll
- Business Consulting

A service overview shows all seven.

## Consultation form

The form is an inquiry, not a reserved appointment. The button reads "Request a free consultation", and the text explains that the firm will contact the visitor to arrange a call.

Show one relevant question at a time under three stages: Request, Details, Contact. The first answer filters individual and business services. Single-choice rows move on directly, and tax-year checkboxes use Continue. Completed answers collapse into short rows that can be changed. Keep an "I'm not sure" route.

Ask only one or two follow-ups per service. Require name, email and phone. Notes are optional. Show short messages below fields that need attention. Keep contact details when an earlier answer changes, and drop answers that no longer apply. Never ask for identification numbers, income amounts, account numbers or uploads in this public form.

## Reviews

Reviews are real and quoted word for word from Yelp and Google, with the reviewer's first name and last initial, client type, location and source. Do not edit them, and do not invent names, quotes, locations or attributions.

## Visual identity

All values below are defined in `src/assets/css/tokens.css`. Use the tokens instead of new values.

Type:

- Cormorant Garamond for the wordmark, main headings and pull quotes
- Public Sans for everything else, including card titles
- Both fonts are served from this site. Do not load fonts from another company's server.
- Numbers use lining figures so form numbers and dates line up

Color:

| Use | Token | Value |
| --- | --- | --- |
| Headings | `--ink` | #0e2b4a |
| Body text | `--ink-2` | #33475b |
| Quiet text | `--ink-3` | #586a7c |
| Wordmark | `--brand` | #1569b5 |
| Buttons | `--blue` | #155da3 |
| Links | `--blue-600` | #124f8c |
| Dark sections | `--navy` | #0f2a4a |
| Footer | `--navy-2` | #0a1e36 |
| Light sections | `--mist` | #f4f8fc |
| Accent on dark sections and the next deadline | `--gold` | #f2ac2e |
| Lines | `--line` | #d8e3ee |

Shape and spacing:

- Content is at most 1240px wide
- Corners are 8px on buttons, 12px on cards and 20px on large panels
- Sections use the shared `--section` spacing
- White and light blue sections alternate, with one navy section for the closing call to action

Buttons: solid blue for the main action, white with an outline for the second action, and gold for the main action on navy.

Icons: Lucide outlines, placed in the page as SVG. Do not add an icon font.

Pictures: photographs are credited in `docs/photographs.md` on the source branch. The people shown are illustrative, so never present them as clients or staff. Guide illustrations are SVG files in `blogs/images`.

Motion: the lines behind the homepage headline move slowly. They stay still for visitors who ask their device to reduce motion.

## Small text rules

- Do not use em dashes. The build stops if one appears in a page.
- Use curly apostrophes and quotation marks.
- Names such as "Form 1099-NEC" and "S corporation" stay on one line. The build handles this in the main content.
- Facts in a row, such as a date and a reading time, use the `facts-line` class. It draws the dot between them and hides it when the line wraps.
- On phones, wide tables scroll sideways and keep their first column in view. Short two-column tables use `table-wrap--fit` and do not scroll.

## Navigation

Desktop: Services, Who we help, Pricing, Resources, About, Client Portal, Free consultation. Services, Who we help, Resources and About open panels that list their pages.

Below 1024px:

- The header stays at the top with the wordmark, the portal link and a menu button
- The menu opens as a full panel. Escape and the close button close it, and the page behind it does not scroll.
- Call and Free consultation buttons stay at the bottom of the screen

The footer lists every service, the resources, the company pages and contact details. Keep the Cookie Preferences and Do Not Sell or Share My Personal Information links.

## Search and structured data

Every page has:

- A unique title that is short enough to show in full in search results, about 60 characters
- A unique description of 100 to 160 characters
- A canonical address
- Sharing title, description, address and image
- Exactly one main heading

Structured data by page type:

- Homepage, Services, About and Contact: `AccountingService`
- Homepage: `WebSite`
- Service pages: `Service` and `FAQPage`. The Services page also has `FAQPage`. Keep the questions identical to the visible ones.
- Guides: `BlogPosting`, with the date last changed
- Every page in the sitemap except the homepage: `BreadcrumbList`

A guide can show two dates. "Tax content reviewed" is the last time someone checked the tax content. "Updated" is the last time the text changed. Do not move the review date without a review.

## Do not invent

- Credentials or licenses
- CPA, EA, attorney or financial advisor claims
- Prices
- Guarantees
- Awards
- Team member names
- Street addresses. The site uses only Cupertino, California.
- Client names or testimonials
- Case studies
- Software partnerships
- Services not present in the source

Do not use placeholder copy. If real copy is missing, leave the section out.

## Tone

Clear, calm and practical. Say what happens and what the visitor needs to do. Avoid hype, pressure and startup phrasing. Do not promise a refund, an agency decision or a tax result.

## Accessibility

- Keep strong contrast for text and buttons
- Use short, real navigation labels and descriptive link text
- Give meaningful images alternative text
- Everything works with a keyboard, and focus is visible
- Keep the phone number, email and consultation button easy to find
- Avoid carousels for core content

## Privacy

Analytics and advertising stay off until a visitor turns them on. Do not add form answers, names, contact details or search text to analytics events. The automated checks use simulated forms and never send a real inquiry.
