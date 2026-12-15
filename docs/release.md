# Team release and demonstration

The designated repository is [isaiah-umd/inst377-final-project-fall26](https://github.com/isaiah-umd/inst377-final-project-fall26). Keep its existing MIT license. The repository owner can import these files on a feature branch, open a pull request, and invite each teammate using their own GitHub handle. Each member should commit their own reviewed work. Suggested division: one member owns catalog integration and database verification, the other owns browser accessibility and interaction testing. Both review the pull request and record actual findings before merging.

## Production acceptance

1. Apply schema.sql to a team-owned Supabase project. Set the two server variables listed in the README in Vercel, import the repository and deploy from its root.
2. Visit the production checker. Search for cream and open a result. Try barcode 8410757001090 from the API testing report. Inspect the network panel for the same-origin search and product requests.
3. Select Fragrance, save a product to Morning, refresh, and confirm both persist. Inspect products_cache, avoid_lists and routine_items in Supabase. A second browser profile should start with empty preferences and routines.
4. Save a second label. Compare both lists and inspect shared dictionary matches. Remove one product and refresh. Check missing labels, unknown barcodes, keyboard navigation and narrow screens.
5. Record the production URL, tested browsers and versions, commit SHA and each member’s contribution in the final submission. Verify that the public repository and deployment both open in a signed-out browser.

## Presentation outline

Start with a shopper comparing two hand creams. Show the original label and how a watch category changes the reading experience. Trace one barcode request through Express, the cache and Open Beauty Facts. Use the routine board to explain anonymous persistence and the trade-off when cookies are cleared. Close with one example of incomplete catalog data, a verified production test and the team’s actual division of work.
