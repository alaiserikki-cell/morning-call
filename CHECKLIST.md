# Morning check (about 10 minutes)

Live site: https://morning-call-bay.vercel.app

1. **Health.** Open `/api/health`. You should see `"ok":true,"db":"ok"` and the model name.
2. **Homepage.** The headline is about ready-to-approve marketing cards. The stats strip shows live counts (brands analyzed, cards generated, cards acted on). Nowhere should it say "brain", "TRIBE", "Llama" or "~30s".
3. **boAt example.** Click the **boAt** chip. The page opens on the card feed: 5 cards, each naming a real boAt product (for example Airdopes Prime 702 ANC). Below the brand kit there are 2 ads with real product photos.
4. **Download an ad.** On an ad card, click **Download PNG (1:1)**. You get a 1080×1080 image.
5. **Actions.** On the card in focus, try **Improve** (pick "shorter", then Rewrite), **Remix** (pick one of 3), **Approve** (`A`) and **Skip** (`S`, pick a reason). Each one should update the card or move to the next.
6. **Learning.** After 3+ actions, a "What your feed learned" box appears. Click **Get the next 6** at the bottom: the new mix follows your actions. For example, skip both ads and the next batch has none.
7. **Share.** Click **Share this feed** (above the cards). The link is copied. Open it on your phone: no login, an optional name/role, then the cards. Go through them all and answer the 2-question survey.
8. **Links.** Open `/links`. Your link shows as opened, with cards acted on, approvals, time and your survey answer.
9. **Insights.** Open `/insights`. Your phone actions appear in the category × card type table (greyed until a cell has 5+ decisions). The two CSV export buttons download files.
10. **The numbers.** On a brand page, open "The numbers behind your cards" at the bottom: stats, what's working, and top/bottom videos.

Each phase is one commit on GitHub (alaiserikki-cell/morning-call), so any phase can be reviewed or reverted on its own.
