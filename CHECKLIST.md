# Morning check (about 5 minutes)

Live site: https://morning-call-bay.vercel.app

1. **Health.** Open `/api/health`. You should see `"ok":true,"db":"ok"` and the model name.
2. **Homepage.** The headline is about ready-to-approve marketing cards. The stats strip shows live counts (brands analyzed, cards generated, cards acted on). Nowhere should it say "brain", "TRIBE", "Llama" or "~30s".
3. **boAt example.** Click the **boAt** chip. The page opens on the card feed: 5 cards, each naming a real boAt product (for example Airdopes Prime 702 ANC). Below the brand kit there are 2 ads with real product photos.
4. **Download an ad.** On an ad card, click **Download PNG (1:1)**. You get a 1080×1080 image.
5. **Actions.** On the card in focus, try **Improve** (pick "shorter", then Rewrite), **Remix** (pick one of 3), **Approve** (`A`) and **Skip** (`S`, pick a reason). Each one should update the card or move to the next.
6. **Learning.** After 3+ actions, a "What your feed learned" box appears. Click **Get the next 6** at the bottom: the new mix follows your actions. For example, skip both ads and the next batch has none.
7. **The numbers.** On a brand page, scroll below the cards to "The numbers behind your cards" (always open): stats, what's working, and top/bottom videos.

Each phase is one commit on GitHub (alaiserikki-cell/morning-call), so any phase can be reviewed or reverted on its own.

8. **Company analysis.** Open `/company`, type **Circle**, pick "Circle: Buy & Sell Used Items". Within a minute you get the report: store data, repeated-phrase check, complaint themes, motivations, YouTube, sitemap, hypotheses, pathway and questions.


9. **Client projects.** Open `/projects`, add a client name and problem statement. Check the quotes, copy the client link, answer in a private window, then press **Write hypotheses**. Each one should cite an answer, the brief or data.
