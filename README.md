This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Private mode (for confidential data)

Runs the site on this computer only: local AI (Ollama), local database, no cloud keys.

1. Install [Ollama](https://ollama.com), open it, then run `ollama pull granite4.1:3b`. Set `OLLAMA_NO_CLOUD=1`, or `{ "disable_ollama_cloud": true }` in `~/.ollama/server.json`.
2. Run `npm run private`, then open http://127.0.0.1:3100. The first run builds for a few minutes.

- Each AI step takes about 2 to 3 minutes on a 7 GB laptop. Only the first 12,000 characters of a statement are read.
- Company analysis still looks up public data by company name. Don't use it for a confidential company or project name.
- **Delete project** removes it from the tables, but traces can stay in database logs until overwritten. `npm run private -- --wipe` erases everything.
