# SixUp — Fame audit report (Phase 4B-3d)

Not generated yet. The manual **Enrich fame (Wikidata + Pageviews)** workflow
(`.github/workflows/enrich-fame.yml`) rewrites this file on every run with `scripts/audit_fame.py`:

- per category: enwiki title, pageviews and Vital Articles coverage and the overrides applied;
- every item whose new `famePercentile` moved by **≥ 0.35** away from its old in-category sitelinks
  percentile (largest change first), with its sitelinks count, 12-month median pageviews, vital level and
  override;
- the 3 most and the 3 least known items of every category.

A flagged item is a candidate for review, not an error. Correct a wrong score with an entry in
`data/fame_overrides.json` (`"Q23572": 95` or `"category_id:item_id": 40`, values 0–100) and run the
workflow again.
