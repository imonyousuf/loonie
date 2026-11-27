# Loonie

**Try it: [loonie-by-imon.vercel.app](https://loonie-by-imon.vercel.app)** ("Open the demo" makes a sample account in one click)

Give every paycheque a plan before it lands. Loonie splits each paycheque into bills, essentials, people you
owe and an emergency fund, tracks every bill by its due date, and reads bank statements in the browser.

I built it to run my own paycheques. It's a full-stack app: React and TypeScript on the front, Convex on the
back, with sign-in, a database, and tests on both sides.

## What it does

- **The split.** Each paycheque covers the bills due before the next one, then essentials, then people you owe,
  then the emergency fund. What's left is free to spend. When money is tight, the later envelopes are trimmed
  first, and the app says what was cut.
- **One payday ahead.** It plans the paycheque after this one too, so it can say "keep $294 of this paycheque
  for rent" while there's still time to do it.
- **Bills by date.** Weekly to yearly, with month-end handled properly (a bill due on the 31st lands on Feb 28
  and goes back to the 31st). Mark one paid and it moves to its next date. Undo works.
- **People you owe.** An amount per paycheque for each person, a running total, and a payment history.
- **Statements.** Drop in a CSV or PDF from your bank. It's parsed on your device, sorted into categories by
  rules you can see and change, and repeat charges are suggested as bills. Importing the same statement twice
  never doubles a transaction.
- **Colour-coded envelopes.** Each envelope has its own colour, and that colour means the same thing on every
  screen: the split bar under the paycheque, the nav, the bills, the people you owe.
- **Light and dark.** Follows your device, or pick one. The choice is applied before the first paint.
- **A mascot.** The app is named after its loon chick, Loonie, who reads the same plan the Payday screen does and says the one thing worth
  knowing: a bill is overdue, a paycheque is short, or everything is covered. It cheers when you mark a bill
  paid. You can rename it or turn it off.
- **A demo.** One click makes a throwaway account with sample data. A scheduled job deletes it a day later.

## How it's built

| Part | What's there |
|---|---|
| Front end | React 19, TypeScript, React Router. Plain CSS with design tokens for both themes. A sidebar on a computer, a tab bar on a phone. The logo, icons and pet are hand-written SVG. |
| Back end | [Convex](https://convex.dev): the database, server functions and live queries. Convex Auth for email and password sign-in. |
| Shared logic | `convex/lib` is pure TypeScript used by both sides: dates, money, the split, the parsers. The landing page's slider runs the same `planSplit` the server does. |
| Statements | CSV and PDF parsers written from scratch (`csvStatement.ts`, `pdfStatement.ts`). pdf.js only extracts text; it loads when you first pick a PDF. |

Some decisions worth pointing at:

- **Money is whole cents and dates are `YYYY-MM-DD` strings.** No floating-point dollars, and no time zones
  deciding which day a bill is due.
- **Every row has an owner and every function checks it.** `requireUser` and `owned` in `convex/util.ts` are the
  only way to reach data. A test signs in as a second person and tries every mutation against the first
  person's rows.
- **Payday is one transaction.** Recording a paycheque logs the payments, the fund deposit and the paycheque,
  and moves to the next payday. If any part is invalid, none of it happens. There's a test for that too.
- **The PDF parser reads the page like a person does.** It finds the column headings ("Withdrawals",
  "Deposits") and uses where each number sits to tell money out from money in. With no headings it uses the
  running balance. Statements that print a date once for several rows, wrap descriptions, or end in January
  with December transactions are handled.
- **Categories come from rules, not a model.** Your rules win over a starter list of Canadian merchants, and
  the app can always say which rule decided.

## Run it

```bash
npm install
npx convex dev                 # starts a backend (it will ask you to log in, or run one locally)
node scripts/setup-auth.mjs    # once: creates the sign-in keys for your dev backend
npm run dev                    # the app, at http://localhost:5173
npm test                       # 80 tests
```

## Tests

`npm test` runs 80 tests with Vitest:

- the split, dates and money maths
- CSV layouts from different banks, and PDF statements built as positioned text
- category rules and recurring-charge detection
- the back end, run against an in-memory Convex with `convex-test`: validation, ownership, payday as a single
  transaction, import de-duplication, the demo, and account deletion

## Deploying

The site builds on Vercel and the back end deploys to Convex in the same step (`vercel.json`). It needs one
setting on Vercel: `CONVEX_DEPLOY_KEY`, a production deploy key from the Convex dashboard. The first build
creates the sign-in keys on the Convex side by itself.

## Not done yet

- Statements that are scans (pictures) can't be read. Use the bank's CSV download for those.
- There's no password reset by email yet.
- One currency, and English only.
